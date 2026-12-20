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

/** A link endpoint as approved. */
export interface LinkTarget {
  key: string;
  issueId: string;
  security: string | null;
}

/** Called with requests whose stored copy is stale (the resolver queues a refresh). */
let onDrift: (keys: string[]) => Promise<void> = async () => {};
export function setDriftHandler(f: (keys: string[]) => Promise<void>): void {
  onDrift = f;
}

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
  audience?: string[],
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
  // The approval covers the requests the agent reviewed: a request that joined since is not added silently.
  if (audience) {
    const extra = chosen.filter((r) => !audience.includes(r.issueKey));
    if (extra.length) return { ok: false, error: `${extra.length} more request${extra.length === 1 ? '' : 's'} joined since you opened this update. Review it again before sending.` };
  }
  if (!chosen.length) return { ok: false, error: untoldRequests.length ? 'You cannot comment on any request in this pile that is waiting for an update.' : 'Every requester in this pile has been told already.' };
  const need = [...new Set(chosen.map((r) => r.lang))];
  const missing = need.filter((l) => !want[l]);
  if (missing.length) return { ok: false, error: `Missing the ${missing.join(', ')} update.` };
  const tooLong = need.filter((l) => want[l]!.length > MAX_BODY);
  if (tooLong.length) return { ok: false, error: `The ${tooLong.join(', ')} update is over ${MAX_BODY} characters.` };
  if (c.incident_key) {
    const target = await jira.issueAsUser(c.incident_key);
    if (!target) return { ok: false, error: 'You cannot open the incident these requests link to.' };
    if (!(await jira.permittedIssues([target.id], ['LINK_ISSUES'])).has(target.id)) return { ok: false, error: `You cannot link issues to ${c.incident_key}.` };
  } else if (!(await canCreateIncident())) {
    return { ok: false, error: `You cannot create the incident issue in ${projectKey}.` };
  }
  // Each request as Jira has it now. The draft was made from Pileup's copy: if Jira names another reporter or issue,
  // the copy is stale, so the plan is refused (and the copy refreshed) rather than written to someone else.
  const linkKeys = members.map((m) => m.issue_key).filter((k) => canLink.has(k));
  const briefs = await jira.issuesAsApp([...new Set([...chosen.map((r) => r.issueKey), ...linkKeys])]);
  const drifted = chosen.filter((r) => {
    const b = briefs.get(r.issueKey);
    const t0 = s.tickets.get(r.issueKey)!;
    return !b || (t0.issue_id && b.id !== t0.issue_id) || (b.reporter ?? null) !== (t0.requester_account ?? null);
  });
  if (drifted.length) {
    await onDrift(drifted.map((r) => r.issueKey));
    return { ok: false, error: `${drifted.map((r) => r.issueKey).join(', ')} changed in Jira since this draft (reporter or issue). Pileup is refreshing it; review the update again.` };
  }
  const recipients: Recipient[] = chosen.map((r) => {
    const b = briefs.get(r.issueKey)!;
    return { issueKey: r.issueKey, lang: r.lang, requester: r.requester, issueId: b.id, account: b.reporter, security: b.security };
  });
  // Link endpoints are snapshot too: a link goes only to the request the agent could link, unchanged.
  const links: LinkTarget[] = linkKeys.filter((k) => briefs.has(k)).map((k) => ({ key: k, issueId: briefs.get(k)!.id, security: briefs.get(k)!.security }));
  // The incident title is fixed now, from what this agent sees: the consumer never builds it from hidden requests.
  const title = pileDetail(s, pileId).view.headline;
  await repo.run(
    repo.insertPlanStmt({
      send_id: id,
      project_key: projectKey,
      cluster_id: pileId,
      n,
      bodies: JSON.stringify(Object.fromEntries(need.map((l) => [l, want[l]!]))),
      recipients: JSON.stringify(recipients),
      link_keys: JSON.stringify(links),
      title,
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
      return { failed: `${plan.project_key} has no issue type Pileup can create the parent incident with (it tries Incident, Problem, Task, Support, then any other type that needs no extra field).` };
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

/** Why a request may no longer receive what was approved for it, or null when it still may. Fails closed. */
function changedSinceApproval(r: Recipient | undefined, b: jira.IssueBrief | null, plan: repo.PlanRow): string | null {
  // A plan from before approval snapshots existed (or a row missing from it) cannot be checked: send it again.
  if (!r || !('issueId' in r) || !('account' in r) || !('security' in r)) return 'approved before Pileup recorded what was approved; send the update again';
  if (!b) return 'the request was deleted';
  if (b.key !== r.issueKey || b.projectKey !== plan.project_key || b.id !== r.issueId) return 'the request was moved';
  if ((b.reporter ?? null) !== (r.account ?? null)) return 'the request has a new reporter since the update was approved; send it again';
  if ((b.security ?? null) !== (r.security ?? null)) return 'the request’s security level changed since the update was approved; send it again';
  return null;
}

/**
 * Counts a delivery only when JSM says the customer sees the comment. The comment id is kept on the row first, so a
 * failed or unavailable confirmation is retried without another POST.
 */
async function confirm(d: repo.UpdateRow, owner: string, commentId: string, attempts: number): Promise<void> {
  const pub = await jira.commentIsPublic(d.issue_key, commentId);
  if (pub === true) await repo.markPosted(d.update_id, d.issue_key, owner, commentId, now());
  else if (pub === false) await repo.endDelivery(d.update_id, d.issue_key, owner, 'failed', `JSM shows the update on ${d.issue_key} as an internal note, so the customer cannot see it. Check the comment.`);
  else if (attempts >= MAX_ATTEMPTS) await repo.endDelivery(d.update_id, d.issue_key, owner, 'unknown', `The update was posted on ${d.issue_key}, but JSM could not confirm the customer sees it; check the comment.`);
  else await repo.releaseDelivery(d.update_id, d.issue_key, owner, 'waiting for JSM to confirm the comment is public');
}

/** One delivery, start to end or to a safe pause. `queued` is the row as listed; only the claimed row is trusted. */
async function deliver(plan: repo.PlanRow, queued: repo.UpdateRow, r: Recipient | undefined, owner: string): Promise<void> {
  if (!(await repo.claimDelivery(queued.update_id, queued.issue_key, owner, Date.now(), Date.now() + DELIVERY_LEASE_MS))) {
    await repo.cancelIfNotMember(queued.update_id, queued.issue_key);
    return;
  }
  // Re-read under the winning claim: another sender may have posted, or started to, since this batch was listed.
  const d = (await repo.getDelivery(queued.update_id, queued.issue_key))!;
  if (d.owner !== owner || d.state !== 'posting') return;
  const attempts = Number(d.attempts);
  const member = (await repo.membershipOf(d.issue_key))?.cluster_id === plan.cluster_id;
  const ref = d.ref ?? deliveryRef(plan.send_id, d.issue_key);
  if (d.comment_id) return confirm(d, owner, d.comment_id, attempts);
  if (d.post_started_ms !== null && d.post_started_ms !== undefined) {
    // A POST may have gone out: reconcile it before anything else, member or not.
    const found = await jira.findDelivery(d.issue_key, ref, Number(d.post_started_ms) - SKEW_MS, await appAccountId());
    if ('found' in found) {
      await repo.setDeliveryComment(d.update_id, d.issue_key, owner, found.found);
      return confirm(d, owner, found.found, attempts);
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
  const changed = changedSinceApproval(r, await jira.issueAsApp(d.issue_key), plan);
  if (changed) {
    await repo.endDelivery(d.update_id, d.issue_key, owner, 'cancelled', changed);
    return;
  }
  if (!(await repo.markPostStarted(d.update_id, d.issue_key, owner, Date.now(), Date.now() + DELIVERY_LEASE_MS))) return; // removed, or the lease was lost
  try {
    const c = await jira.postPublicComment(d.issue_key, d.body, ref);
    if (c.authorId && !(await appAccountId())) await repo.putKv('app_account_id', c.authorId);
    await repo.setDeliveryComment(d.update_id, d.issue_key, owner, c.id);
    await confirm(d, owner, c.id, attempts);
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
  // The title approved with the plan (older plans: a neutral one; never built from requests the agent did not see).
  const inc = await ensureIncident(plan, plan.title ?? `Incident ${plan.cluster_id}`);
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
  const targets = (JSON.parse(plan.link_keys) as (LinkTarget | string)[]).map((x) => (typeof x === 'string' ? { key: x, issueId: '', security: null, legacy: true } : x));
  const linkKeys = targets.map((x) => x.key);
  const results = JSON.parse(plan.link_results ?? '{}') as Record<string, string>;
  const cancelled = new Set((await repo.deliveryCounts(sendId)).filter((d) => d.state === 'cancelled').map((d) => d.issue_key));
  const todo = targets.filter((x) => !(x.key in results));
  for (const x of todo.slice(0, LINK_BATCH)) {
    const k = x.key;
    if (late()) break;
    if ('legacy' in x || cancelled.has(k)) {
      // No approval snapshot (an older plan), or its update was cancelled as changed since approval: not linked.
      results[k] = 'left';
      continue;
    }
    const m = await repo.membershipOf(k);
    const b = m?.cluster_id === plan.cluster_id ? await jira.issueAsApp(k) : null;
    if (!b || b.key !== k || b.projectKey !== plan.project_key || b.id !== x.issueId || (b.security ?? null) !== (x.security ?? null)) {
      results[k] = 'left';
      continue;
    }
    try {
      // Only a link Pileup creates is recorded by id (a pull-out removes it); an existing link is left alone.
      const had = await jira.hasIncidentLink(k, inc.key, linkType);
      if (!had) await jira.linkToIncident(k, inc.key, linkType);
      await repo.setLinkedIncident(k, inc.key, had ? null : await jira.incidentLinkId(k, inc.key, linkType));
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
  // Plan-wide text names no request and no incident: status builds its message per caller (sendStatus).
  await repo.setPlanState(sendId, 'done', now(), null, inc.key);
  return { state: 'done' };
}

/** Progress of a send, counting only the requests `visible` allows. Null when the caller can see none of it. */
export async function sendStatus(sendId: string, visible: Visibility, canOpen: (key: string) => Promise<boolean>): Promise<SendStatusView | null> {
  const plan = await repo.getPlan(sendId);
  if (!plan) return null;
  const recipients = JSON.parse(plan.recipients) as Recipient[];
  const results = JSON.parse(plan.link_results ?? '{}') as Record<string, string>;
  const keys = [...new Set([...recipients.map((r) => r.issueKey), ...Object.keys(results)])];
  const rows = keys.length ? await repo.ticketsByKeys(keys, 1) : [];
  const can = await visible(rows);
  const mine = recipients.filter((r) => can.has(r.issueKey));
  if (!mine.length) return null;
  const byKey = new Map((await repo.deliveryCounts(sendId)).map((r) => [r.issue_key, r]));
  const count = (...st: string[]) => mine.filter((r) => st.includes(byKey.get(r.issueKey)?.state ?? '')).length;
  const incidentKey = plan.incident_key && (await canOpen(plan.incident_key)) ? plan.incident_key : null;
  // Every message is built from what this caller may see: their requests' outcomes, and the incident by key only if
  // they can open it.
  const redact = (t: string) => (plan.incident_key && !incidentKey ? t.split(plan.incident_key).join('the incident') : t);
  const errors = [...new Set(mine.map((r) => byKey.get(r.issueKey)).filter((d) => (d?.state === 'failed' || d?.state === 'unknown') && d.error).map((d) => redact(d!.error!)))];
  const linkFails = Object.entries(results).filter(([k, v]) => can.has(k) && linkFailure(v)).length;
  if (linkFails) errors.push(`${linkFails} request(s) could not be linked to ${incidentKey ?? 'the incident'}.`);
  const error = plan.error ? redact(plan.error) : errors.length ? errors.slice(0, 3).join(' ') : undefined;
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
