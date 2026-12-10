// UI resolvers. `resolver` serves the agent modules (queue page, request panel); `portal` serves the customer
// portal action. Both are typed by the contract in ./contract.ts.
//
// Every agent call is checked against Jira as the caller before anything is read or written: the module, then that
// the caller is an agent of the project (SERVICEDESK_AGENT, asked as them), then per request what they may open,
// comment on or link. Every change to piles (fold, unfold, pull-out, undo, verify, clear, accept, decline, send
// planning) runs under the project's engine lock and commits through the journal, so they are serialized with each
// other and with ingest and reconcile passes.
import { makeResolver, type Request } from '@forge/resolver';
import { randomUUID } from 'node:crypto';
import { applyProposals, type Proposal } from '../core/index';
import { callerVisibility, Denied, permittedKeys, requireAgent } from './auth';
import { now } from './clock';
import type { ActionResult, OneOffView, PendingProposalView, PileView, PileupDefs, PortalDefs, QueueView, RequestDetailView, SendStatusView } from './contract';
import { isMissingTable } from './db';
import * as jira from './jira';
import { pushJob } from './jobs';
import { acceptPending, declinePending } from './passes';
import * as repo from './repo';
import { ensureSchema } from './schema';
import { commit, EngineBusy, loadEngine, withEngineLock } from './state';
import { planSend, sendStatus } from './updates';
import { emptyView, isPile, loadSnapshot, oneOffView, pileDetail, queueView } from './view';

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
  if (isMissingTable(e)) return { ok: false, error: 'Pileup is still setting up its storage. Try again in a minute.' };
  console.error(e);
  return { ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) };
}

async function guarded<T extends object = object>(context: Request['context'], f: (c: Ctx) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const c = await verifiedAgent(context);
    await ensureSchema();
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
    await ensureSchema();
    return queueView(await loadSnapshot(c.projectKey, t, callerVisibility), t, payload?.timeZone);
  } catch (e) {
    if (isMissingTable(e)) return emptyView(t, 'Pileup is setting up its storage. Requests appear here a few minutes after they arrive.');
    throw e;
  }
}

/** The issue an agent names as the parent incident: it exists, they can open and link it, it is in this project, of an incident-like type, and not a customer request. */
async function validIncident(projectKey: string, key: string): Promise<string | null> {
  const i = await jira.issueAsUser(key);
  if (!i) return `${key} does not exist, or you cannot open it.`;
  if (i.projectKey !== projectKey) return `${key} is in ${i.projectKey}; the incident must be in ${projectKey}.`;
  if (i.issueType.subtask || !jira.INCIDENT_TYPES.some((t) => t.toLowerCase() === i.issueType.name.toLowerCase())) return `${key} is a ${i.issueType.name || 'issue'}; name an Incident, Problem or Task.`;
  if (await repo.getTicket(key)) return `${key} is a customer request, not an incident.`;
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

export async function pullOut({ payload, context }: Request<{ pileId: string; requestId: string }>): Promise<ActionResult<{ decisionId: string }>> {
  return guarded<{ decisionId: string }>(context, async ({ projectKey, accountId }) => {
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
        // The membership change cancels the request's unsent deliveries for this pile (state.ts, leftPileStmts).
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
        return { ok: true, decisionId };
      },
      LOCK_WAIT,
    );
  });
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
        // Sends are planned under this same lock, so no send can start between this check and the commit.
        if ((await repo.plansOfCluster(projectKey, p.pileId)).length) return { ok: false, error: 'Customers were already written to about this incident; an update cannot be taken back.' };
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
    const { pileId, n, bodies } = payload ?? ({} as Parameters<PileupDefs['sendUpdate']>[0]);
    if (!CLUSTER.test(String(pileId))) return { ok: false, error: 'bad pile id' };
    const r = await withEngineLock(
      projectKey,
      () => planSend(projectKey, pileId, Number(n), bodies ?? {}, accountId, callerVisibility, async () => (await jira.myProjectPermissions(projectKey, ['CREATE_ISSUES'])).has('CREATE_ISSUES')),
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
    return (await sendStatus(sendId, callerVisibility)) ?? { ok: false, error: 'unknown send' };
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
        await commit(projectKey, null, [repo.putVerifStmt({ project_key: projectKey, cluster_id: pileId, issue_key: requestId, verified: verified ? 1 : 0, actor_id: accountId, at_ms: t, source: 'agent' })], t);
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
        if (waiting.length) return { ok: false, error: `${waiting.length} of ${members.length} requests are not verified yet. Verify each request before clearing the incident.` };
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

/** Every request a proposal names or would move, so it is shown only to someone who may open all of them. */
async function proposalKeys(projectKey: string, p: Proposal): Promise<string[]> {
  const clusters = [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])];
  const members = clusters.length ? await repo.membershipsOfClusters(projectKey, clusters) : [];
  return [...new Set([...p.ticket_ids, ...p.evidence_ids, ...members.map((m) => m.issue_key)])];
}

async function visibleProposal(projectKey: string, row: repo.ProposalRow): Promise<boolean> {
  const keys = await proposalKeys(projectKey, JSON.parse(row.payload) as Proposal);
  if (!keys.length) return true;
  const rows = await repo.ticketsByKeys(keys, 1);
  if (rows.length !== keys.length) return false;
  const ok = await permittedKeys(rows);
  return keys.every((k) => ok.has(k));
}

export async function listProposals({ context }: Request<Record<string, never>>): Promise<PendingProposalView[]> {
  const { projectKey } = await verifiedAgent(context);
  await ensureSchema();
  const out: PendingProposalView[] = [];
  for (const r of await repo.proposalsByStatus(projectKey, 'pending')) {
    if (!(await visibleProposal(projectKey, r))) continue;
    const p = JSON.parse(r.payload) as { reason: string; ticket_ids: string[]; cluster_ids: string[]; to_cluster: string | null };
    out.push({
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
    });
  }
  return out;
}

export async function acceptProposal({ payload, context }: Request<{ proposalId: string }>): Promise<ActionResult<{ status: string }>> {
  return guarded<{ status: string }>(context, async ({ projectKey, accountId }) => {
    const row = await repo.getProposal(String(payload?.proposalId ?? ''));
    if (!row || row.project_key !== projectKey || !(await visibleProposal(projectKey, row))) return { ok: false, error: 'unknown proposal' };
    const r = await acceptPending(projectKey, row.id, accountId);
    if (r.decidedBefore) return { ok: false, error: `The proposal was already ${r.status}.` };
    if (r.status === 'stale') return { ok: false, error: `Not applied: the piles changed since it was proposed (${r.detail?.replace(/^stale: /, '') ?? ''}).` };
    return r.status === 'accepted' ? { ok: true, status: r.status } : { ok: false, error: `Not applied: ${r.detail ?? 'it no longer fits the piles'}` };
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

const ANSWER_TEXT = { moving: 'My orders are moving again.', blocked: 'My orders are still blocked.' } as const;

/**
 * The customer's answer on their own request. Only the person who raised it may answer. In an incident, the answer
 * is recorded as that request's verification there ("moving" verifies it, "blocked" takes it back); it is also
 * posted as the customer's own public comment.
 */
export async function answerRequestStatus({ payload, context }: Request<{ answer: 'moving' | 'blocked'; comment?: string }>): Promise<ActionResult<{ recorded: boolean; posted: boolean }>> {
  try {
    const key: unknown = context.extension?.request?.key;
    const accountId: unknown = context.accountId;
    const answer = payload?.answer;
    if (typeof key !== 'string' || !KEY.test(key)) return { ok: false, error: 'no request' };
    if (answer !== 'moving' && answer !== 'blocked') return { ok: false, error: 'answer is moving or blocked' };
    if (typeof accountId !== 'string' || !accountId) return { ok: false, error: 'Sign in to answer.' };
    await ensureSchema();
    const row = await repo.getTicket(key);
    if (!row || row.requester_account !== accountId) return { ok: false, error: 'Only the person who raised this request can answer for it.' };
    const recorded = await withEngineLock(
      row.project_key,
      async () => {
        const m = await repo.membershipOf(key);
        const c = m ? await repo.getCluster(row.project_key, m.cluster_id) : undefined;
        if (!m || !c || c.folded_ms === null) return false;
        const t = now();
        await commit(row.project_key, null, [repo.putVerifStmt({ project_key: row.project_key, cluster_id: m.cluster_id, issue_key: key, verified: answer === 'moving' ? 1 : 0, actor_id: accountId, at_ms: t, source: 'customer' })], t);
        return true;
      },
      LOCK_WAIT,
    );
    const text = typeof payload?.comment === 'string' && payload.comment.trim() ? payload.comment.trim().slice(0, 2000) : ANSWER_TEXT[answer];
    const posted = await jira.postCommentAsUser(key, text).catch(() => false);
    return { ok: true, recorded, posted };
  } catch (e) {
    return fail(e);
  }
}

/** manifest: function `portal-resolver`, handler forge/index.portal */
export const portal = makeResolver<PortalDefs>({ getRequestStatus, answerRequestStatus });
