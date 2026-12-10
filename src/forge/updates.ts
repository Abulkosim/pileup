// Sending one update of a pile: a public comment on each request of a requester not told yet, in that requester's
// language, and a link from every request in the pile to the pile's parent incident issue.
//
// The resolver only authorizes and plans (planSend, under the engine lock): it checks the caller may see the pile,
// comment on and link each request, fixes the recipients (with each request's issue id, reporter and security level
// at approval time) and the approved text in one immutable row, and returns a send id. The consumer (runSend) does
// the work in bounded batches and can stop and resume anywhere:
//   1. the parent incident: created once per pile (one owner, intent recorded before the POST, a validated token
//      search before any second create);
//   2. the link type, checked before anything is posted;
//   3. each delivery: claimed by one owner with a lease; right before the POST the request is re-read, and any change
//      since approval (deleted, moved, new reporter, new security level) cancels it for a fresh approval; the step
//      that lets the POST go out is atomic with the membership check, so a pull-out either stops it or is told it
//      is in flight; the comment is public explicitly and confirmed public through JSM; after a POST that may have
//      gone out, the request's comments are searched for the delivery's reference, and an unconfirmed one ends as
//      `unknown` (counted as told, never resent);
//   4. the links, each with a recorded outcome, so a failure is final and the send finishes.
import { randomUUID } from 'node:crypto';
import type { ActionResult, Lang, SendStatusView } from './contract';
import { permittedKeys, type Visibility } from './auth';
import { now } from './clock';
import * as jira from './jira';
import * as repo from './repo';
import { isPile, loadSnapshot, pileDetail } from './view';

const MAX_BODY = 5000;
/** Deliveries per consumer run; the job re-queues itself for the rest. */
export const SEND_BATCH = 20;
export const LINK_BATCH = 20;
/** Delivery rows created per run from the plan (the rest in the next run). */
const MATERIALIZE_BATCH = 100;
const DELIVERY_LEASE_MS = 10 * 60_000;
const INCIDENT_LEASE_MS = 5 * 60_000;
/** After a create whose outcome is unknown, wait this long for the search index before creating again. */
const AMBIGUOUS_WAIT_MS = 10 * 60_000;
const MAX_ATTEMPTS = 6;
/** The search for a possibly-posted comment starts this far before the attempt (clock skew). */
const SKEW_MS = 10 * 60_000;

export const sendIdOf = (projectKey: string, clusterId: string, n: number) => `${projectKey}:${clusterId}#${n}`;
export const deliveryRef = (sendId: string, issueKey: string) => `${sendId}|${issueKey}`;

/** A recipient as approved: the request, and what it was when the agent approved the text. */
export interface Recipient extends repo.PlanRecipient {
  issueId: string | null;
  account: string | null;
  security: string | null;
}

const cleanBodies = (b: Partial<Record<Lang, string>>) =>
  Object.fromEntries(
    (Object.entries(b ?? {}) as [string, unknown][])
      .filter(([, v]) => typeof v === 'string' && v.trim())
      .map(([k, v]) => [k, (v as string).trim()])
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
  // The pile first: nothing about it, an existing plan included, is answered to someone who cannot see it.
  const s = await loadSnapshot(projectKey, t, visible, { clusters: [pileId] });
  const c = s.clusters.get(pileId);
  if (!c || !isPile(s, pileId)) return { ok: false, error: `no pile ${pileId}` };
  const members = (s.members.get(pileId) ?? []).map((k) => s.tickets.get(k)!);
  const canComment = await permittedKeys(members, ['BROWSE_PROJECTS', 'ADD_COMMENTS']);
  const id = sendIdOf(projectKey, pileId, n);
  const want = cleanBodies(bodies);
  const plans = await repo.plansOfCluster(projectKey, pileId);
  const existing = plans.find((p) => Number(p.n) === n);
  if (existing) {
    const row = (await repo.getPlan(existing.send_id))!;
    const recips = JSON.parse(row.recipients) as Recipient[];
    if (!recips.some((r) => canComment.has(r.issueKey))) return { ok: false, error: `no pile ${pileId}` };
    // The same text, all of it: an empty or partial body set does not match a started update.
    if (JSON.stringify(cleanBodies(JSON.parse(row.bodies) as Partial<Record<Lang, string>>)) !== JSON.stringify(want)) {
      return { ok: false, error: `Update ${n} was already started with other text. It cannot change now; send update ${n + 1} for new text.` };
    }
    return { ok: true, sendId: existing.send_id, resumed: true };
  }
  if (c.folded_ms === null) return { ok: false, error: 'Fold the pile into an incident before sending an update.' };
  if (c.cleared_ms !== null && c.cleared_ms !== undefined) return { ok: false, error: 'This incident is cleared.' };
  const last = Math.max(0, ...plans.map((p) => Number(p.n)));
  if (n !== last + 1) return { ok: false, error: `The next update of this pile is ${last + 1}.` };
  const open = plans.find((p) => p.state === 'queued' || p.state === 'sending');
  if (open) return { ok: false, error: `Update ${open.n} is still being sent. Wait for it to finish.` };

  const { untoldRequests } = pileDetail(s, pileId);
  const canLink = await permittedKeys(members, ['BROWSE_PROJECTS', 'LINK_ISSUES']);
  const chosen = untoldRequests.filter((r) => canComment.has(r.issueKey));
  if (!chosen.length) return { ok: false, error: untoldRequests.length ? 'You cannot comment on any request in this pile that is waiting for an update.' : 'Every requester in this pile has been told already.' };
  const need = [...new Set(chosen.map((r) => r.lang))];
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
  // Each recipient as Jira has it now: what delivery will compare against before posting.
  const briefs = await jira.issuesAsApp(chosen.map((r) => r.issueKey));
  const recipients: Recipient[] = chosen
    .filter((r) => briefs.has(r.issueKey))
    .map((r) => {
      const b = briefs.get(r.issueKey)!;
      return { issueKey: r.issueKey, lang: r.lang, requester: r.requester, issueId: b.id, account: b.reporter, security: b.security };
    });
  if (!recipients.length) return { ok: false, error: 'None of the requests waiting for an update could be read in Jira.' };
  await repo.run(
    repo.insertPlanStmt({
      send_id: id,
      project_key: projectKey,
      cluster_id: pileId,
      n,
      bodies: JSON.stringify(Object.fromEntries(need.map((l) => [l, want[l]!]))),
      recipients: JSON.stringify(recipients),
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

async function appAccountId(): Promise<string | null> {
  return repo.getKv('app_account_id');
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
      const found = await jira.findIncidentByToken(plan.project_key, token, await appAccountId());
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
    // The intent is durable before the POST: if this run dies after Jira creates the issue, the next one searches
    // and waits for the index instead of creating a second incident.
    if (!(await repo.markIncidentCreating(plan.project_key, plan.cluster_id, owner, Date.now()))) return { retryInMs: 30_000 };
    const key = await jira.createIncident(plan.project_key, typeId, `Pileup: ${title}`, token, plan.cluster_id);
    if (!(await repo.setIncidentKeyOwned(plan.project_key, plan.cluster_id, owner, key))) return { retryInMs: 30_000 };
    return { key };
  } catch (e) {
    const definite = e instanceof jira.JiraError && !e.transient;
    await repo.releaseIncident(plan.project_key, plan.cluster_id, owner, definite ? null : Date.now());
    if (definite) {
      // Jira refused the create: nothing exists, so the intent mark must not make the next run wait.
      await repo.clearIncidentIntent(plan.project_key, plan.cluster_id);
      return { failed: `Could not create the incident issue: ${(e as Error).message.slice(0, 200)}` };
    }
    return { retryInMs: 60_000 };
  }
}

/** Why a request may no longer receive what was approved for it, or null when it still may. */
function changedSinceApproval(r: Recipient, b: jira.IssueBrief | null, plan: repo.PlanRow): string | null {
  if (!b) return 'the request was deleted';
  if (b.key !== r.issueKey || b.projectKey !== plan.project_key || (r.issueId && b.id !== r.issueId)) return 'the request was moved';
  if (r.account && b.reporter !== r.account) return 'the request has a new reporter since the update was approved; send it again';
  if (b.security !== (r.security ?? null)) return 'the request’s security level changed since the update was approved; send it again';
  return null;
}

/** One delivery, start to end or to a safe pause. */
async function deliver(plan: repo.PlanRow, d: repo.UpdateRow, r: Recipient | undefined, owner: string): Promise<void> {
  if (!(await repo.claimDelivery(d.update_id, d.issue_key, owner, Date.now(), Date.now() + DELIVERY_LEASE_MS))) {
    await repo.cancelIfNotMember(d.update_id, d.issue_key);
    return;
  }
  const attempts = Number(d.attempts) + 1;
  const member = (await repo.membershipOf(d.issue_key))?.cluster_id === plan.cluster_id;
  const ref = d.ref ?? deliveryRef(plan.send_id, d.issue_key);
  if (d.post_started_ms !== null && d.post_started_ms !== undefined) {
    // A POST may have gone out: reconcile it before anything else, member or not.
    const found = await jira.findDelivery(d.issue_key, ref, Number(d.post_started_ms) - SKEW_MS, await appAccountId());
    if ('found' in found) {
      await repo.markPosted(d.update_id, d.issue_key, owner, found.found, now());
      return;
    }
    if ('incomplete' in found) {
      // Never post on an incomplete search: it may have missed our comment. After the last attempt the outcome is
      // `unknown`: final, and counted as told so no later update writes to that requester again.
      if (attempts >= MAX_ATTEMPTS) await repo.endDelivery(d.update_id, d.issue_key, owner, 'unknown', `Could not confirm whether the update reached ${d.issue_key}; check its comments. (${found.incomplete})`);
      else await repo.releaseDelivery(d.update_id, d.issue_key, owner, found.incomplete);
      return;
    }
  }
  if (!member) {
    await repo.endDelivery(d.update_id, d.issue_key, owner, 'cancelled', 'the request left the pile');
    return;
  }
  if (attempts > MAX_ATTEMPTS) {
    await repo.endDelivery(d.update_id, d.issue_key, owner, 'failed', `gave up after ${MAX_ATTEMPTS} attempts: ${d.error ?? ''}`);
    return;
  }
  if (r) {
    const changed = changedSinceApproval(r, await jira.issueAsApp(d.issue_key), plan);
    if (changed) {
      await repo.endDelivery(d.update_id, d.issue_key, owner, 'cancelled', changed);
      return;
    }
  }
  if (!(await repo.markPostStarted(d.update_id, d.issue_key, owner, Date.now(), Date.now() + DELIVERY_LEASE_MS))) return; // removed, or the lease was lost
  try {
    const c = await jira.postPublicComment(d.issue_key, d.body, ref);
    if (c.authorId && !(await appAccountId())) await repo.putKv('app_account_id', c.authorId);
    if ((await jira.commentIsPublic(d.issue_key, c.id)) === false) {
      await repo.endDelivery(d.update_id, d.issue_key, owner, 'failed', `JSM shows the update on ${d.issue_key} as an internal note, so the customer cannot see it. Check the comment.`);
      return;
    }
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

const linkFailure = (v: string) => v !== 'linked' && v !== 'left';

/**
 * Runs a slice of one send: what is left of steps 1-4, bounded per run. Returns `more` when work is left (the caller
 * re-queues), or how long to wait.
 */
export async function runSend(sendId: string, opts: { deadline?: number } = {}): Promise<{ state: repo.PlanState | 'more'; retryInMs?: number }> {
  const plan = await repo.getPlan(sendId);
  if (!plan) return { state: 'failed' };
  if (plan.state === 'done' || plan.state === 'failed') return { state: plan.state };
  const late = () => !!opts.deadline && Date.now() > opts.deadline;
  const fail = async (error: string) => {
    await repo.setPlanState(sendId, 'failed', now(), error);
    return { state: 'failed' as const };
  };
  await repo.setPlanState(sendId, 'sending', now());
  const c = await repo.getCluster(plan.project_key, plan.cluster_id);
  if (!c || c.folded_ms === null) return fail('The pile is no longer an incident.');

  // 1. incident
  const s = await loadSnapshot(plan.project_key, now(), null, { clusters: [plan.cluster_id] });
  const inc = await ensureIncident(plan, pileDetail(s, plan.cluster_id).view.headline);
  if ('failed' in inc) return fail(inc.failed);
  if ('retryInMs' in inc) return { state: 'more', retryInMs: inc.retryInMs };
  const target = await jira.issueAsApp(inc.key);
  if (!target) return fail(`The incident issue ${inc.key} no longer exists.`);
  if (target.projectKey !== plan.project_key) return fail(`The incident issue ${inc.key} moved to another project.`);
  if (await jira.isCustomerRequest(inc.key)) return fail(`${inc.key} is a customer request, not an incident; fold the pile again with an incident issue.`);
  await repo.setPlanState(sendId, 'sending', now(), null, inc.key);

  // 2. link type, before anything is posted
  const linkType = await jira.pickLinkType();
  if (!linkType) return fail(`This site has no ${jira.INCIDENT_LINK_TYPES.join(' or ')} link type, so requests cannot be linked to the incident. Ask a Jira admin to add one.`);

  // 3. deliveries: materialize the plan's rows (idempotent, bounded), then a batch
  const recipients = JSON.parse(plan.recipients) as Recipient[];
  const byKey = new Map(recipients.map((r) => [r.issueKey, r]));
  const bodies = JSON.parse(plan.bodies) as Record<string, string>;
  const have = new Set((await repo.deliveryCounts(sendId)).map((r) => r.issue_key));
  const toInsert = recipients.filter((r) => !have.has(r.issueKey));
  for (const r of toInsert.slice(0, MATERIALIZE_BATCH)) {
    if (late()) return { state: 'more' };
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
  if (toInsert.length > MATERIALIZE_BATCH) return { state: 'more' };
  const owner = randomUUID();
  const batch = await repo.openDeliveries(sendId, SEND_BATCH);
  for (const d of batch) {
    if (late()) return { state: 'more' };
    await sendHooks.beforeDelivery?.(d.issue_key);
    await deliver(plan, d, byKey.get(d.issue_key), owner);
  }
  const open = (await repo.deliveryCounts(sendId)).filter((r) => r.state === 'pending' || r.state === 'posting');
  if (open.length) return { state: 'more', retryInMs: batch.length < SEND_BATCH ? 60_000 : 0 };

  // 4. links: each request the agent could link, if it is still in the pile and still that request. Every outcome is
  // recorded, so a refused link is reported and never blocks the send.
  const linkKeys = JSON.parse(plan.link_keys) as string[];
  const results = JSON.parse(plan.link_results ?? '{}') as Record<string, string>;
  const todo = linkKeys.filter((k) => !(k in results));
  for (const k of todo.slice(0, LINK_BATCH)) {
    if (late()) break;
    const m = await repo.membershipOf(k);
    const b = m?.cluster_id === plan.cluster_id ? await jira.issueAsApp(k) : null;
    if (!b || b.key !== k || b.projectKey !== plan.project_key) {
      results[k] = 'left';
      continue;
    }
    try {
      if (!(await jira.hasIncidentLink(k, inc.key, linkType))) await jira.linkToIncident(k, inc.key, linkType);
      await repo.setLinkedIncident(k, inc.key);
      results[k] = 'linked';
    } catch (e) {
      if (!(e instanceof jira.JiraError) || e.transient) {
        await repo.setLinkResults(sendId, results);
        throw e;
      }
      results[k] = `could not link ${k}: ${e.message.slice(0, 160)}`;
    }
  }
  await repo.setLinkResults(sendId, results);
  if (linkKeys.some((k) => !(k in results))) return { state: 'more' };
  const failedLinks = Object.values(results).filter(linkFailure);
  await repo.setPlanState(sendId, 'done', now(), failedLinks.length ? `${failedLinks.length} request(s) could not be linked to ${inc.key}.` : null, inc.key);
  return { state: 'done' };
}

/** Progress of a send, counting only the requests `visible` allows. Null when the caller can see none of it. */
export async function sendStatus(sendId: string, visible: Visibility, canOpen: (key: string) => Promise<boolean>): Promise<SendStatusView | null> {
  const plan = await repo.getPlan(sendId);
  if (!plan) return null;
  const recipients = JSON.parse(plan.recipients) as Recipient[];
  const rows = recipients.length ? await repo.ticketsByKeys(recipients.map((r) => r.issueKey), 1) : [];
  const can = await visible(rows);
  const mine = recipients.filter((r) => can.has(r.issueKey));
  if (!mine.length) return null;
  const byKey = new Map((await repo.deliveryCounts(sendId)).map((r) => [r.issue_key, r]));
  const count = (...st: string[]) => mine.filter((r) => st.includes(byKey.get(r.issueKey)?.state ?? '')).length;
  const errors = [...new Set(mine.map((r) => byKey.get(r.issueKey)).filter((d) => (d?.state === 'failed' || d?.state === 'unknown') && d.error).map((d) => d!.error!))];
  const error = plan.error ?? (errors.length ? errors.slice(0, 2).join(' ') : undefined);
  const incidentKey = plan.incident_key && (await canOpen(plan.incident_key)) ? plan.incident_key : null;
  return {
    ok: true,
    sendId,
    pileId: plan.cluster_id,
    n: Number(plan.n),
    state: plan.state,
    total: mine.length,
    posted: count('posted'),
    failed: count('failed', 'unknown'),
    cancelled: count('cancelled'),
    incidentKey,
    ...(error ? { error } : {}),
  };
}
