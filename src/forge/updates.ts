// Sending one update for a pile: a public comment on each request of a requester not told yet, in that requester's
// language, and a link from every request in the pile to the pile's parent incident issue.
//
// Idempotent per (pile, n). The recipients and bodies of update n are written to SQL before anything is posted;
// a retry with the same n only finishes what is missing. A delivery whose earlier attempt may have posted (crash
// after the POST) is checked against the request's public comments before posting again.
import { randomUUID } from 'node:crypto';
import type { ActionResult, Lang } from './contract';
import { now } from './clock';
import * as jira from './jira';
import * as repo from './repo';
import { loadSnapshot, pileDetail, type Snapshot } from './view';

const MAX_BODY = 5000;
const PARALLEL = 4;

export const updateId = (projectKey: string, clusterId: string, n: number) => `${projectKey}:${clusterId}#${n}`;

async function inBatches<T>(items: T[], f: (x: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += PARALLEL) await Promise.all(items.slice(i, i + PARALLEL).map(f));
}

/** The pile's parent incident issue: the one an agent named at fold, or one Pileup creates once. */
export async function ensureIncident(projectKey: string, c: repo.ClusterRow, title: string, s: Snapshot): Promise<string> {
  if (c.incident_key) return c.incident_key;
  let token = c.incident_token;
  if (token) {
    const found = await jira.findIncidentByToken(projectKey, token);
    if (found) {
      await repo.setIncidentKey(projectKey, c.cluster_id, found);
      return found;
    }
  } else {
    token = randomUUID();
    await repo.setIncidentToken(projectKey, c.cluster_id, token);
  }
  const keys = s.members.get(c.cluster_id) ?? [];
  const description = [`Pileup folded ${keys.length} requests that share one cause into this incident.`, `Requests: ${keys.join(', ')}`].join('\n\n');
  const typeId = await jira.pickIncidentType(projectKey);
  const key = await jira.createIncident(projectKey, typeId, `Pileup: ${title}`, description, token, c.cluster_id);
  await repo.setIncidentKey(projectKey, c.cluster_id, key);
  return key;
}

export async function sendUpdate(
  projectKey: string,
  pileId: string,
  n: number,
  bodies: Partial<Record<Lang, string>>,
  actorId: string | null,
): Promise<ActionResult<{ posted: number; skipped: number; linked: number; incidentKey: string }>> {
  if (!Number.isInteger(n) || n < 1) return { ok: false, error: 'n must be a positive integer' };
  const t = now();
  let s = await loadSnapshot(projectKey, t);
  const c = s.clusters.get(pileId);
  if (!c || (s.members.get(pileId)?.length ?? 0) < 2) return { ok: false, error: `no pile ${pileId}` };
  if (c.folded_ms === null) return { ok: false, error: 'Fold the pile into an incident before sending an update.' };

  const id = updateId(projectKey, pileId, n);
  const existing = s.updates.filter((u) => u.cluster_id === pileId);
  const known = new Set(existing.map((u) => Number(u.n)));
  if (!known.has(n)) {
    const last = Math.max(0, ...known);
    if (n !== last + 1) return { ok: false, error: `The next update of this pile is ${last + 1}.` };
    const unfinished = existing.filter((u) => Number(u.n) === last && u.state !== 'posted');
    if (unfinished.length) return { ok: false, error: `Update ${last} has not reached ${unfinished.length} requests yet. Send update ${last} again to finish it.` };
    const { untoldRequests } = pileDetail(s, pileId);
    if (!untoldRequests.length) return { ok: false, error: 'Every requester in this pile has been told already.' };
    const need = [...new Set(untoldRequests.map((r) => r.lang))];
    const missing = need.filter((l) => !(bodies[l] ?? '').trim());
    if (missing.length) return { ok: false, error: `Missing the ${missing.join(', ')} update.` };
    const tooLong = need.filter((l) => bodies[l]!.trim().length > MAX_BODY);
    if (tooLong.length) return { ok: false, error: `The ${tooLong.join(', ')} update is over ${MAX_BODY} characters.` };
    for (const r of untoldRequests) {
      await repo.insertDeliveryIfAbsent({
        update_id: id,
        issue_key: r.issueKey,
        project_key: projectKey,
        cluster_id: pileId,
        n,
        lang: r.lang,
        requester_email: r.requester,
        body: bodies[r.lang]!.trim(),
        state: 'pending',
        attempts: 0,
        comment_id: null,
        actor_id: actorId,
        created_ms: t,
        posted_ms: null,
      });
    }
    s = await loadSnapshot(projectKey, t);
  }

  const incidentKey = await ensureIncident(projectKey, s.clusters.get(pileId)!, pileDetail(s, pileId).view.headline, s);

  let posted = 0;
  let skipped = 0;
  const deliveries = s.updates.filter((u) => u.update_id === id);
  await inBatches(deliveries, async (d) => {
    if (d.state === 'posted') {
      skipped++;
      return;
    }
    const attempts = Number(d.attempts);
    if (!(await repo.claimDelivery(id, d.issue_key, attempts))) {
      skipped++;
      return;
    }
    if (attempts > 0) {
      // An earlier attempt may have posted before it failed: adopt that comment instead of posting twice.
      const prior = (await jira.listPublicComments(d.issue_key)).find((x) => x.body.trim() === d.body.trim());
      if (prior) {
        await repo.markPosted(id, d.issue_key, String(prior.id), now());
        posted++;
        return;
      }
    }
    const res = await jira.postPublicComment(d.issue_key, d.body);
    await repo.markPosted(id, d.issue_key, String(res.id), now());
    posted++;
  });

  // Every request in the pile is linked to the incident once, whether or not this update wrote to it.
  let linked = 0;
  let linkType: string | undefined;
  const members = (s.members.get(pileId) ?? []).map((k) => s.tickets.get(k)!).filter((r) => r.linked_incident !== incidentKey);
  await inBatches(members, async (r) => {
    const existingLinks = await jira.issueLinkKeys(r.issue_key);
    if (!existingLinks.includes(incidentKey)) {
      linkType ??= await jira.pickLinkType();
      await jira.linkToIncident(r.issue_key, incidentKey, linkType);
      linked++;
    }
    await repo.setLinkedIncident(r.issue_key, incidentKey);
  });
  return { ok: true, posted, skipped, linked, incidentKey };
}
