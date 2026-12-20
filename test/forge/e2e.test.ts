// End to end, in process: the demo seeder replays the dev set as JSM requests on a fake site; product events reach
// the trigger on the set's own timeline; the consumer extracts signatures and groups (instant tier); the 5-minute
// sweep runs reconcile passes; getQueueView builds the page's view from stored state. Every LLM answer comes from
// the eval's cache, so the run costs nothing and must reproduce eval/results/dev-tiered-sonnet.json exactly.
// Later steps act on the resulting piles: fold, updates (idempotent), pull-out and undo, verify, Rovo, portal.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Demo mode: the seeder's replay metadata (original time, site, channel) is read.
process.env.PILEUP_DEMO = '1';

vi.mock('@forge/sql', async () => (await import('./fakes/sql.js')).forgeSqlModule);
vi.mock('@forge/llm', async () => (await import('./fakes/llm.js')).forgeLlmModule);
vi.mock('@forge/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@forge/api')>();
  const { requestJira, requestJiraAsUser } = await import('./fakes/jira.js');
  const api = { asApp: () => ({ requestJira }), asUser: () => ({ requestJira: requestJiraAsUser }) };
  return { ...actual, default: api, asApp: api.asApp, asUser: api.asUser, requestJira };
});
vi.mock('@forge/events', async (importOriginal) => ({ ...(await importOriginal<typeof import('@forge/events')>()), Queue: (await import('./fakes/events.js')).FakeQueue }));

import type { Ticket } from '../../src/core/index.js';
import type { PileView, QueueView } from '../../src/forge/contract.js';
import * as app from '../../src/forge/index.js';
import { pushJob } from '../../src/forge/jobs.js';
import { seed } from '../../src/forge/seed/seed.js';
import { SEED_PROPERTY, type SeedMeta } from '../../src/forge/seed/meta.js';
import { HEADLINE_MAX } from '../../src/forge/contract.js';
import { agentContext, at, deliverEvents, drain, invoke, invokePortal, resetAll } from './harness.js';
import { site, userHttp } from './fakes/jira.js';
import { fakeLlm } from './fakes/llm.js';
import { fakeSql } from './fakes/sql.js';

const ROOT = process.cwd();
const raw = JSON.parse(readFileSync(join(ROOT, 'data/dev/raw.json'), 'utf8')) as { tickets: Ticket[] };
const expected = JSON.parse(readFileSync(join(ROOT, 'eval/results/dev-tiered-sonnet.json'), 'utf8')) as {
  clusters: string[][];
  cost: { freshCalls: number; cachedCalls: number };
  reconcile: { passes: { now: number; applied: { status: string }[] }[] };
};
const FIVE_MIN = 5 * 60_000;

let devIdOf = new Map<string, string>(); // Jira key -> dev id
let keyOf = new Map<string, string>(); // dev id -> Jira key
let view: QueueView;
const sorted = [...raw.tickets].sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
const lastMs = Date.parse(sorted[sorted.length - 1]!.created);

/** The agent at the queue: accepts every proposal a pass held, right after the pass. */
async function acceptHeld() {
  for (const p of await invoke<{ id: string }[]>('listProposals', {})) expect(await invoke('acceptProposal', { proposalId: p.id })).toEqual({ ok: true, status: 'accepted' });
}
const devClusters = (piles: PileView[]) => piles.map((p) => p.members.map((m) => devIdOf.get(m.id)!).sort().join(' ')).sort();
const comments = (key: string) => site.issues.get(key)!.comments.filter((c) => c.author === site.appAccount);

describe('Pileup on Forge, dev set end to end', () => {
  beforeAll(() => {
    resetAll();
  });

  it('seeder dry run reads only', async () => {
    const r = await seed({ http: userHttp, projectKey: 'DEMO', tickets: raw.tickets, dryRun: true, anchor: 'original' });
    expect(r.wouldCreate).toHaveLength(150);
    expect(r.created).toHaveLength(0);
    expect(site.writes()).toEqual([]);
    expect(site.issues.size).toBe(0);
  });

  it('seeder creates every request once, and a rerun creates nothing', async () => {
    const first = await seed({ http: userHttp, projectKey: 'DEMO', tickets: raw.tickets, dryRun: false, anchor: 'original' });
    expect(first.created).toHaveLength(150);
    expect(new Set(first.customersCreated).size).toBe(new Set(raw.tickets.map((t) => t.requester.email.toLowerCase())).size);
    const writes = site.writes().length;
    const again = await seed({ http: userHttp, projectKey: 'DEMO', tickets: raw.tickets, dryRun: false, anchor: 'original' });
    expect(again.created).toHaveLength(0);
    expect(again.alreadySeeded).toBe(150);
    expect(site.writes().length).toBe(writes);
    expect(site.outbox.filter((e) => e.eventType === 'avi:jira:created:issue')).toHaveLength(150);
    for (const is of site.issues.values()) {
      const meta = is.properties.get(SEED_PROPERTY) as SeedMeta;
      devIdOf.set(is.key, meta.id);
    }
    keyOf = new Map([...devIdOf].map(([k, v]) => [v, k]));
    fakeLlm.toDevId = devIdOf;
  });

  it('seeder adopts a request whose marker was lost instead of creating it twice', async () => {
    const key = keyOf.get('T-150')!;
    const meta = site.issues.get(key)!.properties.get(SEED_PROPERTY);
    site.issues.get(key)!.properties.delete(SEED_PROPERTY);
    const r = await seed({ http: userHttp, projectKey: 'DEMO', tickets: raw.tickets, dryRun: false, anchor: 'original' });
    expect(r.created).toHaveLength(0);
    expect(r.adopted).toEqual([key]);
    expect(site.issues.get(key)!.properties.get(SEED_PROPERTY)).toEqual(meta);
  });

  it('replays the timeline through trigger, consumer and sweep with only cached LLM answers', async () => {
    const createdOf = new Map([...devIdOf].map(([k, id]) => [k, Date.parse(raw.tickets.find((t) => t.id === id)!.created)]));
    // No ticket sits exactly on a pass boundary, so "deliver, then sweep" at a tick matches the eval's order.
    expect(sorted.some((t) => Date.parse(t.created) % 86_400_000 === 0)).toBe(false);
    let passes = 0;
    for (let t = Math.ceil(Date.parse(sorted[0]!.created) / FIVE_MIN) * FIVE_MIN; t <= lastMs + FIVE_MIN; t += FIVE_MIN) {
      at(t);
      await deliverEvents((e) => createdOf.get(e.issue.key)! <= t);
      await drain();
      const s = await app.sweep();
      passes += s.requested.length;
      await drain();
      await acceptHeld();
    }
    // The eval ran one more pass a minute after the last ticket; run it as a requested pass.
    at(lastMs + 60_000);
    await pushJob({ kind: 'reconcile', projectKey: 'DEMO', now: lastMs + 60_000 });
    await drain();
    await acceptHeld();
    passes++;

    expect(passes).toBe(expected.reconcile.passes.length);
    expect(fakeLlm.misses).toEqual([]);
    expect(fakeLlm.calls).toHaveLength(expected.cost.freshCalls + expected.cost.cachedCalls);
    expect(fakeLlm.calls.filter((c) => c.tool === 'record_signature')).toHaveLength(150);
    expect(fakeLlm.calls.filter((c) => c.tool === 'propose_changes').every((c) => c.model === 'claude-sonnet-5-5')).toBe(true);
    expect(fakeLlm.calls.filter((c) => c.tool === 'record_signature').every((c) => c.model === 'claude-haiku-5-5')).toBe(true);
    const meta = fakeSql.rows('engine_meta')[0]!;
    expect(meta.pass_count).toBe(expected.reconcile.passes.length);
    expect(meta.pass_watermark).toBe(150); // every ingested request was reviewed
    // The eval applies every proposal; the app applies only what the code's rules support and holds the rest for an
    // agent. Here the agent accepted each held proposal at once, so the piles match; the audit says who decided.
    const rows = fakeSql.rows('proposals');
    expect(rows.map((p) => (p.status === 'accepted' ? 'applied' : p.status))).toEqual(expected.reconcile.passes.flatMap((p) => p.applied.map((a) => a.status)));
    expect(rows.filter((p) => p.status === 'accepted').map((p) => JSON.parse(String(p.payload)).ticket_ids.map((k: string) => devIdOf.get(k)))).toEqual([['T-055']]);
    expect(rows.find((p) => p.status === 'accepted')!.warnings).toMatch(/one-off/);
  }, 120_000);

  it('getQueueView builds the piles of eval/results/dev-tiered-sonnet.json', async () => {
    view = await invoke<QueueView>('getQueueView', { timeZone: 'Europe/Paris' });
    expect(view.source.kind).toBe('core');
    expect(view.timeZone).toBe('Europe/Paris');
    expect(devClusters(view.piles)).toEqual(expected.clusters.map((c) => [...c].sort().join(' ')).sort());
    const inPiles = expected.clusters.flat().length;
    expect(view.readCount).toBe(150);
    expect(view.arrivals).toHaveLength(150);
    expect(view.oneOffs).toHaveLength(150 - inPiles);
    expect(view.unreadDemo).toEqual([]);
    expect(view.arrivals.filter((a) => a.pileId).length).toBe(inPiles);
    for (const p of view.piles) {
      expect(p.state).toBe('forming');
      expect(p.headline.length).toBeLessThanOrEqual(HEADLINE_MAX);
      expect(p.members.every((m) => m.state === 'proposed')).toBe(true);
      expect(p.blast.requests).toBe(p.members.length);
      expect(p.why.length).toBeGreaterThan(0);
      for (const w of p.why) expect(w.matches.every((id) => p.members.some((m) => m.id === id))).toBe(true);
    }
    // Every request belongs to exactly one place.
    const ids = [...view.piles.flatMap((p) => p.members.map((m) => m.id)), ...view.oneOffs.map((o) => o.id)];
    expect(new Set(ids).size).toBe(150);
  });

  it('an event delivered twice does not ingest twice', async () => {
    const key = keyOf.get('T-001')!;
    const calls = fakeLlm.calls.length;
    await app.onIssueEvent({ eventType: 'avi:jira:created:issue', issue: { key, fields: { project: { key: 'DEMO', projectTypeKey: 'service_desk' } } } });
    await drain();
    expect(fakeLlm.calls.length).toBe(calls);
    expect(fakeSql.rows('tickets')).toHaveLength(150);
  });

  let big: PileView;
  it('fold turns a forming pile into an incident, and undo turns it back', async () => {
    big = [...view.piles].sort((a, b) => b.members.length - a.members.length)[0]!;
    expect(big.members).toHaveLength(25);
    const f1 = await invoke('fold', { pileId: big.id });
    expect(f1.ok).toBe(true);
    let v = await invoke<QueueView>('getQueueView', {});
    let p = v.piles.find((x) => x.id === big.id)!;
    expect(p.state).toBe('incident');
    expect(p.waiting).toBe(25);
    expect(p.drafts?.map((d) => d.lang).sort()).toEqual(Object.keys(p.untold).sort());
    for (const d of p.drafts!) expect(d.words).toBeLessThan(60);
    expect(await invoke('undo', { decisionId: f1.decisionId })).toEqual({ ok: true });
    v = await invoke<QueueView>('getQueueView', {});
    expect(v.piles.find((x) => x.id === big.id)!.state).toBe('forming');
    expect((await invoke('fold', { pileId: big.id })).ok).toBe(true);
    v = await invoke<QueueView>('getQueueView', {});
    p = v.piles.find((x) => x.id === big.id)!;
    big = p;
    expect(site.writes().filter((w) => w.as === 'app')).toEqual([]); // folding writes nothing to Jira
  });

  it('sendUpdate plans the update and returns a send id; the consumer posts one comment per request in its requester language, links each to one incident; a resend is idempotent', async () => {
    const bodies = Object.fromEntries(big.drafts!.map((d) => [d.lang, d.body]));
    const r1 = await invoke('sendUpdate', { pileId: big.id, n: 1, bodies });
    expect(r1).toEqual({ ok: true, sendId: `DEMO:${big.id}#1` });
    expect(site.writes().filter((w) => w.as === 'app')).toEqual([]); // the resolver itself posts nothing
    expect(await invoke('getSendStatus', { sendId: r1.sendId })).toMatchObject({ ok: true, state: 'queued', total: 25, posted: 0 });
    await drain();
    const st = await invoke('getSendStatus', { sendId: r1.sendId });
    expect(st).toMatchObject({ ok: true, state: 'done', total: 25, posted: 25, failed: 0, cancelled: 0 });
    const incident = st.incidentKey as string;
    expect(site.issues.get(incident)!.issueTypeId).toBe('12'); // the site's Incident type
    // Each requester is written to in the language of their latest request in the pile, on every request of theirs.
    const latest = new Map<string, (typeof big.members)[number]>();
    for (const m of [...big.members].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) latest.set(site.issues.get(m.id)!.reporter, m);
    for (const m of big.members) {
      const c = comments(m.id);
      expect(c).toHaveLength(1);
      expect(c[0]!.public).toBe(true);
      expect(c[0]!.body).toBe(bodies[latest.get(site.issues.get(m.id)!.reporter)!.lang]);
      expect(c[0]!.properties?.get('pileup.delivery')).toEqual({ ref: `${r1.sendId}|${m.id}` });
    }
    expect(big.members.filter((m) => m.lang !== latest.get(site.issues.get(m.id)!.reporter)!.lang).length).toBeLessThan(3);
    expect(site.links.filter((l) => l.outward === incident && l.type === 'Problem/Incident')).toHaveLength(25);
    const jiraWrites = site.writes().length;

    const r2 = await invoke('sendUpdate', { pileId: big.id, n: 1, bodies });
    expect(r2).toEqual(r1);
    await drain();
    expect(site.writes().length).toBe(jiraWrites);
    for (const m of big.members) expect(comments(m.id)).toHaveLength(1);
    expect([...site.issues.values()].filter((i) => !i.isRequest)).toHaveLength(1);
    expect((await invoke('sendUpdate', { pileId: big.id, n: 1, bodies: { ...bodies, EN: 'Other words' } })).ok).toBe(false); // update 1 is fixed

    const v = await invoke<QueueView>('getQueueView', {});
    const p = v.piles.find((x) => x.id === big.id)!;
    expect(p.state).toBe('update_sent');
    expect(p.updates).toHaveLength(1);
    expect(p.updates[0]!.requesters).toBe(p.blast.requesters);
    expect(p.untold).toEqual({});
    expect(p.members.every((m) => m.told)).toBe(true);
    expect((await invoke('sendUpdate', { pileId: big.id, n: 2, bodies })).ok).toBe(false); // nobody left to tell
    expect((await invoke('sendUpdate', { pileId: big.id, n: 5, bodies })).ok).toBe(false); // not the next number
    expect((await invoke('undo', { decisionId: 'nope' })).ok).toBe(false);
  });

  it('a send finishes after a lost response without posting twice', async () => {
    let v = await invoke<QueueView>('getQueueView', {});
    const pile = v.piles.find((p) => p.state === 'forming' && p.members.length >= 5)!;
    await invoke('fold', { pileId: pile.id });
    v = await invoke<QueueView>('getQueueView', {});
    const p = v.piles.find((x) => x.id === pile.id)!;
    const bodies = Object.fromEntries(p.drafts!.map((d) => [d.lang, d.body]));
    // One comment is created but its response is lost (502 after the effect); the next fails outright.
    site.failures.push({ method: 'POST', re: /\/comment$/, status: 502, afterEffect: true }, { method: 'POST', re: /\/comment$/, status: 503 });
    const posts = () => site.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/comment')).length;
    const postsBefore = posts();
    const r1 = await invoke('sendUpdate', { pileId: p.id, n: 1, bodies });
    expect(r1.ok).toBe(true);
    await drain();
    expect(await invoke('getSendStatus', { sendId: r1.sendId })).toMatchObject({ state: 'done', posted: p.members.length, failed: 0 });
    // One POST per request plus the one that failed outright: the lost one was found by its delivery reference
    // and adopted, not posted again.
    expect(posts() - postsBefore).toBe(p.members.length + 1);
    for (const m of p.members) expect(comments(m.id)).toHaveLength(1);
    const rows = fakeSql.rows('updates').filter((u) => u.cluster_id === p.id);
    expect(rows.every((u) => u.state === 'posted' && u.comment_id)).toBe(true);
  });

  it('a requester reply is recorded; the app’s own comments never re-trigger it', async () => {
    const before = site.outbox.length;
    expect(before).toBeGreaterThan(0); // the app's comments are in the outbox...
    expect(await deliverEvents()).toBe(0); // ...and dropped by ignoreSelf
    const m = big.members[0]!;
    const reporter = site.issues.get(m.id)!.reporter;
    await app.onIssueEvent({
      eventType: 'avi:jira:commented:issue',
      issue: { key: m.id, fields: { project: { key: 'DEMO', projectTypeKey: 'service_desk' }, reporter: { accountId: reporter } } },
      comment: { jsdPublic: true, author: { accountId: reporter, accountType: 'customer' }, created: '2026-12-10T17:00:00.000+0000' },
    });
    await app.onIssueEvent({
      eventType: 'avi:jira:commented:issue',
      issue: { key: m.id, fields: { project: { key: 'DEMO', projectTypeKey: 'service_desk' }, reporter: { accountId: reporter } } },
      comment: { jsdPublic: false, author: { accountId: 'agent-1', accountType: 'atlassian' }, created: '2026-12-10T17:01:00.000+0000' },
    });
    await drain();
    expect(fakeSql.rows('tickets').find((t) => t.issue_key === m.id)!.last_reply_ms).toBe(Date.parse('2026-12-10T17:00:00Z'));
  });

  it('pullOut makes a one-off that reconcile cannot silently put back; undo puts it back', async () => {
    let v = await invoke<QueueView>('getQueueView', {});
    const pile = v.piles.find((p) => p.state === 'forming' && p.members.length >= 3)!;
    const victim = pile.members[0]!.id;
    const r = await invoke('pullOut', { pileId: pile.id, requestId: victim });
    expect(r.ok).toBe(true);
    v = await invoke<QueueView>('getQueueView', {});
    expect(v.piles.find((p) => p.id === pile.id)!.members.map((m) => m.id)).not.toContain(victim);
    expect(v.oneOffs.map((o) => o.id)).toContain(victim);
    const d = JSON.parse(String(fakeSql.rows('decisions').find((x) => x.id === `engine:${victim}`)!.payload));
    expect(d.reconciled.at(-1)).toMatchObject({ pass: 0, op: 'split' });
    expect(await invoke('undo', { decisionId: r.decisionId })).toEqual({ ok: true });
    v = await invoke<QueueView>('getQueueView', {});
    expect(v.piles.find((p) => p.id === pile.id)!.members.map((m) => m.id)).toContain(victim);
  });

  it('markVerified moves a request to verified and the pile to verifying', async () => {
    const id = big.members[0]!.id;
    expect((await invoke('markVerified', { pileId: big.id, requestId: id, verified: true })).ok).toBe(true);
    const v = await invoke<QueueView>('getQueueView', {});
    const p = v.piles.find((x) => x.id === big.id)!;
    expect(p.state).toBe('verifying');
    expect(p.verified).toBe(1);
    expect(p.waiting).toBe(24);
    expect(p.members.find((m) => m.id === id)!.state).toBe('verified');
    const forming = v.piles.find((x) => x.state === 'forming')!;
    expect((await invoke('markVerified', { pileId: forming.id, requestId: forming.members[0]!.id, verified: true })).ok).toBe(false);
  });

  it('Rovo actions read only; propose-fold records a pending proposal and nothing else', async () => {
    const sqlBefore = fakeSql.log.length;
    const jiraBefore = site.writes().length;
    const list = (await app.listPiles({ projectKey: 'DEMO' })) as { piles: { pileId: string; requests: number }[] };
    expect(list.piles[0]!.requests).toBe(25);
    const explained = (await app.explainRequest({ requestKey: big.members[3]!.id })) as { inPile: boolean; pileId: string; whyThisRequest: string };
    expect(explained).toMatchObject({ inPile: true, pileId: big.id });
    const drafts = (await app.draftUpdate({ pileId: big.id, context: { jira: { projectKey: 'DEMO' } } })) as { posted: boolean; drafts: { lang: string }[] };
    expect(drafts.posted).toBe(false);
    expect(drafts.drafts.length).toBeGreaterThan(0);
    expect(await app.explainRequest({ requestKey: 'not a key' })).toMatch(/request key/);
    expect(fakeSql.log.slice(sqlBefore).filter((l) => l.write)).toEqual([]);

    const oneOff = view.oneOffs[0]!.id;
    const membershipsBefore = fakeSql.rows('memberships');
    const res = (await app.proposeFold({ requestKey: oneOff, pileId: big.id }, { principal: { accountId: 'rovo-user' } })) as { proposalId: string; applied: boolean };
    expect(res.applied).toBe(false);
    const writes = fakeSql.log.slice(sqlBefore).filter((l) => l.write);
    expect(writes).toHaveLength(1);
    expect(writes[0]!.query).toMatch(/^INSERT INTO proposals/);
    expect(fakeSql.rows('memberships')).toEqual(membershipsBefore);
    expect(site.writes().length).toBe(jiraBefore);
    const pending = await invoke<{ id: string; source: string }[]>('listProposals', {});
    expect(pending.map((p) => p.id)).toContain(res.proposalId);
    expect((await invoke('declineProposal', { proposalId: res.proposalId })).ok).toBe(true);

    // A Rovo user who cannot browse the project in Jira gets nothing from it.
    site.browseDenied.add(site.currentUser);
    expect(await app.listPiles({ projectKey: 'DEMO' })).toMatch(/don't have access to DEMO/);
    expect(await app.explainRequest({ requestKey: big.members[0]!.id })).toMatch(/don't have access/);
    expect(await app.proposeFold({ requestKey: oneOff, pileId: big.id }, {})).toMatch(/don't have access/);
    site.browseDenied.clear();
  });

  it('the portal sees only its own request status, and agent resolvers refuse portal and customer calls', async () => {
    const m = big.members[1]!.id;
    const status = await invokePortal('getRequestStatus', {}, { moduleKey: 'pileup-portal-status', accountType: 'customer', extension: { request: { key: m } } });
    expect(status).toEqual({ grouped: true, updates: 1, lastUpdateAt: expect.any(String), others: expect.any(Number) });
    await expect(invokePortal('sendUpdate', {}, { moduleKey: 'pileup-portal-status', extension: { request: { key: m } } })).rejects.toThrow(/no definition/);
    const fromPortal = await invoke('fold', { pileId: big.id }, { ...agentContext(), moduleKey: 'pileup-portal-status' });
    expect(fromPortal).toEqual({ ok: false, error: 'not available in pileup-portal-status' });
    const customer = await invoke('sendUpdate', { pileId: big.id, n: 2, bodies: {} }, { ...agentContext(), accountType: 'customer' });
    expect(customer).toEqual({ ok: false, error: 'agents only' });
    await expect(invoke('getQueueView', {}, { ...agentContext(), accountType: 'customer' })).rejects.toThrow(/agents only/);
  });
});
