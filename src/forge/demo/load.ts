// The in-app demo load: replays the dev set's tickets (./tickets.ts) into the caller's service project as real JSM
// requests, raised by the calling agent, a batch per call (the page calls again while it shows "loading").
//
// - Offered only on a project with no issue at all, so a real desk is never written to (`blocked`).
// - The time anchor is fixed when the load starts (demo_loads.anchor_ms): the set is shifted so its last ticket is
//   at the anchor, gaps kept. Each request's shifted time, site, channel and requester are stored in demo_requests,
//   which ingest reads instead of the reporter's (the reporter is the agent). Jira's own creation time is not used.
// - Calls for one project are serialized by a lease on its demo_loads row; a call that cannot take it returns the
//   current state and does nothing.
// - A seed ticket is created at most once. Its row (the intent) is written before the POST and gets the issue key
//   after it. An intent without a key means the POST may or may not have created the request: the next call looks
//   for it among the project's recent issues (same summary, reported by the agent who posted, created after the
//   attempt; summaries are unique in the set) and posts again only when it is still absent RECOVER_AFTER_MS after the
//   attempt (the search index has caught up by then). A POST Jira refused with a 4xx created nothing: the intent goes.
import { randomUUID } from 'node:crypto';
import type { Ticket } from '../../core/index';
import { now } from '../clock';
import type { ActionResult, DemoStatusView } from '../contract';
import * as jira from '../jira';
import { pushJob } from '../jobs';
import * as repo from '../repo';
import { anchorDelta, shiftIso } from '../seed/meta';
import { DEMO_TICKETS } from './tickets';

/** Resolvers time out at 25 s; a batch stops starting new requests after this much of it. */
export const BATCH_BUDGET_MS = 15_000;
export const BATCH_MAX = 10;
/** Room left for one more POST: no new one starts later than BATCH_BUDGET_MS minus this. */
const POST_ROOM_MS = 2_500;
/** Longer than a resolver can run. */
const LEASE_MS = 30_000;
/** An attempt whose request is not found this long after it is taken as not created. */
export const RECOVER_AFTER_MS = 2 * 60_000;
/** Clock skew allowed between the app and Jira when matching a request to an attempt. */
const SKEW_MS = 5 * 60_000;

const SORTED: readonly Ticket[] = [...DEMO_TICKETS].sort((a, b) => Date.parse(a.created) - Date.parse(b.created) || a.id.localeCompare(b.id));
const BY_ID = new Map(DEMO_TICKETS.map((t) => [t.id, t]));
const norm = (s: string) => s.trim().replace(/\s+/g, ' ');

export async function demoStatus(projectKey: string): Promise<DemoStatusView> {
  const total = DEMO_TICKETS.length;
  if (!(await repo.getDemoLoad(projectKey))) return { state: 'none', loaded: 0, total, blocked: await jira.projectHasIssues(projectKey) };
  const loaded = await repo.demoLoadedCount(projectKey);
  return { state: loaded >= total ? 'done' : 'loading', loaded, total, blocked: false };
}

export async function loadDemoBatch(projectKey: string, accountId: string | null, opts: { budgetMs?: number; max?: number } = {}): Promise<ActionResult<{ demo: DemoStatusView }>> {
  const started = Date.now();
  const budgetMs = opts.budgetMs ?? BATCH_BUDGET_MS;
  const max = opts.max ?? BATCH_MAX;
  if (!(await repo.getDemoLoad(projectKey))) {
    if (await jira.projectHasIssues(projectKey)) return { ok: true, demo: await demoStatus(projectKey) };
    await repo.startDemoLoad(projectKey, now(), accountId, Date.now());
  }
  const owner = randomUUID();
  if (!(await repo.claimDemoLock(projectKey, owner, Date.now(), LEASE_MS))) return { ok: true, demo: await demoStatus(projectKey) };
  try {
    const load = (await repo.getDemoLoad(projectKey))!;
    let deskId = load.desk_id;
    let requestTypeId = load.request_type_id;
    if (!deskId || !requestTypeId) {
      const target = await jira.demoTarget(projectKey);
      if (typeof target === 'string') return { ok: false, error: target };
      ({ deskId, requestTypeId } = target);
      await repo.setDemoTarget(projectKey, deskId, requestTypeId);
    }
    const delta = anchorDelta(
      DEMO_TICKETS.map((t) => t.created),
      Number(load.anchor_ms),
    );
    const scale = demoScale();
    const rows = await repo.demoRequests(projectKey);
    const skip = new Set(rows.map((r) => r.seed_id));

    // Attempts whose outcome is unknown: find their request, or post again once it is surely absent.
    const open = rows.filter((r) => !r.issue_key);
    if (open.length) {
      const taken = new Set(rows.map((r) => r.issue_key).filter((k): k is string => !!k));
      const oldest = Math.min(...open.map((r) => Number(r.attempt_ms)));
      const recent = await jira.recentIssues(projectKey, (Date.now() - oldest + SKEW_MS) / 60_000 + 1);
      for (const r of open) {
        const t = BY_ID.get(r.seed_id);
        const hit = t && recent.find((i) => !taken.has(i.key) && norm(i.summary) === norm(t.summary) && i.reporter === r.actor_id && (i.createdMs === null || i.createdMs >= Number(r.attempt_ms) - SKEW_MS));
        if (hit) {
          await repo.setDemoKey(projectKey, r.seed_id, hit.key);
          await queueIngest(projectKey, hit.key, 0);
          taken.add(hit.key);
        } else if (t && Date.now() - Number(r.attempt_ms) >= RECOVER_AFTER_MS) skip.delete(r.seed_id);
      }
    }

    let posted = 0;
    for (const t of SORTED) {
      if (posted >= max || Date.now() - started > budgetMs - POST_ROOM_MS) break;
      if (skip.has(t.id)) continue;
      await repo.putDemoIntent({
        project_key: projectKey,
        seed_id: t.id,
        created: demoTime(t.created, delta, scale),
        site: t.site,
        channel: t.channel,
        requester_name: t.requester.name,
        requester_email: t.requester.email.toLowerCase(),
        requester_org: t.requester.org,
        actor_id: accountId,
        attempt_ms: Date.now(),
      });
      let key: string;
      try {
        key = await jira.createRequestAsUser(deskId, requestTypeId, t.summary, t.description);
      } catch (e) {
        if (e instanceof jira.JiraError && e.status < 500) {
          // Refused (bad request, no permission, rate limit): nothing was created.
          await repo.dropDemoIntent(projectKey, t.id);
          if (e.status === 429) break;
          return { ok: false, error: `Jira refused the demo request (${e.status}). ${e.message.slice(0, 200)}` };
        }
        // Unknown outcome (5xx, network): the intent stays and the next call looks for the request.
        console.warn(`demo ${t.id}: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
        break;
      }
      await repo.setDemoKey(projectKey, t.id, key);
      await queueIngest(projectKey, key, posted);
      posted++;
    }
  } finally {
    await repo.releaseDemoLock(projectKey, owner);
  }
  return { ok: true, demo: await demoStatus(projectKey) };
}

/**
 * Jira does not send the app the created event of a request the app itself raised (the trigger ignores the app's own
 * actions, even as the user), so the load queues each request's ingest. Spread a few seconds apart, so one batch
 * does not hit the model's per-minute token limit at once. The sweep re-queues any that were lost.
 */
async function queueIngest(projectKey: string, issueKey: string, n: number): Promise<void> {
  await pushJob({ kind: 'ingest', issueKey, projectKey }, 5 + n * 6);
}

/**
 * The review pass reads the last 7 days, and the demo set spans about 9. Loaded at once, its first two days would
 * never be reviewed (on a real desk each day is reviewed while it is recent). So the set's timeline is compressed to
 * fit in 6.5 days before its last request, order and relative gaps kept. PILEUP_DEMO_COMPRESS=0 keeps the original
 * gaps (the eval replay test uses it).
 */
export const DEMO_SPAN_MAX_MS = 6.5 * 86_400_000;
const LAST_MS = Math.max(...DEMO_TICKETS.map((t) => Date.parse(t.created)));
const FIRST_MS = Math.min(...DEMO_TICKETS.map((t) => Date.parse(t.created)));

export function demoScale(): number {
  if (process.env.PILEUP_DEMO_COMPRESS === '0') return 1;
  return Math.min(1, DEMO_SPAN_MAX_MS / Math.max(1, LAST_MS - FIRST_MS));
}

/** A demo request's time: `delta` shifts the set's last request to the anchor; earlier ones move closer by `scale`. */
export function demoTime(iso: string, delta: number, scale: number): string {
  const back = LAST_MS - Date.parse(iso);
  const squeeze = Math.round((back * (1 - scale)) / 60_000) * 60_000;
  return shiftIso(iso, delta + squeeze);
}
