// Reconcile tier in the app: when a pass is due, how it runs, and the accept policy.
//
// Policy: a proposal is applied at once only when the code's own rules support it (applyProposals' warnings are
// empty: no one-off, unread ticket, symptom-family, system, carrier or country conflict, and the fields themselves
// tie the tickets together), it touches no folded pile, removes no pile with an incident or sends, and the piles it
// names did not change while the model was thinking. Anything else is held as `pending` for an agent.
//
// A pass is durable: it gets its number and input watermark (the last ingest it covers) first; the model's
// proposals are stored before anything changes; then the changes, their audit rows and the pass's completion commit
// as one journal entry. A pass that stops anywhere resumes from its stored state, and a redelivered job for a pass
// that already ran does nothing. The watermark advances only after a successful review.
import {
  applyProposals,
  clustersRemoved,
  isTransientLlmError,
  reconcileView,
  RECONCILE_MODEL,
  RECONCILE_SYSTEM,
  RECONCILE_TOOL,
  sanitizeProposals,
  type EngineState,
  type Llm,
  type Proposal,
} from '../core/index';
import { now } from './clock';
import { forgeLlm } from './llm';
import * as repo from './repo';
import { commit, fingerprint, loadEngine, withEngineLock, type LoadedEngine } from './state';

const DAY = 86_400_000;
export const PASS_EVERY_TICKETS = 25;
/** After a finished demo load, fewer new requests than PASS_EVERY_TICKETS still get a pass this long after the last one. */
export const CATCH_UP_MS = 30 * 60_000;
/** A requested pass that has not run after this long is requested again; a failed pass waits this long too. */
const REQUEST_STALE_MS = 30 * 60_000;
/** The reconcile prompt is bounded: past this, descriptions are dropped; past it again, the pass fails (and says so). */
export const MAX_PROMPT_CHARS = 600_000;

/** Tickets ingested since the last successful pass: exact, from the ingest numbers (no counter to drift). */
export const ticketsSincePass = (meta: repo.MetaRow) => Math.max(0, Number(meta.ingest_seq ?? 0) - Number(meta.pass_watermark ?? 0));

/** Due after 25 new tickets, or at the first sweep after 00:00 UTC when tickets came in since the last pass. */
export function passDue(meta: repo.MetaRow, nowMs: number, catchUp = false): boolean {
  const since = ticketsSincePass(meta);
  if (since <= 0) return false;
  const lastPass = meta.last_pass_ms === null ? null : Number(meta.last_pass_ms);
  const requested = meta.pass_requested_ms === null ? null : Number(meta.pass_requested_ms);
  if (requested !== null && (lastPass === null || lastPass < requested) && nowMs - requested < REQUEST_STALE_MS) return false;
  const failed = meta.last_pass_failed_ms === null || meta.last_pass_failed_ms === undefined ? null : Number(meta.last_pass_failed_ms);
  if (failed !== null && nowMs - failed < REQUEST_STALE_MS) return false;
  if (since >= PASS_EVERY_TICKETS) return true;
  const ref = lastPass ?? (meta.first_ticket_ms === null ? null : Number(meta.first_ticket_ms));
  if (ref === null) return false;
  // Catch-up (a finished demo load): the requests left after the last pass are read once the load is quiet, not the
  // next day. A real desk keeps the evaluated cadence.
  if (catchUp && nowMs - ref >= CATCH_UP_MS) return true;
  return Math.floor(nowMs / DAY) > Math.floor(ref / DAY);
}

/** Clusters a proposal would change, in the state as it is now. */
export function clustersTouched(p: Proposal, state: EngineState): string[] {
  const ofTicket = (id: string) => state.clusters.find((c) => c.members.some((m) => m.ticket.id === id))?.id;
  const ids = [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : []), ...p.ticket_ids.map(ofTicket).filter((x): x is string => !!x)];
  return [...new Set(ids)];
}

/** What a proposal expects of the piles: each ticket's cluster, and each involved cluster's members. */
export interface Expect {
  tickets: Record<string, string | null>;
  clusters: Record<string, string | null>;
}

export function expectOf(p: Proposal, state: EngineState): Expect {
  const ofTicket = (id: string) => state.clusters.find((c) => c.members.some((m) => m.ticket.id === id))?.id ?? null;
  const tickets = Object.fromEntries(p.ticket_ids.map((id) => [id, ofTicket(id)]));
  const clusters = Object.fromEntries(
    clustersTouched(p, state).map((id) => {
      const c = state.clusters.find((x) => x.id === id);
      return [id, c ? fingerprint(c.members.map((m) => m.ticket.id)) : null];
    }),
  );
  return { tickets, clusters };
}

/** Why the piles no longer match what the proposal expected, or null when they still do. */
export function staleness(exp: Expect, state: EngineState): string | null {
  const now = expectOf({ op: 'move', cluster_ids: Object.keys(exp.clusters), ticket_ids: Object.keys(exp.tickets), to_cluster: null, reason: '', evidence_ids: [] }, state);
  for (const [t, c] of Object.entries(exp.tickets)) if (now.tickets[t] !== c) return `${t} is no longer in ${c ?? 'the pile it was in'}`;
  for (const [c, f] of Object.entries(exp.clusters)) if ((now.clusters[c] ?? null) !== f) return `${c} changed since this was proposed`;
  return null;
}

/** A proposal's identity, for spotting the same change proposed by two passes. */
const sameChange = (p: Proposal) => JSON.stringify([p.op, [...p.cluster_ids].sort(), [...p.ticket_ids].sort(), p.to_cluster]);

/**
 * Pending proposals that can no longer apply as reviewed, with why: the piles they name changed since (moved,
 * merged, already done), or a later pass proposed the same change (the later one is kept). Read from the stored
 * memberships, a few queries for the whole list; no lock needed to read, and accept checks again under it.
 */
export async function staleProposals(projectKey: string, rows: repo.ProposalRow[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const exps = new Map(rows.filter((r) => r.expect).map((r) => [r.id, JSON.parse(r.expect!) as Expect]));
  const keys = [...new Set([...exps.values()].flatMap((e) => Object.keys(e.tickets)))];
  const ids = [...new Set([...exps.values()].flatMap((e) => Object.keys(e.clusters)))];
  const clusterOf = new Map((keys.length ? await repo.membershipsByKeys(keys) : []).filter((m) => m.project_key === projectKey).map((m) => [m.issue_key, m.cluster_id]));
  const members = new Map<string, string[]>();
  for (const m of ids.length ? await repo.membershipsOfClusters(projectKey, ids) : []) (members.get(m.cluster_id) ?? members.set(m.cluster_id, []).get(m.cluster_id)!).push(m.issue_key);
  for (const [id, e] of exps) {
    const t = Object.entries(e.tickets).find(([k, c]) => (clusterOf.get(k) ?? null) !== c);
    if (t) {
      out.set(id, `${t[0]} is no longer in ${t[1] ?? 'the pile it was in'}`);
      continue;
    }
    const c = Object.entries(e.clusters).find(([cid, f]) => (members.has(cid) ? fingerprint(members.get(cid)!) : null) !== f);
    if (c) out.set(id, `${c[0]} changed since this was proposed`);
  }
  const newest = new Map<string, repo.ProposalRow>();
  for (const r of rows) {
    if (out.has(r.id)) continue;
    const key = sameChange(JSON.parse(r.payload) as Proposal);
    const prev = newest.get(key);
    const later = !prev || Number(r.created_ms) > Number(prev.created_ms) || (Number(r.created_ms) === Number(prev.created_ms) && r.id > prev.id);
    if (prev) out.set(later ? prev.id : r.id, 'the same change was proposed again later');
    if (later) newest.set(key, r);
  }
  return out;
}

/** Under the engine lock: pending proposals that can no longer apply are closed as stale (never offered again). */
async function retireStale(projectKey: string, t: number): Promise<void> {
  const stale = await staleProposals(projectKey, await repo.proposalsByStatus(projectKey, 'pending'));
  if (stale.size) await commit(projectKey, null, [...stale].map(([id, why]) => repo.decideProposalStmt(id, 'rejected', t, 'pileup', `stale: ${why}`)), t);
}

/** Piles an agent owns: folded, or with an incident or a send. Never merged away or emptied by a proposal. */
async function protectedPiles(e: LoadedEngine): Promise<Set<string>> {
  const out = new Set<string>();
  for (const r of e.rows) if (r.folded_ms !== null || r.incident_key || r.incident_token) out.add(r.cluster_id);
  for (const id of await repo.clustersWithPlans(e.projectKey, e.rows.map((r) => r.cluster_id))) out.add(id);
  return out;
}

function agentWarnings(p: Proposal, e: LoadedEngine, prot: Set<string>): { warnings: string[]; blocked: string | null } {
  const folded = new Set(e.rows.filter((r) => r.folded_ms !== null).map((r) => r.cluster_id));
  const warnings = clustersTouched(p, e.state)
    .filter((id) => folded.has(id))
    .map((id) => `${id} is a folded incident; an agent decides changes to it`);
  const removed = clustersRemoved(p, e.state).filter((id) => prot.has(id));
  return { warnings, blocked: removed.length ? `it would remove ${removed.join(', ')}, which has an incident or sent updates; pull its requests out instead` : null };
}

export interface PassSummary {
  pass: number;
  windowTickets: number;
  proposed: number;
  applied: number;
  pending: number;
  rejected: number;
  error?: string;
  skipped?: string;
}

/** Test hook: runs while the model is called, with the engine lock released (interleaving injection). */
export const passHooks: { duringLlm?: () => Promise<void> | void } = {};

/**
 * One reconcile pass, resumable. `after` is the pass count when the job was requested: if a pass ran since, the job
 * is a duplicate and does nothing. Transient model errors throw (the worker retries); the pass stays open.
 */
export async function runReconcile(projectKey: string, jobNow: number, opts: { after?: number; llm?: Llm } = {}): Promise<PassSummary> {
  const llm = opts.llm ?? forgeLlm;
  // Phase 1, under the lock: the pass row (number, time, watermark), and the snapshot the model sees.
  const start = await withEngineLock(
    projectKey,
    async () => {
      const meta = (await repo.getMeta(projectKey))!;
      const pass = Number(meta.pass_count ?? 0) + 1;
      if (opts.after !== undefined && Number(meta.pass_count ?? 0) > opts.after) return { skipped: `pass ${opts.after + 1} already ran` } as const;
      let row = await repo.getPass(projectKey, pass);
      const resumed = row?.state === 'proposed';
      if (!row || row.state === 'done' || row.state === 'failed') {
        const t = Math.max(jobNow, now());
        row = { project_key: projectKey, pass, state: 'llm', now_ms: t, watermark: Number(meta.ingest_seq ?? 0), proposals: null, problems: null, error: null, created_ms: now(), updated_ms: now() };
        await repo.putPass(row);
      }
      const loaded = await loadEngine(projectKey, Number(row.now_ms));
      let view = reconcileView(loaded.state, { now: Number(row.now_ms) });
      if (view.user.length > MAX_PROMPT_CHARS) view = reconcileView(loaded.state, { now: Number(row.now_ms), descChars: 0 });
      const snapshot = new Map(loaded.state.clusters.map((c) => [c.id, fingerprint(c.members.map((m) => m.ticket.id))]));
      return { row, view, snapshot, resumed } as const;
    },
    { waitMs: 60_000 },
  );
  if ('skipped' in start) return { pass: 0, windowTickets: 0, proposed: 0, applied: 0, pending: 0, rejected: 0, skipped: start.skipped };
  const { view } = start;
  let row = start.row;

  // Phase 2, no lock: the model. Its answer is stored before anything changes (the audit comes first).
  if (row.state === 'llm') {
    if (view.windowTickets < 2) {
      row = { ...row, state: 'proposed', proposals: '[]', problems: '[]', updated_ms: now() };
    } else if (view.user.length > MAX_PROMPT_CHARS) {
      await repo.putPass({ ...row, state: 'failed', error: `the review window is too large (${view.user.length} characters)`, updated_ms: now() });
      await repo.notePassFailed(projectKey, Number(row.pass), now());
      return { pass: Number(row.pass), windowTickets: view.windowTickets, proposed: 0, applied: 0, pending: 0, rejected: 0, error: 'window too large' };
    } else {
      try {
        await passHooks.duringLlm?.();
        const { args } = await llm.callTool<unknown>({ system: RECONCILE_SYSTEM, user: view.user, tool: RECONCILE_TOOL, model: RECONCILE_MODEL });
        const s = sanitizeProposals(args);
        row = { ...row, state: 'proposed', proposals: JSON.stringify(s.proposals), problems: JSON.stringify(s.problems), updated_ms: now() };
      } catch (e) {
        if (isTransientLlmError(e)) throw e; // the pass stays open; the worker retries it
        await repo.putPass({ ...row, state: 'failed', error: String((e as Error)?.message ?? e).slice(0, 500), updated_ms: now() });
        await repo.notePassFailed(projectKey, Number(row.pass), now());
        return { pass: Number(row.pass), windowTickets: view.windowTickets, proposed: 0, applied: 0, pending: 0, rejected: 0, error: String(e).slice(0, 300) };
      }
    }
    await repo.putPass(row);
  }

  // Phase 3, under the lock: apply what the rules support, hold the rest, and commit it all with the audit.
  return withEngineLock(
    projectKey,
    async () => {
      const fresh = await repo.getPass(projectKey, Number(row.pass));
      if (!fresh || fresh.state !== 'proposed') return { pass: Number(row.pass), windowTickets: view.windowTickets, proposed: 0, applied: 0, pending: 0, rejected: 0, skipped: 'already applied' };
      const proposals = JSON.parse(fresh.proposals ?? '[]') as Proposal[];
      const problems = JSON.parse(fresh.problems ?? '[]') as string[];
      const named = proposals.flatMap((p) => [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])]);
      const loaded = await loadEngine(projectKey, Number(fresh.now_ms), { clusters: named, tickets: proposals.flatMap((p) => p.ticket_ids) });
      const prot = await protectedPiles(loaded);
      // A pile that changed while the model was thinking (or a pass resumed without its snapshot) is not auto-applied.
      const stale = new Map<Proposal, string>();
      for (const p of proposals) {
        if (start.resumed) {
          stale.set(p, 'this pass resumed after an interruption; an agent checks it');
          continue;
        }
        const changed = clustersTouched(p, loaded.state).filter((id) => {
          const c = loaded.state.clusters.find((x) => x.id === id);
          return start.snapshot.get(id) !== (c ? fingerprint(c.members.map((m) => m.ticket.id)) : undefined);
        });
        if (changed.length) stale.set(p, `${changed.join(', ')} changed while this pass ran`);
      }
      const extra = new Map<Proposal, string[]>();
      const expects = new Map<Proposal, Expect>();
      const r = applyProposals(loaded.state, proposals, {
        pass: Number(fresh.pass),
        shownTickets: view.shownTickets,
        shownClusters: view.shownClusters,
        accept: (p, warnings) => {
          expects.set(p, expectOf(p, loaded.state));
          const a = agentWarnings(p, loaded, prot);
          const more = [...a.warnings, ...(a.blocked ? [`not applied automatically: ${a.blocked}`] : []), ...(stale.has(p) ? [stale.get(p)!] : [])];
          if (more.length) extra.set(p, more);
          return warnings.length === 0 && more.length === 0;
        },
      });
      const t = now();
      const stmts: repo.Stmt[] = [];
      let i = 0;
      for (const a of r) {
        const status: repo.ProposalStatus = a.status === 'declined' ? 'pending' : a.status;
        stmts.push(
          repo.putProposalStmt({
            id: `${projectKey}:p${fresh.pass}:${++i}`,
            project_key: projectKey,
            pass: Number(fresh.pass),
            source: 'reconcile',
            op: a.proposal.op,
            payload: JSON.stringify(a.proposal),
            status,
            warnings: JSON.stringify([...a.warnings, ...(extra.get(a.proposal) ?? [])]),
            detail: a.detail ?? null,
            created_ms: Number(fresh.now_ms),
            decided_ms: status === 'pending' ? null : Number(fresh.now_ms),
            decided_by: status === 'pending' ? null : 'pileup',
            expect: expects.has(a.proposal) ? JSON.stringify(expects.get(a.proposal)) : null,
          }),
        );
      }
      for (const prob of problems) {
        stmts.push(
          repo.putProposalStmt({
            id: `${projectKey}:p${fresh.pass}:${++i}`,
            project_key: projectKey,
            pass: Number(fresh.pass),
            source: 'reconcile',
            op: 'malformed',
            payload: '{}',
            status: 'rejected',
            warnings: '[]',
            detail: prob,
            created_ms: Number(fresh.now_ms),
            decided_ms: Number(fresh.now_ms),
            decided_by: 'pileup',
            expect: null,
          }),
        );
      }
      stmts.push(repo.putPassStmt({ ...fresh, state: 'done', updated_ms: t }), repo.passDoneStmt(projectKey, Number(fresh.pass), Number(fresh.now_ms), Number(fresh.watermark)));
      await commit(projectKey, loaded, stmts, t);
      await retireStale(projectKey, t);
      const count = (s: string) => r.filter((a) => a.status === s).length;
      return { pass: Number(fresh.pass), windowTickets: view.windowTickets, proposed: proposals.length, applied: count('applied'), pending: count('declined'), rejected: count('rejected') + problems.length };
    },
    { waitMs: 60_000 },
  );
}

export type AcceptResult = { status: repo.ProposalStatus | 'stale'; decidedBefore?: true; detail?: string };

/** The core's warnings for a proposal against the state as it is now, without changing anything. */
export function warningsFor(p: Proposal, state: EngineState): string[] {
  let out: string[] = [];
  applyProposals(state, [p], {
    pass: 0,
    accept: (_p, w) => {
      out = w;
      return false;
    },
  });
  state.proposals.pop();
  return out;
}

/**
 * Applies a held proposal (or a Rovo proposal) after an agent accepts it, under the engine lock. It is rejected as
 * stale when the piles it names changed since it was proposed, and refused when it would remove a pile with an
 * incident or sends. Otherwise the core re-checks it against the state as it is now.
 */
export async function acceptPending(projectKey: string, proposalId: string, actorId: string | null): Promise<AcceptResult> {
  return withEngineLock(
    projectKey,
    async () => {
      const row = await repo.getProposal(proposalId);
      if (!row || row.project_key !== projectKey) throw new Error('unknown proposal');
      if (row.status !== 'pending') return { status: row.status, decidedBefore: true };
      const p = JSON.parse(row.payload) as Proposal;
      const t = now();
      const loaded = await loadEngine(projectKey, t, { clusters: [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])], tickets: p.ticket_ids });
      const reject = async (detail: string, status: 'rejected' = 'rejected') => {
        await commit(projectKey, null, [repo.decideProposalStmt(proposalId, status, t, actorId, detail)], t);
        return detail;
      };
      if (row.expect) {
        const why = staleness(JSON.parse(row.expect) as Expect, loaded.state);
        if (why) return { status: 'stale', detail: await reject(`stale: ${why}`) };
      }
      const prot = await protectedPiles(loaded);
      const blocked = agentWarnings(p, loaded, prot).blocked;
      if (blocked) return { status: 'rejected', detail: await reject(blocked) };
      // The warnings are computed again; one the agent was not shown means they did not approve it: shown now, and the
      // proposal waits for a new decision.
      const shown = new Set(JSON.parse(row.warnings) as string[]);
      let fresh: string[] = [];
      const [res] = applyProposals(loaded.state, [p], {
        pass: Number(row.pass),
        accept: (_p, w) => {
          fresh = w.filter((x) => !shown.has(x));
          return fresh.length === 0;
        },
      });
      if (res?.status === 'declined') {
        await commit(projectKey, null, [repo.setProposalWarningsStmt(proposalId, [...shown, ...fresh])], t);
        return { status: 'stale', detail: `stale: new warnings since it was proposed: ${fresh.join('; ')}. Review them and accept again.` };
      }
      if (!res || res.status !== 'applied') return { status: 'rejected', detail: await reject(res?.detail ?? 'no longer applies') };
      await commit(projectKey, loaded, [repo.decideProposalStmt(proposalId, 'accepted', t, actorId)], t);
      // Proposals this change overtook (the same merge from another pass, a move into a pile that is gone) go.
      await retireStale(projectKey, t);
      return { status: 'accepted' };
    },
    { waitMs: 15_000 },
  );
}

/** Declines a pending proposal, under the same lock as accept: exactly one of them wins. */
export async function declinePending(projectKey: string, proposalId: string, actorId: string | null): Promise<AcceptResult> {
  return withEngineLock(
    projectKey,
    async () => {
      const row = await repo.getProposal(proposalId);
      if (!row || row.project_key !== projectKey) throw new Error('unknown proposal');
      if (row.status !== 'pending') return { status: row.status, decidedBefore: true };
      await commit(projectKey, null, [repo.decideProposalStmt(proposalId, 'declined', now(), actorId)], now());
      return { status: 'declined' };
    },
    { waitMs: 15_000 },
  );
}
