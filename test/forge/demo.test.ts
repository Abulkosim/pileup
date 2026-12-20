// The in-app demo load (Dec 20): a judge on an empty site loads the dev set's tickets from the queue page, as real
// requests they raise themselves. Ingest reads each one's demo time, site, channel and requester from the app's own
// table, so the piles are the eval's piles and their blast radius counts the demo requesters and clients.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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
import type { DemoStatusView, PileView, QueueView } from '../../src/forge/contract.js';
import * as app from '../../src/forge/index.js';
import { DEMO_TICKETS } from '../../src/forge/demo/tickets.js';
import { RECOVER_AFTER_MS } from '../../src/forge/demo/load.js';
import { ingestRequest, RetryLater } from '../../src/forge/ingest.js';
import { pushJob } from '../../src/forge/jobs.js';
import { CATCH_UP_MS, passDue } from '../../src/forge/passes.js';
import { runMigrations } from '../../src/forge/schema.js';
import { seed } from '../../src/forge/seed/seed.js';
import { at, deliverEvents, drain, invoke, resetAll } from './harness.js';
import { site, userHttp } from './fakes/jira.js';
import { fakeLlm } from './fakes/llm.js';
import { fakeSql } from './fakes/sql.js';
import { pushed } from './fakes/events.js';

const ROOT = process.cwd();
// The eval replay below needs the set's own gaps (its cached model answers quote request times).
process.env.PILEUP_DEMO_COMPRESS = '0';
const raw = JSON.parse(readFileSync(join(ROOT, 'data/dev/raw.json'), 'utf8')) as { tickets: Ticket[]; labels: unknown; groups: unknown };
const expected = JSON.parse(readFileSync(join(ROOT, 'eval/results/dev-tiered-sonnet.json'), 'utf8')) as { clusters: string[][]; reconcile: { passes: unknown[] } };
const FIVE_MIN = 5 * 60_000;
const sorted = [...raw.tickets].sort((a, b) => Date.parse(a.created) - Date.parse(b.created));
const lastMs = Date.parse(sorted[sorted.length - 1]!.created);
const byId = new Map(raw.tickets.map((t) => [t.id, t]));

type Demo = { ok: true; demo: DemoStatusView } | { ok: false; error: string };
const status = () => invoke<Demo>('getDemoStatus', {});
const batch = (user = 'agent-1') => invoke<Demo>('loadDemoBatch', {}, undefined, user);
const demoRows = () => fakeSql.rows('demo_requests') as { seed_id: string; issue_key: string | null; created: string; attempt_ms: number }[];
const requestCreates = () => site.calls.filter((c) => c.method === 'POST' && c.path === '/rest/servicedeskapi/request');

async function freshSite() {
  resetAll();
  at(lastMs); // the load's anchor: the set lands on its own times (shift 0), so the eval's cached answers apply
  await runMigrations();
}

async function acceptHeld() {
  for (const p of await invoke<{ id: string }[]>('listProposals', {})) await invoke('acceptProposal', { proposalId: p.id });
}

describe('the bundled demo set', () => {
  it('is the dev set tickets, field for field, and nothing of its answer key', () => {
    expect(DEMO_TICKETS).toEqual(raw.tickets.map((t) => ({ id: t.id, created: t.created, requester: t.requester, site: t.site, channel: t.channel, summary: t.summary, description: t.description })));
    const text = readFileSync(join(ROOT, 'src/forge/demo/tickets.ts'), 'utf8');
    expect(text).not.toMatch(/"labels"|"groups"|"group"|"cause"/);
  });
});

describe('demo load, end to end on an empty site', () => {
  const keyOf = new Map<string, string>(); // dev id -> Jira key
  beforeAll(async () => {
    await freshSite();
    // A desk whose first type is a billing one, and a support type that needs more than the text.
    site.requestTypes = [
      { id: '20', name: 'Licensing and billing questions', fields: [{ fieldId: 'summary', required: true }] },
      { id: '21', name: 'Get help', fields: [{ fieldId: 'summary', required: true }, { fieldId: 'customfield_1', required: true }] },
      { id: '22', name: 'Report a problem', fields: [{ fieldId: 'summary', required: true }, { fieldId: 'description', required: false }] },
    ];
  });

  it('is offered on an empty project', async () => {
    expect(await status()).toEqual({ ok: true, demo: { state: 'none', loaded: 0, total: 150, blocked: false } });
  });

  it('creates the set in batches of 10, as the calling agent, once each, in a support request type', async () => {
    const first = await batch();
    expect(first).toEqual({ ok: true, demo: { state: 'loading', loaded: 10, total: 150, blocked: false } });
    let calls = 1;
    for (let r = first; r.ok && r.demo.state !== 'done'; calls++) r = await batch();
    expect(calls).toBe(15);
    expect(await status()).toEqual({ ok: true, demo: { state: 'done', loaded: 150, total: 150, blocked: false } });
    // Done: another call creates nothing.
    await batch();
    expect(requestCreates()).toHaveLength(150);
    // Jira sends no created event for a request the app raised (ignoreSelf), so the load queues each ingest itself,
    // a few seconds apart within a batch.
    const ingests = pushed.filter((e) => e.body.kind === 'ingest');
    expect(ingests.map((e) => e.body.issueKey).sort()).toEqual([...site.issues.keys()].sort());
    expect(ingests.slice(0, 10).map((e) => e.delayInSeconds)).toEqual([5, 11, 17, 23, 29, 35, 41, 47, 53, 59]);
    // This test replays the set on its own timeline below (as events), so the queued ingests are set aside here.
    pushed.length = 0;
    expect(site.requestPosts.every((p) => p.as === 'user' && p.body.raiseOnBehalfOf === undefined && p.body.requestTypeId === '22')).toBe(true);
    // No customer, organization or property is written: only requests.
    expect(site.writes().filter((w) => !(w.method === 'POST' && w.path === '/rest/servicedeskapi/request'))).toEqual([]);
    expect(site.customers.size).toBe(0);
    const issues = [...site.issues.values()];
    expect(issues).toHaveLength(150);
    expect(issues.every((i) => i.reporter === 'agent-1')).toBe(true);
    expect(new Set(issues.map((i) => i.summary))).toEqual(new Set(raw.tickets.map((t) => t.summary)));
    // Anchored at the first call: the last ticket lands on it, every gap kept.
    const rows = demoRows();
    expect(rows).toHaveLength(150);
    for (const r of rows) {
      expect(r.created).toBe(byId.get(r.seed_id)!.created);
      keyOf.set(r.seed_id, r.issue_key!);
    }
    fakeLlm.toDevId = new Map([...keyOf].map(([id, key]) => [key, id]));
  });

  it('ingest reads the demo time, site, channel and requester; the pile counts demo requesters and clients', async () => {
    const createdOf = new Map([...keyOf].map(([id, key]) => [key, Date.parse(byId.get(id)!.created)]));
    for (let t = Math.ceil(Date.parse(sorted[0]!.created) / FIVE_MIN) * FIVE_MIN; t <= lastMs + FIVE_MIN; t += FIVE_MIN) {
      at(t);
      await deliverEvents((e) => createdOf.get(e.issue.key)! <= t);
      await drain();
      await app.sweep();
      await drain();
      await acceptHeld();
    }
    at(lastMs + 60_000);
    await pushJob({ kind: 'reconcile', projectKey: 'DEMO', now: lastMs + 60_000 });
    await drain();
    await acceptHeld();
    expect(fakeLlm.misses).toEqual([]);

    const tickets = fakeSql.rows('tickets');
    expect(tickets).toHaveLength(150);
    for (const row of tickets) {
      const t = byId.get(fakeLlm.toDevId.get(String(row.issue_key))!)!;
      expect(row).toMatchObject({ created: t.created, site: t.site, channel: t.channel, requester_name: t.requester.name, requester_email: t.requester.email.toLowerCase(), requester_org: t.requester.org, requester_account: 'agent-1', requester_key: t.requester.email.toLowerCase(), seed_id: t.id });
    }

    const view = await invoke<QueueView>('getQueueView', {});
    const devIds = (p: PileView) => p.members.map((m) => fakeLlm.toDevId.get(m.id)!).sort().join(' ');
    expect(view.piles.map(devIds).sort()).toEqual(expected.clusters.map((c) => [...c].sort().join(' ')).sort());
    for (const p of view.piles) {
      const ts = p.members.map((m) => byId.get(fakeLlm.toDevId.get(m.id)!)!);
      expect(p.blast.requesters).toBe(new Set(ts.map((t) => t.requester.email.toLowerCase())).size);
      expect(new Set(p.blast.clients)).toEqual(new Set(ts.map((t) => t.requester.org)));
      expect(p.blast.clients).toHaveLength(new Set(ts.map((t) => t.requester.org)).size);
      for (const m of p.members) expect(m.requester.name).toBe(byId.get(fakeLlm.toDevId.get(m.id)!)!.requester.name);
    }
    expect(Math.max(...view.piles.map((p) => p.blast.requesters))).toBeGreaterThan(1);
    expect(view.budgetReached).toBeUndefined();
  }, 120_000);

  it('a demo request edited in Jira keeps its demo requester', async () => {
    const key = keyOf.get('T-001')!;
    site.editIssue(key, { summary: `${site.issues.get(key)!.summary} (edited)` });
    fakeLlm.scripted = (req) => (req.tool.name === 'record_signature' ? { lang: 'fr', gist_en: 'x', symptom: 'label_failure', carrier: 'GLS', carrier_country: 'DE', system: null, error_signature: null, error_text: null, order_refs: [], sites: [], scope: 'single_order', is_followup: false, individual_cause_likely: false } : undefined);
    await deliverEvents();
    await drain();
    const t = byId.get('T-001')!;
    expect(fakeSql.rows('tickets').find((r) => r.issue_key === key)).toMatchObject({ requester_name: t.requester.name, requester_email: t.requester.email.toLowerCase(), requester_org: t.requester.org, requester_account: 'agent-1' });
  });
});

describe('demo load, guards and recovery', () => {
  beforeEach(freshSite);

  it('is blocked on a project that already holds issues, and then creates nothing', async () => {
    site.issues.set('DEMO-1', { key: 'DEMO-1', id: '1', projectKey: 'DEMO', summary: 'real', description: '', reporter: 'cust-9', createdMs: Date.now(), isRequest: true, issueTypeId: '10', properties: new Map(), comments: [] });
    expect(await status()).toEqual({ ok: true, demo: { state: 'none', loaded: 0, total: 150, blocked: true } });
    expect(await batch()).toEqual({ ok: true, demo: { state: 'none', loaded: 0, total: 150, blocked: true } });
    expect(requestCreates()).toEqual([]);
    expect(fakeSql.rows('demo_loads')).toEqual([]);
  });

  it('is for agents of the project only', async () => {
    site.notAgents.add('cust-1');
    expect(await batch('cust-1')).toMatchObject({ ok: false });
    expect(requestCreates()).toEqual([]);
  });

  it('serializes concurrent calls: no seed ticket is created twice', async () => {
    const [a, b] = await Promise.all([batch(), batch()]);
    expect(a.ok && b.ok).toBe(true);
    const summaries = [...site.issues.values()].map((i) => i.summary);
    expect(new Set(summaries).size).toBe(summaries.length);
    expect(summaries).toHaveLength(10);
  });

  it('a lost create response: ingest waits, the next call finds the request instead of creating it again', async () => {
    site.failures.push({ method: 'POST', re: /^\/rest\/servicedeskapi\/request$/, status: 502, afterEffect: true });
    expect(await batch()).toEqual({ ok: true, demo: { state: 'loading', loaded: 0, total: 150, blocked: false } });
    expect(site.issues.size).toBe(1);
    const [key] = [...site.issues.keys()];
    expect(demoRows()).toEqual([expect.objectContaining({ seed_id: 'T-001', issue_key: null })]);
    // The request exists, its demo row has no key yet: ingest must not read it as the agent's own request.
    await expect(ingestRequest(key!)).rejects.toBeInstanceOf(RetryLater);
    expect(await batch()).toMatchObject({ ok: true, demo: { state: 'loading', loaded: 11 } });
    expect([...site.issues.values()].filter((i) => i.summary === byId.get('T-001')!.summary)).toHaveLength(1);
    expect(demoRows().find((r) => r.seed_id === 'T-001')!.issue_key).toBe(key);
    fakeLlm.toDevId = new Map([[key!, 'T-001']]);
    expect(await ingestRequest(key!)).toBe('ingested');
    expect(fakeSql.rows('tickets')[0]).toMatchObject({ requester_email: byId.get('T-001')!.requester.email.toLowerCase(), created: byId.get('T-001')!.created });
  });

  it('a create that failed before Jira acted is posted again only after the recovery wait', async () => {
    site.failures.push({ method: 'POST', re: /^\/rest\/servicedeskapi\/request$/, status: 503 });
    await batch();
    expect(site.issues.size).toBe(0);
    await batch(); // inside the wait: T-001 is not posted again, the others go on
    expect([...site.issues.values()].some((i) => i.summary === byId.get('T-001')!.summary)).toBe(false);
    fakeSql.db.prepare("UPDATE demo_requests SET attempt_ms = ? WHERE seed_id = 'T-001'").run(Date.now() - RECOVER_AFTER_MS - 1);
    await batch();
    expect([...site.issues.values()].filter((i) => i.summary === byId.get('T-001')!.summary)).toHaveLength(1);
  });

  it('a create Jira refuses leaves no intent and says why', async () => {
    site.failures.push({ method: 'POST', re: /^\/rest\/servicedeskapi\/request$/, status: 403 });
    const r = await batch();
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/refused.*403/) });
    expect(demoRows()).toEqual([]);
    expect(await batch()).toMatchObject({ ok: true, demo: { loaded: 10 } });
  });

  it('the CLI seeder prefers a support request type over billing too', async () => {
    site.requestTypes = [
      { id: '20', name: 'Licensing and billing questions', fields: [{ fieldId: 'summary', required: true }] },
      { id: '23', name: 'Technical support', fields: [{ fieldId: 'summary', required: true }] },
    ];
    const r = await seed({ http: userHttp, projectKey: 'DEMO', tickets: raw.tickets.slice(0, 1), dryRun: true, anchor: 'original' });
    expect(r.requestTypeId).toBe('23');
  });

  it('a project with no usable request type says so', async () => {
    site.requestTypes = [{ id: '30', name: 'Ask', fields: [{ fieldId: 'summary', required: true }, { fieldId: 'customfield_2', required: true }] }];
    expect(await batch()).toMatchObject({ ok: false, error: expect.stringMatching(/only a summary and a description/) });
  });

  it('a request that is not a demo request is ingested as usual while nothing is pending', async () => {
    await batch();
    const key = 'DEMO-500';
    site.customers.set('c@example.com', { accountId: 'cust-1', emailAddress: 'c@example.com', displayName: 'Cust' });
    site.issues.set(key, { key, id: '500', projectKey: 'DEMO', summary: byId.get('T-001')!.summary, description: byId.get('T-001')!.description, reporter: 'cust-1', createdMs: Date.now(), isRequest: true, issueTypeId: '10', properties: new Map(), comments: [] });
    fakeLlm.scripted = (req) => (req.tool.name === 'record_signature' ? { lang: 'fr', gist_en: 'x', symptom: 'label_failure', carrier: 'GLS', carrier_country: 'DE', system: null, error_signature: null, error_text: null, order_refs: [], sites: [], scope: 'single_order', is_followup: false, individual_cause_likely: false } : undefined);
    expect(await ingestRequest(key)).toBe('ingested');
    expect(fakeSql.rows('tickets').find((r) => r.issue_key === key)).toMatchObject({ requester_email: 'c@example.com', requester_account: 'cust-1', requester_key: null });
  });
});

describe('demo timeline compression', () => {
  it('fits the set in 6.5 days before the anchor, keeping order, and leaves the last request on the anchor', async () => {
    const { demoTime, DEMO_SPAN_MAX_MS } = await import('../../src/forge/demo/load.js');
    const scale = DEMO_SPAN_MAX_MS / (lastMs - Date.parse(sorted[0]!.created));
    expect(scale).toBeLessThan(1);
    const anchor = lastMs + 5 * 86_400_000;
    const delta = anchor - lastMs;
    const out = sorted.map((t) => Date.parse(demoTime(t.created, delta, scale)));
    expect(out[out.length - 1]).toBe(anchor);
    expect(anchor - out[0]!).toBeLessThanOrEqual(DEMO_SPAN_MAX_MS + 60_000);
    for (let i = 1; i < out.length; i++) expect(out[i]!).toBeGreaterThanOrEqual(out[i - 1]!);
    // The offset of each time is kept.
    expect(demoTime(sorted[0]!.created, delta, scale).slice(-6)).toBe(sorted[0]!.created.slice(-6));
  });
});

describe('demo requests without a created event', () => {
  it('are ingested from the jobs the load queued, and the sweep re-queues any that were lost', async () => {
    await freshSite();
    site.requestTypes = [{ id: '22', name: 'Report a problem', fields: [{ fieldId: 'summary', required: true }] }];
    await batch();
    const keys = [...site.issues.keys()];
    expect(keys).toHaveLength(10);
    // Lose two queued ingests; deliver the rest. No Jira event is delivered at all.
    const lost = pushed.filter((e) => e.body.kind === 'ingest').slice(0, 2).map((e) => e.body.issueKey as string);
    for (let i = pushed.length - 1; i >= 0; i--) if (lost.includes(pushed[i]!.body.issueKey as string)) pushed.splice(i, 1);
    await drain();
    const stored = () => new Set(fakeSql.rows('tickets').map((r) => String(r.issue_key)));
    expect(keys.filter((k) => !stored().has(k)).sort()).toEqual([...lost].sort());
    // Too young: the sweep leaves them (their job may still be waiting).
    await app.sweep();
    expect(pushed.filter((e) => e.body.kind === 'ingest')).toHaveLength(0);
    // Ten minutes on, it queues exactly the lost ones.
    const real = Date.now;
    Date.now = () => real() + 11 * 60_000;
    try {
      await app.sweep();
    } finally {
      Date.now = real;
    }
    expect(pushed.filter((e) => e.body.kind === 'ingest').map((e) => e.body.issueKey).sort()).toEqual([...lost].sort());
    await drain();
    expect(keys.every((k) => stored().has(k))).toBe(true);
  });

  it('a finished, quiet demo load gets a catch-up pass for fewer than 25 new requests; a real desk does not', () => {
    const t0 = Date.UTC(2026, 11, 20, 10);
    const meta = { project_key: 'DEMO', seq: 0, pass_count: 4, first_ticket_ms: t0 - 3_600_000, last_pass_ms: t0, tickets_since_pass: 0, pass_requested_ms: t0, lock_owner: null, lock_until: null, journal_seq: 0, ingest_seq: 150, pass_watermark: 139, last_pass_failed_ms: null } as never;
    expect(passDue(meta, t0 + CATCH_UP_MS - 1, true)).toBe(false);
    expect(passDue(meta, t0 + CATCH_UP_MS, true)).toBe(true);
    expect(passDue(meta, t0 + CATCH_UP_MS, false)).toBe(false);
    expect(passDue({ ...(meta as object), pass_watermark: 150 } as never, t0 + CATCH_UP_MS, true)).toBe(false);
  });
});
