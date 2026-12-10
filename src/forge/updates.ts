// Sending one update of a pile: a public comment on each request of a requester not told yet, in that requester's
// language, and a link from every request in the pile to the pile's parent incident issue.
//
// The resolver only authorizes and plans (planSend, under the engine lock): it checks the caller may comment on and
// link each request, fixes the recipients and the approved text in one immutable row, and returns a send id. The
// consumer (runSend) does the work in bounded batches and can stop and resume anywhere:
//   1. the parent incident: created once per pile (one owner at a time, a token searched for before any retry);
//   2. the link type, checked before anything is posted;
//   3. each delivery: claimed by one owner with a lease, only while the request is still in the pile; the comment
//      carries the delivery's reference as an entity property; after a POST that may have gone out, the request's
//      comments are searched for that reference before posting again, and an incomplete search never posts;
//   4. the links.
import type { ActionResult, Lang, SendStatusView } from './contract';
import { permittedKeys, type Visibility } from './auth';
import { now } from './clock';
import * as jira from './jira';
import * as repo from './repo';
import { isPile, loadSnapshot, pileDetail } from './view';
import { randomUUID } from 'node:crypto';

const MAX_BODY = 5000;
/** Deliveries per consumer run; the job re-queues itself for the rest. */
export const SEND_BATCH = 20;
export const LINK_BATCH = 20;
const DELIVERY_LEASE_MS = 10 * 60_000;
const INCIDENT_LEASE_MS = 5 * 60_000;
/** After a create whose outcome is unknown, wait this long for the search index before creating again. */
const AMBIGUOUS_WAIT_MS = 10 * 60_000;
const MAX_ATTEMPTS = 6;
/** The search for a possibly-posted comment starts this far before the attempt (clock skew). */
const SKEW_MS = 10 * 60_000;

export const sendIdOf = (projectKey: string, clusterId: string, n: number) => `${projectKey}:${clusterId}#${n}`;
export const deliveryRef = (sendId: string, issueKey: string) => `${sendId}|${issueKey}`;

const cleanBodies = (b: Partial<Record<Lang, string>>) =>
  Object.fromEntries(
    (Object.entries(b) as [Lang, string | undefined][])
      .filter(([, v]) => typeof v === 'string' && v.trim())
      .map(([k, v]) => [k, v!.trim()])
      .sort(([a], [b2]) => String(a).localeCompare(String(b2))),
  ) as Partial<Record<Lang, string>>;

/**
 * Authorizes and records update `n` of a pile. Call under the engine lock (folds, undo and pull-outs are serialized
 * with it). `visible` is the caller's view filter. Returns the send id; posting is the consumer's job.
 */
export async function planSend(
  projectKey: string,
  pileId: string,
  n: number,
  bodies: Partial<Record<Lang, string>>,
  actorId: string | null,
  visible: Visibility,
  canCreateIncident: () => Promise<boolean>,
): Promise<ActionResult<{ sendId: string; resumed: boolean }>> {
  if (!Number.isInteger(n) || n < 1) return { ok: false, error: 'n must be a positive integer' };
  const t = now();
  const id = sendIdOf(projectKey, pileId, n);
  const want = cleanBodies(bodies ?? {});
  const plans = await repo.plansOfCluster(projectKey, pileId);
  const existing = plans.find((p) => Number(p.n) === n);
  if (existing) {
    const row = (await repo.getPlan(existing.send_id))!;
    const had = JSON.parse(row.bodies) as Partial<Record<Lang, string>>;
    const same = Object.entries(want).every(([l, b]) => had[l as Lang] === b);
    if (!same) return { ok: false, error: `Update ${n} was already started with other text. It cannot change now; send update ${n + 1} for new text.` };
    return { ok: true, sendId: existing.send_id, resumed: true };
  }
  const s = await loadSnapshot(projectKey, t, visible, { clusters: [pileId] });
  const c = s.clusters.get(pileId);
  if (!c || !isPile(s, pileId)) return { ok: false, error: `no pile ${pileId}` };
  if (c.folded_ms === null) return { ok: false, error: 'Fold the pile into an incident before sending an update.' };
  if (c.cleared_ms !== null && c.cleared_ms !== undefined) return { ok: false, error: 'This incident is cleared.' };
  const last = Math.max(0, ...plans.map((p) => Number(p.n)));
  if (n !== last + 1) return { ok: false, error: `The next update of this pile is ${last + 1}.` };
  const open = plans.find((p) => p.state === 'queued' || p.state === 'sending');
  if (open) return { ok: false, error: `Update ${open.n} is still being sent. Wait for it to finish.` };

  const { untoldRequests } = pileDetail(s, pileId);
  const members = (s.members.get(pileId) ?? []).map((k) => s.tickets.get(k)!);
  const canComment = await permittedKeys(members, ['BROWSE_PROJECTS', 'ADD_COMMENTS']);
  const canLink = await permittedKeys(members, ['BROWSE_PROJECTS', 'LINK_ISSUES']);
  const recipients = untoldRequests.filter((r) => canComment.has(r.issueKey));
  if (!recipients.length) return { ok: false, error: untoldRequests.length ? 'You cannot comment on any request in this pile that is waiting for an update.' : 'Every requester in this pile has been told already.' };
  const need = [...new Set(recipients.map((r) => r.lang))];
  const missing = need.filter((l) => !want[l]);
  if (missing.length) return { ok: false, error: `Missing the ${missing.join(', ')} update.` };
  const tooLong = need.filter((l) => want[l]!.length > MAX_BODY);
  if (tooLong.length) return { ok: false, error: `The ${tooLong.join(', ')} update is over ${MAX_BODY} characters.` };
  if (c.incident_key) {
    const target = await jira.issueAsUser(c.incident_key);
    if (!target) return { ok: false, error: `You cannot open ${c.incident_key}, the incident these requests link to.` };
    if (!(await jira.permittedIssues([target.id], ['LINK_ISSUES'])).has(target.id)) return { ok: false, error: `You cannot link issues to ${c.incident_key}.` };
  } else if (!(await canCreateIncident())) {
    return { ok: false, error: `You cannot create the incident issue in ${projectKey}.` };
  }
  await repo.run(
    repo.insertPlanStmt({
      send_id: id,
      project_key: projectKey,
      cluster_id: pileId,
      n,
      bodies: JSON.stringify(Object.fromEntries(need.map((l) => [l, want[l]!]))),
      recipients: JSON.stringify(recipients.map((r) => ({ issueKey: r.issueKey, lang: r.lang, requester: r.requester }))),
      link_keys: JSON.stringify(members.map((m) => m.issue_key).filter((k) => canLink.has(k))),
      actor_id: actorId,
      state: 'queued',
      error: null,
      incident_key: c.incident_key,
      created_ms: t,
      updated_ms: t,
    }),
  );
  return { ok: true, sendId: id, resumed: false };
}

/** The pile's parent incident: the one an agent named at fold, or one Pileup creates exactly once. */
export async function ensureIncident(plan: repo.PlanRow, title: string): Promise<{ key: string } | { retryInMs: number } | { failed: string }> {
  const c = await repo.getCluster(plan.project_key, plan.cluster_id);
  if (!c) return { failed: `pile ${plan.cluster_id} no longer exists` };
  if (c.incident_key) return { key: c.incident_key };
  const owner = randomUUID();
  const fresh = randomUUID();
  const claimed = await repo.claimIncident(plan.project_key, plan.cluster_id, owner, fresh, Date.now(), INCIDENT_LEASE_MS);
  if (!claimed) {
    const again = await repo.getCluster(plan.project_key, plan.cluster_id);
    return again?.incident_key ? { key: again.incident_key } : { retryInMs: 30_000 };
  }
  const token = claimed.incident_token!;
  try {
    if (token !== fresh) {
      // A token from an earlier attempt: that attempt may have created the issue. Find it before creating another.
      const found = await jira.findIncidentByToken(plan.project_key, token);
      if (found) {
        await repo.setIncidentKeyOwned(plan.project_key, plan.cluster_id, owner, found);
        return { key: found };
      }
      const amb = claimed.incident_ambiguous_ms === null ? null : Number(claimed.incident_ambiguous_ms);
      if (amb !== null && Date.now() - amb < AMBIGUOUS_WAIT_MS) {
        await repo.releaseIncident(plan.project_key, plan.cluster_id, owner, null);
        return { retryInMs: AMBIGUOUS_WAIT_MS - (Date.now() - amb) };
      }
    }
    const typeId = await jira.pickIncidentType(plan.project_key);
    if (!typeId) {
      await repo.releaseIncident(plan.project_key, plan.cluster_id, owner, null);
      return { failed: `${plan.project_key} has no Incident, Problem or Task issue type for the parent incident.` };
    }
    const key = await jira.createIncident(plan.project_key, typeId, `Pileup: ${title}`, token, plan.cluster_id);
    if (!(await repo.setIncidentKeyOwned(plan.project_key, plan.cluster_id, owner, key))) return { retryInMs: 30_000 };
    return { key };
  } catch (e) {
    const definite = e instanceof jira.JiraError && !e.transient;
    await repo.releaseIncident(plan.project_key, plan.cluster_id, owner, definite ? null : Date.now());
    if (definite) return { failed: `Could not create the incident issue: ${(e as Error).message.slice(0, 200)}` };
    return { retryInMs: 60_000 };
  }
}

async function appAccountId(): Promise<string | null> {
  return repo.getKv('app_account_id');
}

/** One delivery, start to end or to a safe pause. */
async function deliver(plan: repo.PlanRow, d: repo.UpdateRow, owner: string): Promise<void> {
  if (!(await repo.claimDelivery(d.update_id, d.issue_key, owner, Date.now(), Date.now() + DELIVERY_LEASE_MS))) {
    await repo.cancelIfNotMember(d.update_id, d.issue_key);
    return;
  }
  const attempts = Number(d.attempts) + 1;
  // Still a request, still this key (a moved issue answers under its new key), still in the pile (the claim checked).
  const req = await jira.getRequest(d.issue_key).catch((e: unknown) => (e instanceof jira.JiraError && !e.transient ? null : Promise.reject(e)));
  if (!req || (req.issueKey && req.issueKey !== d.issue_key)) {
    await repo.endDelivery(d.update_id, d.issue_key, owner, 'cancelled', 'the request was deleted or moved');
    return;
  }
  const ref = d.ref ?? deliveryRef(plan.send_id, d.issue_key);
  if (d.post_started_ms !== null && d.post_started_ms !== undefined) {
    const r = await jira.findDelivery(d.issue_key, ref, Number(d.post_started_ms) - SKEW_MS, await appAccountId());
    if ('found' in r) {
      await repo.markPosted(d.update_id, d.issue_key, owner, r.found, now());
      return;
    }
    if ('incomplete' in r) {
      // Never post on an incomplete search: it may have missed our comment.
      if (attempts >= MAX_ATTEMPTS) await repo.endDelivery(d.update_id, d.issue_key, owner, 'failed', `Could not confirm whether the update reached ${d.issue_key}; check its comments. (${r.incomplete})`);
      else await repo.releaseDelivery(d.update_id, d.issue_key, owner, r.incomplete);
      return;
    }
  }
  if (attempts > MAX_ATTEMPTS) {
    await repo.endDelivery(d.update_id, d.issue_key, owner, 'failed', `gave up after ${MAX_ATTEMPTS} attempts: ${d.error ?? ''}`);
    return;
  }
  if (!(await repo.markPostStarted(d.update_id, d.issue_key, owner, Date.now()))) return; // lost the lease
  try {
    const c = await jira.postPublicComment(d.issue_key, d.body, ref);
    if (c.authorId && !(await appAccountId())) await repo.putKv('app_account_id', c.authorId);
    await repo.markPosted(d.update_id, d.issue_key, owner, c.id, now());
  } catch (e) {
    if (e instanceof jira.JiraError && !e.transient) {
      // A 4xx: Jira refused it, so nothing was posted.
      await repo.endDelivery(d.update_id, d.issue_key, owner, e.status === 404 ? 'cancelled' : 'failed', e.message);
      return;
    }
    // A 5xx, a timeout or a lost response: it may have been posted. The next attempt searches first.
    await repo.releaseDelivery(d.update_id, d.issue_key, owner, String((e as Error)?.message ?? e));
  }
}

/** Test hook: runs before each delivery (interleaving injection). */
export const sendHooks: { beforeDelivery?: (issueKey: string) => Promise<void> | void } = {};

/**
 * Runs a slice of one send: what is left of steps 1-4, at most SEND_BATCH deliveries and LINK_BATCH links.
 * Returns `more` when work is left (the caller re-queues), or how long to wait.
 */
export async function runSend(sendId: string, opts: { deadline?: number } = {}): Promise<{ state: repo.PlanState | 'more'; retryInMs?: number }> {
  const plan = await repo.getPlan(sendId);
  if (!plan) return { state: 'failed' };
  if (plan.state === 'done' || plan.state === 'failed') return { state: plan.state };
  const fail = async (error: string) => {
    await repo.setPlanState(sendId, 'failed', now(), error);
    return { state: 'failed' as const };
  };
  await repo.setPlanState(sendId, 'sending', now());
  const s = await loadSnapshot(plan.project_key, now(), null, { clusters: [plan.cluster_id] });
  const c = s.clusters.get(plan.cluster_id);
  if (!c || c.folded_ms === null) return fail('The pile is no longer an incident.');

  // 1. incident
  const inc = await ensureIncident(plan, pileDetail(s, plan.cluster_id).view.headline);
  if ('failed' in inc) return fail(inc.failed);
  if ('retryInMs' in inc) return { state: 'more', retryInMs: inc.retryInMs };
  const target = await jira.issueAsApp(inc.key);
  if (!target) return fail(`The incident issue ${inc.key} no longer exists.`);
  if (target.projectKey !== plan.project_key) return fail(`The incident issue ${inc.key} moved to another project.`);
  await repo.setPlanState(sendId, 'sending', now(), null, inc.key);

  // 2. link type, before anything is posted
  const linkType = await jira.pickLinkType();
  if (!linkType) return fail(`This site has no ${jira.INCIDENT_LINK_TYPES.join(' or ')} link type, so requests cannot be linked to the incident. Ask a Jira admin to add one.`);

  // 3. deliveries: materialize the plan's rows (idempotent), then a batch
  const recipients = JSON.parse(plan.recipients) as repo.PlanRecipient[];
  const bodies = JSON.parse(plan.bodies) as Record<string, string>;
  const have = new Set((await repo.deliveryCounts(sendId)).map((r) => r.issue_key));
  for (const r of recipients) {
    if (have.has(r.issueKey)) continue;
    await repo.insertDeliveryIfAbsent({
      update_id: sendId,
      issue_key: r.issueKey,
      project_key: plan.project_key,
      cluster_id: plan.cluster_id,
      n: Number(plan.n),
      lang: r.lang,
      requester_email: r.requester,
      body: bodies[r.lang]!,
      state: 'pending',
      attempts: 0,
      comment_id: null,
      actor_id: plan.actor_id,
      created_ms: now(),
      posted_ms: null,
      ref: deliveryRef(sendId, r.issueKey),
    });
  }
  const owner = randomUUID();
  const batch = await repo.openDeliveries(sendId, SEND_BATCH);
  for (const d of batch) {
    if (opts.deadline && Date.now() > opts.deadline) return { state: 'more' };
    await sendHooks.beforeDelivery?.(d.issue_key);
    await deliver(plan, d, owner);
  }
  const open = (await repo.deliveryCounts(sendId)).filter((r) => r.state === 'pending' || r.state === 'posting');
  if (open.length) return { state: 'more', retryInMs: batch.length < SEND_BATCH ? 60_000 : 0 };

  // 4. links: every request the agent could link that is still in the pile
  const linkKeys = JSON.parse(plan.link_keys) as string[];
  const current = new Set(s.members.get(plan.cluster_id) ?? []);
  const todo = linkKeys.filter((k) => current.has(k) && s.tickets.get(k)?.linked_incident !== inc.key);
  for (const k of todo.slice(0, LINK_BATCH)) {
    if (!(await jira.hasIncidentLink(k, inc.key, linkType))) await jira.linkToIncident(k, inc.key, linkType);
    await repo.setLinkedIncident(k, inc.key);
  }
  if (todo.length > LINK_BATCH) return { state: 'more' };
  await repo.setPlanState(sendId, 'done', now(), null, inc.key);
  return { state: 'done' };
}

/** Progress of a send, counting only the requests `visible` allows. */
export async function sendStatus(sendId: string, visible: Visibility): Promise<SendStatusView | null> {
  const plan = await repo.getPlan(sendId);
  if (!plan) return null;
  const recipients = JSON.parse(plan.recipients) as repo.PlanRecipient[];
  const rows = recipients.length ? await repo.ticketsByKeys(recipients.map((r) => r.issueKey), 1) : [];
  const can = await visible(rows);
  const byKey = new Map((await repo.deliveryCounts(sendId)).map((r) => [r.issue_key, r]));
  const mine = recipients.filter((r) => can.has(r.issueKey));
  const count = (st: string) => mine.filter((r) => byKey.get(r.issueKey)?.state === st).length;
  const errors = [...new Set(mine.map((r) => byKey.get(r.issueKey)).filter((d) => d?.state === 'failed' && d.error).map((d) => d!.error!))];
  const error = plan.error ?? (errors.length ? errors.slice(0, 2).join(' ') : undefined);
  return {
    ok: true,
    sendId,
    pileId: plan.cluster_id,
    n: Number(plan.n),
    state: plan.state,
    total: mine.length,
    posted: count('posted'),
    failed: count('failed'),
    cancelled: count('cancelled'),
    incidentKey: plan.incident_key,
    ...(error ? { error } : {}),
  };
}

