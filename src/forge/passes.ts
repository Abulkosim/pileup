// Reconcile tier in the app: when a pass is due, how it runs, and the accept policy.
// Policy: a proposal without warnings is applied at once. A proposal with a warning (a hard-rule conflict, a ticket an
// earlier pass or an agent already moved, a split that undoes hard evidence) or one that touches a pile an agent
// folded is held as `pending`; nothing changes until an agent accepts it.
import { applyProposals, reconcilePass, RECONCILE_MODEL, type EngineState, type Proposal } from '../core/index';
import { now } from './clock';
import { forgeLlm } from './llm';
import * as repo from './repo';
import { loadEngine, saveEngine, withEngineLock, type LoadedEngine } from './state';

const DAY = 86_400_000;
export const PASS_EVERY_TICKETS = 25;
/** A requested pass that has not run after this long is requested again. */
const REQUEST_STALE_MS = 30 * 60_000;

/** Due after 25 new tickets, or at the first sweep after 00:00 UTC when tickets came in since the last pass. */
export function passDue(meta: repo.MetaRow, nowMs: number): boolean {
  const since = Number(meta.tickets_since_pass ?? 0);
  if (since <= 0) return false;
  const lastPass = meta.last_pass_ms === null ? null : Number(meta.last_pass_ms);
  const requested = meta.pass_requested_ms === null ? null : Number(meta.pass_requested_ms);
  if (requested !== null && (lastPass === null || lastPass < requested) && nowMs - requested < REQUEST_STALE_MS) return false;
  if (since >= PASS_EVERY_TICKETS) return true;
  const ref = lastPass ?? (meta.first_ticket_ms === null ? null : Number(meta.first_ticket_ms));
  return ref !== null && Math.floor(nowMs / DAY) > Math.floor(ref / DAY);
}

/** Clusters a proposal would change, in the state as it is now. */
export function clustersTouched(p: Proposal, state: EngineState): string[] {
  const ofTicket = (id: string) => state.clusters.find((c) => c.members.some((m) => m.ticket.id === id))?.id;
  const ids = [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : []), ...p.ticket_ids.map(ofTicket).filter((x): x is string => !!x)];
  return [...new Set(ids)];
}

function foldedWarnings(p: Proposal, e: LoadedEngine): string[] {
  const folded = new Set(e.rows.filter((r) => r.folded_ms !== null).map((r) => r.cluster_id));
  return clustersTouched(p, e.state)
    .filter((id) => folded.has(id))
    .map((id) => `${id} is a folded incident; an agent decides changes to it`);
}

export interface PassSummary {
  pass: number;
  windowTickets: number;
  proposed: number;
  applied: number;
  pending: number;
  rejected: number;
  error?: string;
}

export async function runReconcile(projectKey: string, nowMs: number): Promise<PassSummary> {
  return withEngineLock(
    projectKey,
    async () => {
      const meta = (await repo.getMeta(projectKey))!;
      const ticketsSeen = Number(meta.tickets_since_pass ?? 0);
      const pass = Number(meta.pass_count ?? 0) + 1;
      const loaded = await loadEngine(projectKey, nowMs);
      const extra = new Map<Proposal, string[]>();
      const r = await reconcilePass(forgeLlm, loaded.state, {
        pass,
        now: nowMs,
        model: RECONCILE_MODEL,
        accept: (p, warnings) => {
          const fw = foldedWarnings(p, loaded);
          if (fw.length) extra.set(p, fw);
          return warnings.length === 0 && fw.length === 0;
        },
      });
      if (r.error) console.warn(`reconcile ${projectKey} pass ${pass}: ${r.error}`);
      await saveEngine(loaded, now());
      let i = 0;
      for (const a of r.applied) {
        const status: repo.ProposalStatus = a.status === 'declined' ? 'pending' : a.status;
        await repo.insertProposal({
          id: `${projectKey}:p${pass}:${++i}`,
          project_key: projectKey,
          pass,
          source: 'reconcile',
          op: a.proposal.op,
          payload: JSON.stringify(a.proposal),
          status,
          warnings: JSON.stringify([...a.warnings, ...(extra.get(a.proposal) ?? [])]),
          detail: a.detail ?? null,
          created_ms: nowMs,
          decided_ms: status === 'pending' ? null : nowMs,
          decided_by: status === 'pending' ? null : 'pileup',
        });
      }
      await repo.notePassDone(projectKey, pass, nowMs, ticketsSeen);
      const count = (s: string) => r.applied.filter((a) => a.status === s).length;
      return {
        pass,
        windowTickets: r.windowTickets,
        proposed: r.proposed,
        applied: count('applied'),
        pending: count('declined'),
        rejected: count('rejected'),
        ...(r.error ? { error: r.error } : {}),
      };
    },
    { waitMs: 60_000 },
  );
}

/**
 * Applies a held proposal (or a Rovo proposal) after an agent accepts it. The core re-checks it against the state as
 * it is now: if it no longer fits (a ticket moved meanwhile), it is rejected and nothing changes.
 */
export async function acceptPending(projectKey: string, proposalId: string, actorId: string | null): Promise<{ status: repo.ProposalStatus; decidedBefore?: true; detail?: string }> {
  return withEngineLock(
    projectKey,
    async () => {
      const row = await repo.getProposal(proposalId);
      if (!row || row.project_key !== projectKey) throw new Error('unknown proposal');
      if (row.status !== 'pending') return { status: row.status, decidedBefore: true };
      const p = JSON.parse(row.payload) as Proposal;
      const loaded = await loadEngine(projectKey, now());
      const [res] = applyProposals(loaded.state, [p], { pass: Number(row.pass), accept: () => true });
      if (!res || res.status !== 'applied') {
        await repo.decideProposal(proposalId, 'rejected', now(), actorId, res?.detail ?? 'no longer applies');
        return { status: 'rejected', detail: res?.detail };
      }
      await saveEngine(loaded, now());
      await repo.decideProposal(proposalId, 'accepted', now(), actorId);
      return { status: 'accepted' };
    },
    { waitMs: 15_000 },
  );
}
