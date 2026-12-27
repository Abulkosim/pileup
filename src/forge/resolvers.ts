// UI resolvers. `resolver` serves the agent modules (queue page, request panel); `portal` serves the customer
// portal action. Both are typed by the contract in ./contract.ts.
//
// Every agent call is checked against Jira as the caller before anything is read or written: the module, then that
// the caller is an agent of the project (SERVICEDESK_AGENT, asked as them), then per request what they may open,
// comment on or link. Every change to piles (fold, unfold, pull-out, undo, verify, clear, accept, decline, send
// planning) runs under the project's engine lock and commits through the journal, so they are serialized with each
// other and with ingest and reconcile passes.
import { makeResolver, type Request } from '@forge/resolver';
import { createHash, randomUUID } from 'node:crypto';
import { applyProposals, type Proposal } from '../core/index';
import { callerVisibility, Denied, permittedKeys, requireAgent } from './auth';
import { now } from './clock';
import type { ActionResult, DemoStatusView, OneOffView, PendingProposalView, PileView, PileupDefs, PortalDefs, QueueView, RequestDetailView, SendStatusView } from './contract';
import { budgetReached } from './budget';
import { isMissingTable } from './db';
import { demoStatus, loadDemoBatch as loadDemo } from './demo/load';
import * as jira from './jira';
import { pushJob } from './jobs';
import { acceptPending, declinePending, staleProposals } from './passes';
import * as repo from './repo';
import { schemaReady, SchemaPending } from './schema';
import { commit, EngineBusy, loadEngine, withEngineLock } from './state';
import { planSend, sendStatus, setDriftHandler } from './updates';
import { emptyView, factsOf, isPile, loadSnapshot, oneOffView, pileDetail, queueView } from './view';
import { headline } from './words';

export { Denied };
export const AGENT_MODULES = new Set(['pileup-queue', 'pileup-request-panel']);
const KEY = /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/;
const PROJECT = /^[A-Z][A-Z0-9_]{0,30}$/;
const CLUSTER = /^C\d{1,9}$/;
const LOCK_WAIT = { waitMs: 10_000 };

interface Ctx {
  projectKey: string;
  accountId: string | null;
}

/** Agent calls only: from an agent module, by a licensed user, in a project. Jira is asked next (requireAgent). */
export function agentContext(context: Request['context']): Ctx {
  const moduleKey: unknown = context.moduleKey;
  const type: unknown = context.accountType;
  if (typeof moduleKey === 'string' && !AGENT_MODULES.has(moduleKey)) throw new Denied(`not available in ${moduleKey}`);
  if (type === 'customer' || type === 'anonymous' || type === 'unlicensed') throw new Denied('agents only');
  const projectKey: unknown = context.extension?.project?.key;
  if (typeof projectKey !== 'string' || !PROJECT.test(projectKey)) throw new Denied('no project in context');
  return { projectKey, accountId: typeof context.accountId === 'string' ? context.accountId : null };
}

/** The module checks, then Jira's: the caller must be an agent of the project. */
async function verifiedAgent(context: Request['context']): Promise<Ctx> {
  const c = agentContext(context);
  await requireAgent(c.projectKey, c.accountId);
  return c;
}

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof EngineBusy) return { ok: false, error: 'Pileup is updating its piles. Try again in a minute.' };
  if (e instanceof Denied) return { ok: false, error: e.message };
  if (e instanceof SchemaPending) return { ok: false, error: e.message };
  if (isMissingTable(e)) return { ok: false, error: 'Pileup is still setting up its storage. Try again in a minute.' };
  console.error(e);
  return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) };
}

async function guarded<T extends object = object>(context: Request['context'], f: (c: Ctx) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const c = await verifiedAgent(context);
    await schemaReady();
    return await f(c);
  } catch (e) {
    return fail(e);
  }
}

/** Whether the caller may open the stored request `key` (and it belongs to the project). */
async function canSeeRequest(projectKey: string, key: string): Promise<repo.TicketRow | null> {
  const row = await repo.getTicket(key);
  if (!row || row.project_key !== projectKey) return null;
  return (await permittedKeys([row])).has(key) ? row : null;
}

export async function getQueueView({ payload, context }: Request<{ timeZone?: string }>): Promise<QueueView> {
  const c = await verifiedAgent(context);
  const t = now();
  try {
    await schemaReady();
    const view = queueView(await loadSnapshot(c.projectKey, t, callerVisibility), t, payload?.timeZone);
    return (await budgetReached()) ? { ...view, budgetReached: true } : view;
  } catch (e) {
    if (isMissingTable(e) || e instanceof SchemaPending) return emptyView(t, 'Pileup is setting up its storage. Requests appear here a few minutes after they arrive.');
    throw e;
  }
}

/** The issue an agent names as the parent incident: it exists, they can open and link it, it is in this project, of an incident-like type, and not a customer request. */
async function validIncident(projectKey: string, key: string): Promise<string | null> {
  const i = await jira.issueAsUser(key);
  if (!i) return `${key} does not exist, or you cannot open it.`;
  if (i.projectKey !== projectKey) return `${key} is in ${i.projectKey}; the incident must be in ${projectKey}.`;
  if (i.issueType.subtask || !jira.INCIDENT_TYPES.some((t) => t.toLowerCase() === i.issueType.name.toLowerCase())) return `${key} is a ${i.issueType.name || 'issue'}; name an Incident, Problem or Task.`;
  // Asked of JSM, not of Pileup's copy: a request created a moment ago is not stored yet.
  if ((await repo.getTicket(key)) || (await jira.isCustomerRequest(key))) return `${key} is a customer request, not an incident.`;
  if (!(await jira.permittedIssues([i.id], ['LINK_ISSUES'])).has(i.id)) return `You cannot link issues to ${key}.`;
  return null;
}

export async function fold({ payload, context }: Request<{ pileId: string; incidentKey?: string }>): Promise<ActionResult<{ decisionId: string }>> {
  return guarded<{ decisionId: string }>(context, async ({ projectKey, accountId }) => {
    const { pileId, incidentKey } = payload ?? ({} as { pileId: string });
    if (!CLUSTER.test(String(pileId))) return { ok: false, error: 'bad pile id' };
    if (incidentKey !== undefined && !KEY.test(incidentKey)) return { ok: false, error: 'bad incident key' };
    // The target is checked before anything is recorded, so nothing is ever posted or linked to a wrong issue.
    if (incidentKey !== undefined) {
      const bad = await validIncident(projectKey, incidentKey);
      if (bad) return { ok: false, error: bad };
    }
    return withEngineLock(
      projectKey,
      async () => {
        const t = now();
        const s = await loadSnapshot(projectKey, t, callerVisibility, { clusters: [pileId] });
        const c = s.clusters.get(pileId);
        if (!c || !isPile(s, pileId)) return { ok: false, error: `no pile ${pileId}` };
        if (c.folded_ms !== null) return { ok: false, error: 'This pile is already an incident.' };
        const decisionId = randomUUID();
        await commit(
          projectKey,
          null,
          [
            repo.setFoldedStmt(projectKey, pileId, t, accountId, incidentKey ?? c.incident_key ?? null),
            repo.upsertDecisionStmt({
              id: decisionId,
              project_key: projectKey,
              kind: 'fold',
              issue_key: null,
              cluster_id: pileId,
              actor_id: accountId,
              payload: JSON.stringify({ pileId, incidentKey: incidentKey ?? null, previousIncident: c.incident_key }),
              created_ms: t,
              undone_ms: null,
            }),
          ],
          t,
        );
        return { ok: true, decisionId };
      },
      LOCK_WAIT,
    );
  });
}

export async function pullOut({ payload, context }: Request<{ pileId: string; requestId: string }>): Promise<ActionResult<{ decisionId: string; updateInFlight?: boolean }>> {
  return guarded<{ decisionId: string; updateInFlight?: boolean }>(context, async ({ projectKey, accountId }) => {
    const { pileId, requestId } = payload ?? ({} as { pileId: string; requestId: string });
    if (!CLUSTER.test(String(pileId)) || !KEY.test(String(requestId))) return { ok: false, error: 'bad pile or request id' };
    if (!(await canSeeRequest(projectKey, requestId))) return { ok: false, error: `${requestId} is not in ${pileId}` };
    return withEngineLock(
      projectKey,
      async () => {
        const t = now();
        // The named pile is loaded whatever its age: a pile the queue shows can always be acted on.
        const e = await loadEngine(projectKey, t, { clusters: [pileId] });
        const from = e.state.clusters.find((c) => c.id === pileId);
        if (!from || !from.members.some((m) => m.ticket.id === requestId)) return { ok: false, error: `${requestId} is not in ${pileId}` };
        if (from.members.length < 2) return { ok: false, error: `${requestId} is already a one-off` };
        // Pass 0 marks an agent's change: a later reconcile pass that moves it again carries a warning and is held.
        const [r] = applyProposals(e.state, [{ op: 'split', cluster_ids: [], ticket_ids: [requestId], to_cluster: null, reason: 'Pulled out by an agent', evidence_ids: [] }], { pass: 0, accept: () => true });
        if (r?.status !== 'applied') return { ok: false, error: r?.detail ?? 'could not pull it out' };
        const to = e.state.clusters.find((c) => c.members.some((m) => m.ticket.id === requestId))!.id;
        const decisionId = randomUUID();
        // The membership change cancels the request's unsent deliveries for this pile (state.ts, leftPileStmts). A
        // delivery whose POST already started cannot be stopped; the response says so.
        await commit(
          projectKey,
          e,
          [
            repo.upsertDecisionStmt({
              id: decisionId,
              project_key: projectKey,
              kind: 'pull_out',
              issue_key: requestId,
              cluster_id: pileId,
              actor_id: accountId,
              payload: JSON.stringify({ requestId, from: pileId, to }),
              created_ms: t,
              undone_ms: null,
            }),
          ],
          t,
        );
        const inFlight = await repo.inFlight(requestId, pileId);
        await unlinkOwn(requestId);
        return { ok: true, decisionId, ...(inFlight ? { updateInFlight: true } : {}) };
      },
      LOCK_WAIT,
    );
  });
}

/**
 * A request that left its incident loses the Jira link Pileup made to it (only that one: a link someone else made
 * stays), so Jira and Pileup agree on which incident owns the request. Best effort: a failure is logged.
 */
async function unlinkOwn(issueKey: string): Promise<void> {
  const row = await repo.getTicket(issueKey);
  if (!row?.linked_incident) return;
  try {
    if (row.linked_link_id) await jira.deleteLink(row.linked_link_id);
    await repo.clearLinkedIncident(issueKey);
  } catch (e) {
    console.warn(`could not remove the incident link of ${issueKey}: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
  }
}

/** Undoes one agent decision under the lock. Refuses when its effect has been overtaken (stale). */
async function undoDecision(projectKey: string, d: repo.DecisionRow): Promise<ActionResult> {
  return withEngineLock(
    projectKey,
    async () => {
      const cur = await repo.getDecision(d.id);
      if (!cur || cur.undone_ms !== null) return { ok: true };
      const t = now();
      if (cur.kind === 'fold') {
        const p = JSON.parse(cur.payload) as { pileId: string; previousIncident: string | null };
        // Sends are planned under this same lock, so no send can start between this check and the commit. A fold can
        // be undone only if no update is running and none reached, or may have reached, a customer: a first send
        // that failed before posting (for example on an unusable parent incident) does not lock the pile.
        const plans = await repo.plansOfCluster(projectKey, p.pileId);
        if (plans.some((x) => x.state === 'queued' || x.state === 'sending')) return { ok: false, error: 'An update of this incident is still being sent.' };
        for (const x of plans) {
          if ((await repo.deliveryCounts(x.send_id)).some((d) => d.state !== 'cancelled' && d.state !== 'failed'))
            return { ok: false, error: 'Customers were already written to about this incident; an update cannot be taken back.' };
        }
        const c = await repo.getCluster(projectKey, p.pileId);
        if (!c || c.folded_ms === null) return { ok: false, error: 'This pile is not folded any more.' };
        const latest = await repo.latestFold(projectKey, p.pileId);
        if (latest && latest.id !== cur.id) return { ok: false, error: 'The pile was folded again since; undo that fold instead.' };
        await commit(projectKey, null, [repo.markUndoneStmt(cur.id, t), repo.setFoldedStmt(projectKey, p.pileId, null, null, p.previousIncident)], t);
        return { ok: true };
      }
      const p = JSON.parse(cur.payload) as { requestId: string; from: string; to: string };
      const e = await loadEngine(projectKey, t, { clusters: [p.from, p.to], tickets: [p.requestId] });
      const alone = e.state.clusters.find((c) => c.id === p.to);
      if (!alone || alone.members.length !== 1 || alone.members[0]!.ticket.id !== p.requestId) {
        return { ok: false, error: `Cannot put ${p.requestId} back: it was moved again since it was pulled out.` };
      }
      if (!e.state.clusters.some((c) => c.id === p.from)) return { ok: false, error: `Cannot put ${p.requestId} back: ${p.from} no longer exists.` };
      const [r] = applyProposals(e.state, [{ op: 'move', cluster_ids: [], ticket_ids: [p.requestId], to_cluster: p.from, reason: 'Pull-out undone by an agent', evidence_ids: [] }], { pass: 0, accept: () => true });
      if (r?.status !== 'applied') return { ok: false, error: `Cannot put ${p.requestId} back: ${r?.detail ?? 'the pile changed'}` };
      await commit(projectKey, e, [repo.markUndoneStmt(cur.id, t)], t);
      return { ok: true };
    },
    LOCK_WAIT,
  );
}

export async function undo({ payload, context }: Request<{ decisionId: string }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey }) => {
    const d = await repo.getDecision(String(payload?.decisionId ?? ''));
    if (!d || d.project_key !== projectKey || d.kind === 'engine') return { ok: false, error: 'nothing to undo' };
    if (d.kind === 'pull_out' && !(await canSeeRequest(projectKey, String(d.issue_key)))) return { ok: false, error: 'nothing to undo' };
    if (d.undone_ms !== null) return { ok: true };
    return undoDecision(projectKey, d);
  });
}

export async function unfold({ payload, context }: Request<{ pileId: string }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey }) => {
    const pileId = String(payload?.pileId ?? '');
    if (!CLUSTER.test(pileId)) return { ok: false, error: 'bad pile id' };
    const s = await loadSnapshot(projectKey, now(), callerVisibility, { clusters: [pileId] });
    if (!isPile(s, pileId)) return { ok: false, error: `no pile ${pileId}` };
    const d = await repo.latestFold(projectKey, pileId);
    if (!d) return { ok: false, error: 'This pile is not folded.' };
    return undoDecision(projectKey, d);
  });
}

export async function sendUpdateResolver({ payload, context }: Request<Parameters<PileupDefs['sendUpdate']>[0]>): Promise<ReturnType<PileupDefs['sendUpdate']>> {
  return guarded<{ sendId: string }>(context, async ({ projectKey, accountId }) => {
    const { pileId, n, bodies, audience } = payload ?? ({} as Parameters<PileupDefs['sendUpdate']>[0]);
    if (!CLUSTER.test(String(pileId))) return { ok: false, error: 'bad pile id' };
    const aud = Array.isArray(audience) ? audience.filter((x): x is string => typeof x === 'string' && KEY.test(x)) : undefined;
    const r = await withEngineLock(
      projectKey,
      () => planSend(projectKey, pileId, Number(n), bodies ?? {}, accountId, callerVisibility, async () => (await jira.myProjectPermissions(projectKey, ['CREATE_ISSUES'])).has('CREATE_ISSUES'), aud),
      LOCK_WAIT,
    );
    if (!r.ok) return r;
    await pushJob({ kind: 'send', sendId: r.sendId });
    return { ok: true, sendId: r.sendId };
  });
}

export async function getSendStatus({ payload, context }: Request<{ sendId: string }>): Promise<SendStatusView | { ok: false; error: string }> {
  return guarded(context, async ({ projectKey }) => {
    const sendId = String(payload?.sendId ?? '');
    if (!sendId.startsWith(`${projectKey}:`)) return { ok: false, error: 'unknown send' };
    return (await sendStatus(sendId, callerVisibility, async (k) => (await jira.issueAsUser(k)) !== null)) ?? { ok: false, error: 'unknown send' };
  }) as Promise<SendStatusView | { ok: false; error: string }>;
}

export async function markVerified({ payload, context }: Request<{ pileId: string; requestId: string; verified: boolean }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey, accountId }) => {
    const { pileId, requestId, verified } = payload ?? ({} as { pileId: string; requestId: string; verified: boolean });
    if (!CLUSTER.test(String(pileId)) || !KEY.test(String(requestId))) return { ok: false, error: 'bad pile or request id' };
    if (!(await canSeeRequest(projectKey, requestId))) return { ok: false, error: `${requestId} is not in ${pileId}` };
    return withEngineLock(
      projectKey,
      async () => {
        // Checked under the lock: the request is in this incident now, and stays so until the write commits.
        const m = await repo.membershipOf(requestId);
        if (!m || m.project_key !== projectKey || m.cluster_id !== pileId) return { ok: false, error: `${requestId} is not in ${pileId}` };
        const c = await repo.getCluster(projectKey, pileId);
        if (!c || c.folded_ms === null) return { ok: false, error: 'Only requests in an incident are verified.' };
        const t = now();
        await commit(
          projectKey,
          null,
          [
            repo.putVerifStmt({ project_key: projectKey, cluster_id: pileId, issue_key: requestId, verified: verified ? 1 : 0, actor_id: accountId, at_ms: t, source: 'agent' }),
            // A withdrawn verification reopens a cleared incident, in the same change.
            ...(verified ? [] : [repo.setClearedStmt(projectKey, pileId, null)]),
          ],
          t,
        );
        return { ok: true };
      },
      LOCK_WAIT,
    );
  });
}

export async function clearPile({ payload, context }: Request<{ pileId: string }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey }) => {
    const pileId = String(payload?.pileId ?? '');
    if (!CLUSTER.test(pileId)) return { ok: false, error: 'bad pile id' };
    return withEngineLock(
      projectKey,
      async () => {
        const t = now();
        const mine = await loadSnapshot(projectKey, t, callerVisibility, { clusters: [pileId] });
        if (!isPile(mine, pileId)) return { ok: false, error: `no pile ${pileId}` };
        // Every member counts, including any the caller cannot open: a pile is cleared only when all are verified.
        const all = await loadSnapshot(projectKey, t, null, { clusters: [pileId] });
        const c = all.clusters.get(pileId)!;
        if (c.folded_ms === null) return { ok: false, error: 'Fold the pile into an incident first.' };
        if (c.cleared_ms !== null && c.cleared_ms !== undefined) return { ok: true };
        const members = all.members.get(pileId) ?? [];
        const done = all.verified.get(pileId) ?? new Set<string>();
        const waiting = members.filter((k) => !done.has(k));
        if (waiting.length) {
          // Counts across all members are shown only to someone who can see all of them.
          const whole = (mine.members.get(pileId)?.length ?? 0) === members.length;
          return { ok: false, error: whole ? `${waiting.length} of ${members.length} requests are not verified yet. Verify each request before clearing the incident.` : 'Not every request in this incident is verified yet.' };
        }
        const sending = (await repo.plansOfCluster(projectKey, pileId)).filter((p) => p.state === 'queued' || p.state === 'sending');
        if (sending.length) return { ok: false, error: `Update ${sending[0]!.n} is still being sent.` };
        await commit(projectKey, null, [repo.setClearedStmt(projectKey, pileId, t)], t);
        return { ok: true };
      },
      LOCK_WAIT,
    );
  });
}

export async function getRequest({ payload, context }: Request<{ requestId: string }>): Promise<ActionResult<{ request: RequestDetailView }>> {
  return guarded<{ request: RequestDetailView }>(context, async ({ projectKey }) => {
    const key = String(payload?.requestId ?? '');
    if (!KEY.test(key) || !(await canSeeRequest(projectKey, key))) return { ok: false, error: `${key} is not a request Pileup has read here.` };
    const t = (await repo.getTicket(key))!;
    const m = await repo.membershipOf(key);
    return {
      ok: true,
      request: { id: key, at: t.created, summary: t.summary, description: t.description, requester: { name: t.requester_name, org: t.requester_org }, site: t.site, pileId: m?.cluster_id ?? null },
    };
  });
}

export async function getRequestPile({ payload, context }: Request<{ issueKey: string }>): Promise<ReturnType<PileupDefs['getRequestPile']>> {
  return guarded<{ pile: PileView | null; oneOff: OneOffView | null }>(context, async ({ projectKey }) => {
    const key = String(payload?.issueKey ?? context.extension?.issue?.key ?? '');
    const none = { ok: true as const, pile: null, oneOff: null };
    if (!KEY.test(key) || !(await canSeeRequest(projectKey, key))) return none;
    const m = await repo.membershipOf(key);
    if (!m) return none;
    const s = await loadSnapshot(projectKey, now(), callerVisibility, { clusters: [m.cluster_id] });
    if (isPile(s, m.cluster_id)) return { ok: true, pile: pileDetail(s, m.cluster_id).view, oneOff: null };
    const t = s.tickets.get(key);
    return { ok: true, pile: null, oneOff: t ? oneOffView(s, t) : null };
  });
}

const KEY_IN_TEXT = /\b[A-Z][A-Z0-9_]{0,30}-\d{1,9}\b/g;

/**
 * The proposals (of these rows) whose every request the caller may open: the ones it names, the members of the piles
 * it names, and any request key its stored warnings mention (a member that has left since). One membership query and
 * one batched permission check for the whole list.
 */
async function visibleProposals(projectKey: string, rows: repo.ProposalRow[]): Promise<repo.ProposalRow[]> {
  const parsed = rows.map((r) => ({ r, p: JSON.parse(r.payload) as Proposal }));
  const clusterIds = [...new Set(parsed.flatMap(({ p }) => [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])]))];
  const byCluster = new Map<string, string[]>();
  for (const m of clusterIds.length ? await repo.membershipsOfClusters(projectKey, clusterIds) : []) (byCluster.get(m.cluster_id) ?? byCluster.set(m.cluster_id, []).get(m.cluster_id)!).push(m.issue_key);
  const keysOf = new Map(
    parsed.map(({ r, p }) => [
      r.id,
      [
        ...new Set([
          ...p.ticket_ids,
          ...p.evidence_ids,
          ...[...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])].flatMap((c) => byCluster.get(c) ?? []),
          ...(r.warnings.match(KEY_IN_TEXT) ?? []),
        ]),
      ],
    ]),
  );
  const all = [...new Set([...keysOf.values()].flat())];
  const stored = all.length ? await repo.ticketsByKeys(all, 1) : [];
  const ok = await permittedKeys(stored);
  return rows.filter((r) => keysOf.get(r.id)!.every((k) => ok.has(k)));
}

const PILE_ID = /\bC\d{1,9}\b/g;

/**
 * How piles are named to agents: by their headline in quotes, never by the internal id (with the request count when
 * two piles share a headline). Built from what the caller may see; a pile they cannot see, or one that is gone, is
 * "another pile".
 */
async function pileNamer(projectKey: string, ids: string[]): Promise<(id: string | null) => string> {
  const want = [...new Set(ids)].filter((id) => /^C\d{1,9}$/.test(id));
  const s = want.length ? await loadSnapshot(projectKey, now(), callerVisibility, { clusters: want }) : null;
  const named = new Map<string, { h: string; n: number }>();
  for (const id of want) {
    const n = s?.members.get(id)?.length ?? 0;
    if (s && n) named.set(id, { h: headline(factsOf(s, id)), n });
  }
  const shared = (h: string) => [...named.values()].filter((x) => x.h === h).length > 1;
  return (id) => {
    const x = id ? named.get(id) : undefined;
    if (!x) return 'another pile';
    return shared(x.h) ? `“${x.h}” (${x.n} request${x.n === 1 ? '' : 's'})` : `“${x.h}”`;
  };
}

/** Text with every internal pile id replaced by the pile's name. */
const withPileNames = (text: string, name: (id: string) => string) => text.replace(PILE_ID, (id) => name(id));

const andList = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * What a proposal does, in the code's words, naming piles by their headline. The model's own reason is not shown: it
 * is free text written from the whole review window and may describe requests the agent cannot open.
 */
export function describeProposal(p: Proposal, source: 'reconcile' | 'rovo', name: (id: string | null) => string = (id) => id ?? 'a pile'): string {
  const ids = (xs: string[]) => xs.join(', ');
  const what =
    p.op === 'merge'
      ? `Merge ${andList(p.cluster_ids.map(name))} into one pile`
      : p.op === 'move'
        ? `Move ${ids(p.ticket_ids)} into ${name(p.to_cluster)}`
        : p.op === 'split'
          ? `Take ${ids(p.ticket_ids)} out of ${p.ticket_ids.length > 1 ? 'their piles' : 'its pile'}, each on its own`
          : `Group ${ids(p.ticket_ids)} in a new pile`;
  return source === 'rovo' ? `${what} (asked in Rovo)` : what;
}

/** Pending proposals the caller may see in full and that can still apply as proposed (passes.ts staleProposals). */
async function offeredProposals(projectKey: string): Promise<repo.ProposalRow[]> {
  const visible = await visibleProposals(projectKey, await repo.proposalsByStatus(projectKey, 'pending'));
  const stale = await staleProposals(projectKey, visible);
  return visible.filter((r) => !stale.has(r.id));
}

export async function listProposals({ context }: Request<Record<string, never>>): Promise<PendingProposalView[]> {
  const { projectKey } = await verifiedAgent(context);
  await schemaReady();
  const rows = await offeredProposals(projectKey);
  const parsed = rows.map((r) => ({ r, p: JSON.parse(r.payload) as Proposal, warnings: JSON.parse(r.warnings) as string[] }));
  const name = await pileNamer(
    projectKey,
    parsed.flatMap(({ p, warnings }) => [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : []), ...warnings.flatMap((w) => w.match(PILE_ID) ?? [])]),
  );
  return parsed.map(({ r, p, warnings }) => ({
    id: r.id,
    pass: Number(r.pass),
    source: r.source,
    op: r.op,
    reason: describeProposal(p, r.source, name),
    ticketIds: p.ticket_ids,
    clusterIds: p.cluster_ids,
    toCluster: p.to_cluster,
    warnings: warnings.map((w) => withPileNames(w, name)),
    createdAt: new Date(Number(r.created_ms)).toISOString(),
  }));
}

async function visibleProposal(projectKey: string, row: repo.ProposalRow): Promise<boolean> {
  return (await visibleProposals(projectKey, [row])).length === 1;
}

export async function acceptProposal({ payload, context }: Request<{ proposalId: string }>): Promise<ActionResult<{ status: string }>> {
  return guarded<{ status: string }>(context, async ({ projectKey, accountId }) => {
    const row = await repo.getProposal(String(payload?.proposalId ?? ''));
    if (!row || row.project_key !== projectKey || !(await visibleProposal(projectKey, row))) return { ok: false, error: 'unknown proposal' };
    const r = await acceptPending(projectKey, row.id, accountId);
    if (r.decidedBefore) return { ok: false, error: `The proposal was already ${r.status}.` };
    if (r.status === 'accepted') return { ok: true, status: r.status };
    const detail = r.detail ?? '';
    const name = await pileNamer(projectKey, detail.match(PILE_ID) ?? []);
    if (r.status === 'stale') return { ok: false, error: `Not applied: the piles changed since it was proposed (${withPileNames(detail.replace(/^stale: /, ''), name)}).` };
    return { ok: false, error: `Not applied: ${detail ? withPileNames(detail, name) : 'it no longer fits the piles'}` };
  });
}

export async function declineProposal({ payload, context }: Request<{ proposalId: string }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey, accountId }) => {
    const row = await repo.getProposal(String(payload?.proposalId ?? ''));
    if (!row || row.project_key !== projectKey || !(await visibleProposal(projectKey, row))) return { ok: false, error: 'unknown proposal' };
    const r = await declinePending(projectKey, row.id, accountId);
    if (r.decidedBefore) return { ok: false, error: `The proposal was already ${r.status}.` };
    return { ok: true };
  });
}

/** Demo load state for the caller's project. */
export async function getDemoStatus({ context }: Request<Record<string, never>>): Promise<ActionResult<{ demo: DemoStatusView }>> {
  return guarded<{ demo: DemoStatusView }>(context, async ({ projectKey }) => ({ ok: true, demo: await demoStatus(projectKey) }));
}

/** The next batch of demo requests in the caller's project, raised as the caller (src/forge/demo/load.ts). */
export async function loadDemoBatch({ context }: Request<Record<string, never>>): Promise<ActionResult<{ demo: DemoStatusView }>> {
  return guarded<{ demo: DemoStatusView }>(context, ({ projectKey, accountId }) => loadDemo(projectKey, accountId));
}

// A stored copy that no longer matches Jira (found while planning a send) is refreshed in the background.
setDriftHandler(async (keys) => {
  for (const k of keys) await pushJob({ kind: 'refresh', issueKey: k });
});

export const handlers = {
  getQueueView,
  fold,
  pullOut,
  undo,
  unfold,
  sendUpdate: sendUpdateResolver,
  getSendStatus,
  markVerified,
  clearPile,
  getRequest,
  getRequestPile,
  listProposals,
  acceptProposal,
  declineProposal,
  getDemoStatus,
  loadDemoBatch,
};

/** manifest: function `resolver`, handler forge/index.resolver */
export const resolver = makeResolver<PileupDefs>(handlers);

// ---------------------------------------------------------------- customer portal

export async function getRequestStatus({ context }: Request<Record<string, never>>): Promise<ReturnType<PortalDefs['getRequestStatus']>> {
  const none = { grouped: false, updates: 0, lastUpdateAt: null, others: 0 };
  const key: unknown = context.extension?.request?.key;
  if (typeof key !== 'string' || !KEY.test(key)) return none;
  try {
    const m = await repo.membershipOf(key);
    if (!m) return none;
    const c = await repo.getCluster(m.project_key, m.cluster_id);
    const posted = (await repo.updatesOfIssue(key)).filter((u) => u.state === 'posted');
    const last = posted.length ? Math.max(...posted.map((u) => Number(u.posted_ms))) : null;
    const grouped = !!c && c.folded_ms !== null;
    // Only what the customer was already told: whether their request is part of a confirmed incident, the updates
    // they received, and how many other people reported it (a count, never who).
    const others = grouped ? await repo.otherRequesters(m.project_key, m.cluster_id, key) : 0;
    return { grouped, updates: posted.length, lastUpdateAt: last === null ? null : new Date(last).toISOString(), others };
  } catch (e) {
    if (isMissingTable(e) || e instanceof SchemaPending) return none;
    throw e;
  }
}

const DEDUPE_MS = 10 * 60_000;
const ANSWER_TEXT = { moving: 'My orders are moving again.', blocked: 'My orders are still blocked.' } as const;

/**
 * The customer's answer on their own request. Only the person who raised it may answer. In an incident, the answer
 * is recorded as that request's verification there ("moving" verifies it, "blocked" takes it back); it is also
 * posted as the customer's own public comment.
 */
export async function answerRequestStatus({ payload, context }: Request<{ answer: 'moving' | 'blocked'; comment?: string; submissionId?: string }>): Promise<ActionResult<{ recorded: boolean; posted: boolean }>> {
  try {
    const key: unknown = context.extension?.request?.key;
    const accountId: unknown = context.accountId;
    const answer = payload?.answer;
    if (typeof key !== 'string' || !KEY.test(key)) return { ok: false, error: 'no request' };
    if (answer !== 'moving' && answer !== 'blocked') return { ok: false, error: 'answer is moving or blocked' };
    if (typeof accountId !== 'string' || !accountId) return { ok: false, error: 'Sign in to answer.' };
    await schemaReady();
    const row = await repo.getTicket(key);
    if (!row || row.requester_account !== accountId) return { ok: false, error: 'Only the person who raised this request can answer for it.' };
    // Jira decides, not Pileup's copy (which may lag a reporter change): the same issue, reported by this person now.
    const live = await jira.issueAsApp(key);
    if (!live || (row.issue_id && live.id !== row.issue_id) || live.reporter !== accountId) return { ok: false, error: 'Only the person who raised this request can answer for it.' };
    const id = typeof payload?.submissionId === 'string' ? payload.submissionId : '';
    const submission = id && !/^[\w-]{1,64}$/.test(id) ? createHash('sha256').update(id).digest('base64url') : id || null;
    const note = typeof payload?.comment === 'string' ? payload.comment.trim().slice(0, 2000) : '';
    const noteHash = note ? createHash('sha256').update(note).digest('base64url') : undefined;
    // One answer at a time per project (the engine lock). Every answer, in an incident or not, leaves a record of its
    // submission and whether its comment was posted: a retry of a posted answer (same submission id, or the same
    // answer within DEDUPE_MS) is not posted again; a retry of an answer whose comment failed is.
    const { recorded, posted } = await withEngineLock(
      row.project_key,
      async () => {
        const t = now();
        const lastRaw = await repo.getKv(`answer:${key}`);
        const last = lastRaw ? (JSON.parse(lastRaw) as { answer: string; at: number; posted: boolean; recorded: boolean; submission: string | null; noteHash?: string }) : null;
        if (last?.posted && ((submission && last.submission === submission) || (last.answer === answer && last.noteHash === noteHash && t - last.at < DEDUPE_MS))) return { recorded: last.recorded, posted: true };
        const m = await repo.membershipOf(key);
        const c = m ? await repo.getCluster(row.project_key, m.cluster_id) : undefined;
        const inIncident = !!m && !!c && c.folded_ms !== null;
        const text = note ? `${ANSWER_TEXT[answer]}\n\n${note}` : ANSWER_TEXT[answer];
        const posted = await jira.postCommentAsUser(key, text).catch(() => false);
        const stmts: repo.Stmt[] = [];
        if (inIncident) {
          const want = answer === 'moving' ? 1 : 0;
          stmts.push(repo.putVerifStmt({ project_key: row.project_key, cluster_id: m!.cluster_id, issue_key: key, verified: want, actor_id: accountId, at_ms: t, source: 'customer' }));
          // "Still blocked" reopens a cleared incident: it is not done for this customer.
          if (!want && c!.cleared_ms !== null && c!.cleared_ms !== undefined) stmts.push(repo.setClearedStmt(row.project_key, m!.cluster_id, null));
        }
        stmts.push(repo.putKvStmt(`answer:${key}`, JSON.stringify({ answer, at: t, posted, recorded: inIncident, submission, noteHash })));
        await commit(row.project_key, null, stmts, t);
        return { recorded: inIncident, posted };
      },
      LOCK_WAIT,
    );
    return { ok: true, recorded, posted };
  } catch (e) {
    return fail(e);
  }
}

/** manifest: function `portal-resolver`, handler forge/index.portal */
export const portal = makeResolver<PortalDefs>({ getRequestStatus, answerRequestStatus });
