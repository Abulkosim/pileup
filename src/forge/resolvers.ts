// UI resolvers. `resolver` serves the agent modules (queue page, request panel); `portal` serves the customer
// portal action and exposes one customer-safe read. Both are typed by the contract in ./contract.ts.
import { makeResolver, type Request } from '@forge/resolver';
import { randomUUID } from 'node:crypto';
import { applyProposals } from '../core/index';
import { now } from './clock';
import type { ActionResult, PendingProposalView, PileupDefs, PortalDefs, QueueView } from './contract';
import { isMissingTable } from './db';
import { acceptPending } from './passes';
import * as repo from './repo';
import { ensureSchema } from './schema';
import { EngineBusy, loadEngine, saveEngine, withEngineLock } from './state';
import { sendUpdate } from './updates';
import { emptyView, isPile, loadSnapshot, queueView } from './view';

export const AGENT_MODULES = new Set(['pileup-queue', 'pileup-request-panel']);
const KEY = /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/;
const PROJECT = /^[A-Z][A-Z0-9_]{0,30}$/;
const CLUSTER = /^C\d{1,9}$/;

export class Denied extends Error {}

interface Ctx {
  projectKey: string;
  accountId: string | null;
}

/** Agent calls only: from an agent module, by a licensed user, in a project. */
export function agentContext(context: Request['context']): Ctx {
  const moduleKey: unknown = context.moduleKey;
  const type: unknown = context.accountType;
  if (typeof moduleKey === 'string' && !AGENT_MODULES.has(moduleKey)) throw new Denied(`not available in ${moduleKey}`);
  if (type === 'customer' || type === 'anonymous' || type === 'unlicensed') throw new Denied('agents only');
  const projectKey: unknown = context.extension?.project?.key;
  if (typeof projectKey !== 'string' || !PROJECT.test(projectKey)) throw new Denied('no project in context');
  return { projectKey, accountId: typeof context.accountId === 'string' ? context.accountId : null };
}

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof EngineBusy) return { ok: false, error: 'Pileup is updating its piles. Try again in a minute.' };
  if (e instanceof Denied) return { ok: false, error: e.message };
  if (isMissingTable(e)) return { ok: false, error: 'Pileup is still setting up its storage. Try again in a minute.' };
  console.error(e);
  return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) };
}

async function guarded<T extends object = object>(context: Request['context'], f: (c: Ctx) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const c = agentContext(context);
    await ensureSchema();
    return await f(c);
  } catch (e) {
    return fail(e);
  }
}

export async function getQueueView({ payload, context }: Request<{ timeZone?: string }>): Promise<QueueView> {
  const c = agentContext(context);
  const t = now();
  try {
    await ensureSchema();
    return queueView(await loadSnapshot(c.projectKey, t), t, payload?.timeZone);
  } catch (e) {
    if (isMissingTable(e)) return emptyView(t, 'Pileup is setting up its storage. Requests appear here a few minutes after they arrive.');
    throw e;
  }
}

export async function fold({ payload, context }: Request<{ pileId: string; incidentKey?: string }>): Promise<ActionResult<{ decisionId: string }>> {
  return guarded<{ decisionId: string }>(context, async ({ projectKey, accountId }) => {
    const { pileId, incidentKey } = payload ?? ({} as { pileId: string });
    if (!CLUSTER.test(String(pileId))) return { ok: false, error: 'bad pile id' };
    if (incidentKey !== undefined && !KEY.test(incidentKey)) return { ok: false, error: 'bad incident key' };
    const t = now();
    const s = await loadSnapshot(projectKey, t);
    const c = s.clusters.get(pileId);
    if (!c || !isPile(s, pileId)) return { ok: false, error: `no pile ${pileId}` };
    if (c.folded_ms !== null) return { ok: false, error: 'This pile is already an incident.' };
    await repo.setFolded(projectKey, pileId, t, accountId, incidentKey ?? c.incident_key ?? null);
    const decisionId = randomUUID();
    await repo.upsertDecision({
      id: decisionId,
      project_key: projectKey,
      kind: 'fold',
      issue_key: null,
      cluster_id: pileId,
      actor_id: accountId,
      payload: JSON.stringify({ pileId, incidentKey: incidentKey ?? null, previousIncident: c.incident_key }),
      created_ms: t,
      undone_ms: null,
    });
    return { ok: true, decisionId };
  });
}

export async function pullOut({ payload, context }: Request<{ pileId: string; requestId: string }>): Promise<ActionResult<{ decisionId: string }>> {
  return guarded<{ decisionId: string }>(context, async ({ projectKey, accountId }) => {
    const { pileId, requestId } = payload ?? ({} as { pileId: string; requestId: string });
    if (!CLUSTER.test(String(pileId)) || !KEY.test(String(requestId))) return { ok: false, error: 'bad pile or request id' };
    return withEngineLock(
      projectKey,
      async () => {
        const t = now();
        const e = await loadEngine(projectKey, t);
        const from = e.state.clusters.find((c) => c.id === pileId);
        if (!from || !from.members.some((m) => m.ticket.id === requestId)) return { ok: false, error: `${requestId} is not in ${pileId}` };
        if (from.members.length < 2) return { ok: false, error: `${requestId} is already a one-off` };
        // Pass 0 marks an agent's change: a later reconcile pass that moves it again carries a warning and is held.
        const [r] = applyProposals(e.state, [{ op: 'split', cluster_ids: [], ticket_ids: [requestId], to_cluster: null, reason: 'Pulled out by an agent', evidence_ids: [] }], { pass: 0, accept: () => true });
        if (r?.status !== 'applied') return { ok: false, error: r?.detail ?? 'could not pull it out' };
        const to = e.state.clusters.find((c) => c.members.some((m) => m.ticket.id === requestId))!.id;
        await saveEngine(e, t);
        const decisionId = randomUUID();
        await repo.upsertDecision({
          id: decisionId,
          project_key: projectKey,
          kind: 'pull_out',
          issue_key: requestId,
          cluster_id: pileId,
          actor_id: accountId,
          payload: JSON.stringify({ requestId, from: pileId, to }),
          created_ms: t,
          undone_ms: null,
        });
        return { ok: true, decisionId };
      },
      { waitMs: 10_000 },
    );
  });
}

export async function undo({ payload, context }: Request<{ decisionId: string }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey }) => {
    const d = await repo.getDecision(String(payload?.decisionId ?? ''));
    if (!d || d.project_key !== projectKey || d.kind === 'engine') return { ok: false, error: 'nothing to undo' };
    if (d.undone_ms !== null) return { ok: true };
    const t = now();
    if (d.kind === 'fold') {
      const p = JSON.parse(d.payload) as { pileId: string; previousIncident: string | null };
      const sent = (await repo.updatesOfCluster(projectKey, p.pileId)).length;
      if (sent) return { ok: false, error: 'Customers were already written to about this incident; an update cannot be taken back.' };
      if (!(await repo.markUndone(d.id, t))) return { ok: true };
      await repo.setFolded(projectKey, p.pileId, null, null, p.previousIncident);
      return { ok: true };
    }
    const p = JSON.parse(d.payload) as { requestId: string; from: string; to: string };
    return withEngineLock(
      projectKey,
      async () => {
        const e = await loadEngine(projectKey, t);
        const [r] = applyProposals(e.state, [{ op: 'move', cluster_ids: [], ticket_ids: [p.requestId], to_cluster: p.from, reason: 'Pull-out undone by an agent', evidence_ids: [] }], { pass: 0, accept: () => true });
        if (r?.status !== 'applied') return { ok: false, error: `Cannot put ${p.requestId} back: ${r?.detail ?? 'the pile changed'}` };
        await saveEngine(e, t);
        await repo.markUndone(d.id, t);
        return { ok: true };
      },
      { waitMs: 10_000 },
    );
  });
}

export async function sendUpdateResolver({ payload, context }: Request<Parameters<PileupDefs['sendUpdate']>[0]>): Promise<ReturnType<PileupDefs['sendUpdate']>> {
  return guarded<{ posted: number; skipped: number; linked: number; incidentKey: string }>(context, async ({ projectKey, accountId }) => {
    const { pileId, n, bodies } = payload ?? ({} as Parameters<PileupDefs['sendUpdate']>[0]);
    if (!CLUSTER.test(String(pileId))) return { ok: false, error: 'bad pile id' };
    return sendUpdate(projectKey, pileId, Number(n), bodies ?? {}, accountId);
  });
}

export async function markVerified({ payload, context }: Request<{ pileId: string; requestId: string; verified: boolean }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey, accountId }) => {
    const { pileId, requestId, verified } = payload ?? ({} as { pileId: string; requestId: string; verified: boolean });
    if (!CLUSTER.test(String(pileId)) || !KEY.test(String(requestId))) return { ok: false, error: 'bad pile or request id' };
    const m = await repo.membershipOf(requestId);
    if (!m || m.project_key !== projectKey || m.cluster_id !== pileId) return { ok: false, error: `${requestId} is not in ${pileId}` };
    const c = await repo.getCluster(projectKey, pileId);
    if (!c || c.folded_ms === null) return { ok: false, error: 'Only requests in an incident are verified.' };
    await repo.upsertVerification({ issue_key: requestId, project_key: projectKey, cluster_id: pileId, verified: verified ? 1 : 0, actor_id: accountId, at_ms: now() });
    return { ok: true };
  });
}

export async function listProposals({ context }: Request<Record<string, never>>): Promise<PendingProposalView[]> {
  const { projectKey } = agentContext(context);
  await ensureSchema();
  return (await repo.proposalsByStatus(projectKey, 'pending')).map((r) => {
    const p = JSON.parse(r.payload) as { reason: string; ticket_ids: string[]; cluster_ids: string[]; to_cluster: string | null };
    return {
      id: r.id,
      pass: Number(r.pass),
      source: r.source,
      op: r.op,
      reason: p.reason,
      ticketIds: p.ticket_ids,
      clusterIds: p.cluster_ids,
      toCluster: p.to_cluster,
      warnings: JSON.parse(r.warnings) as string[],
      createdAt: new Date(Number(r.created_ms)).toISOString(),
    };
  });
}

export async function acceptProposal({ payload, context }: Request<{ proposalId: string }>): Promise<ActionResult<{ status: string }>> {
  return guarded<{ status: string }>(context, async ({ projectKey, accountId }) => {
    const r = await acceptPending(projectKey, String(payload?.proposalId ?? ''), accountId);
    if (r.decidedBefore) return { ok: false, error: `The proposal was already ${r.status}.` };
    return r.status === 'accepted' ? { ok: true, status: r.status } : { ok: false, error: `Not applied: ${r.detail ?? 'it no longer fits the piles'}` };
  });
}

export async function declineProposal({ payload, context }: Request<{ proposalId: string }>): Promise<ActionResult> {
  return guarded(context, async ({ projectKey, accountId }) => {
    const row = await repo.getProposal(String(payload?.proposalId ?? ''));
    if (!row || row.project_key !== projectKey) return { ok: false, error: 'unknown proposal' };
    await repo.decideProposal(row.id, 'declined', now(), accountId);
    return { ok: true };
  });
}

export const handlers = {
  getQueueView,
  fold,
  pullOut,
  undo,
  sendUpdate: sendUpdateResolver,
  markVerified,
  listProposals,
  acceptProposal,
  declineProposal,
};

/** manifest: function `resolver`, handler forge/index.resolver */
export const resolver = makeResolver<PileupDefs>(handlers);

// ---------------------------------------------------------------- customer portal

export async function getRequestStatus({ context }: Request<Record<string, never>>): Promise<ReturnType<PortalDefs['getRequestStatus']>> {
  const none = { grouped: false, updates: 0, lastUpdateAt: null };
  const key: unknown = context.extension?.request?.key;
  if (typeof key !== 'string' || !KEY.test(key)) return none;
  try {
    const m = await repo.membershipOf(key);
    if (!m) return none;
    const c = await repo.getCluster(m.project_key, m.cluster_id);
    const posted = (await repo.updatesOfIssue(key)).filter((u) => u.state === 'posted');
    const last = posted.length ? Math.max(...posted.map((u) => Number(u.posted_ms))) : null;
    // Only what the customer was already told: whether their request is part of a confirmed incident, and the updates they received.
    return { grouped: !!c && c.folded_ms !== null, updates: posted.length, lastUpdateAt: last === null ? null : new Date(last).toISOString() };
  } catch (e) {
    if (isMissingTable(e)) return none;
    throw e;
  }
}

/** manifest: function `portal-resolver`, handler forge/index.portal */
export const portal = makeResolver<PortalDefs>({ getRequestStatus });
