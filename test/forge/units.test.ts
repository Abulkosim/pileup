// Small pieces: the trigger's filter, the pass schedule, the wording limits, the SQL dialect guard, the LLM adapter,
// and the wiring check that the page's view type and the resolver's return type are one type.
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

vi.mock('@forge/sql', async () => (await import('./fakes/sql.js')).forgeSqlModule);
vi.mock('@forge/llm', async () => (await import('./fakes/llm.js')).forgeLlmModule);
vi.mock('@forge/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@forge/api')>();
  const { requestJira, requestJiraAsUser } = await import('./fakes/jira.js');
  const api = { asApp: () => ({ requestJira }), asUser: () => ({ requestJira: requestJiraAsUser }) };
  return { ...actual, default: api, asApp: api.asApp, asUser: api.asUser, requestJira };
});
vi.mock('@forge/events', async (importOriginal) => ({ ...(await importOriginal<typeof import('@forge/events')>()), Queue: (await import('./fakes/events.js')).FakeQueue }));

import type { QueueView as FrontendQueueView } from '../../frontend/src/data/types.js';
import { CARRIERS, SIGNATURE_TOOL, SYMPTOMS, type Signature } from '../../src/core/index.js';
import { forgeLlm as coreForgeLlm } from '../../src/core/llm/forge.js';
import type { PileupDefs, QueueView } from '../../src/forge/contract.js';
import { HEADLINE_MAX } from '../../src/forge/contract.js';
import { onIssueEvent } from '../../src/forge/events.js';
import { ingestRequest, normalizeIso, plainText } from '../../src/forge/ingest.js';
import { worker } from '../../src/forge/jobs.js';
import { forgeLlm } from '../../src/forge/llm.js';
import { passDue } from '../../src/forge/passes.js';
import type { MetaRow } from '../../src/forge/repo.js';
import { getQueueView, handlers } from '../../src/forge/resolvers.js';
import { MIGRATIONS } from '../../src/forge/schema.js';
import { shiftIso } from '../../src/forge/seed/seed.js';
import { draftBody, headline, pileFacts, wordCount } from '../../src/forge/words.js';
import { pushed } from './fakes/events.js';
import { site } from './fakes/jira.js';
import { fakeLlm } from './fakes/llm.js';
import { fakeSql, toSqlite } from './fakes/sql.js';
import { resetAll } from './harness.js';

describe('wiring: one view type for the page and the resolver', () => {
  it('compiles only if they are the same type', () => {
    expectTypeOf<QueueView>().toEqualTypeOf<FrontendQueueView>();
    expectTypeOf<Awaited<ReturnType<typeof getQueueView>>>().toEqualTypeOf<FrontendQueueView>();
    expectTypeOf<ReturnType<PileupDefs['getQueueView']>>().toEqualTypeOf<FrontendQueueView>();
    expectTypeOf<Awaited<ReturnType<(typeof handlers)['getQueueView']>>>().toEqualTypeOf<FrontendQueueView>();
  });
});

describe('trigger', () => {
  beforeEach(() => resetAll());
  const ev = (eventType: string, projectTypeKey: string | undefined, comment?: object) => ({
    eventType,
    issue: { key: 'DEMO-1', fields: { project: { key: 'DEMO', ...(projectTypeKey ? { projectTypeKey } : {}) }, reporter: { accountId: 'cust-1' } } },
    ...(comment ? { comment } : {}),
  });

  it('enqueues a new service-desk issue with its body in `body`', async () => {
    await onIssueEvent(ev('avi:jira:created:issue', 'service_desk'));
    expect(pushed).toEqual([expect.objectContaining({ queue: 'pileup-llm', body: { kind: 'ingest', issueKey: 'DEMO-1', projectKey: 'DEMO' }, concurrency: { key: 'pileup-engine', limit: 1 } })]);
  });
  it('ignores other project types; enqueues when the type is absent (the consumer checks)', async () => {
    await onIssueEvent(ev('avi:jira:created:issue', 'software'));
    expect(pushed).toHaveLength(0);
    await onIssueEvent(ev('avi:jira:created:issue', undefined));
    expect(pushed).toHaveLength(1);
  });
  it('enqueues only public comments by the requester', async () => {
    await onIssueEvent(ev('avi:jira:commented:issue', 'service_desk', { jsdPublic: false, author: { accountId: 'cust-1', accountType: 'customer' } }));
    await onIssueEvent(ev('avi:jira:commented:issue', 'service_desk', { jsdPublic: true, author: { accountId: 'agent', accountType: 'atlassian' } }));
    expect(pushed).toHaveLength(0);
    await onIssueEvent(ev('avi:jira:commented:issue', 'service_desk', { jsdPublic: true, author: { accountId: 'cust-1', accountType: 'atlassian' }, created: '2026-12-10T10:00:00.000+0000' }));
    expect(pushed[0]!.body).toEqual({ kind: 'reply', issueKey: 'DEMO-1', atMs: Date.parse('2026-12-10T10:00:00Z') });
  });
  it('the consumer skips an issue that is not a JSM request, with no LLM call', async () => {
    site.addSoftwareIssue('SOFT-1');
    expect(await ingestRequest('SOFT-1')).toBe('not_jsm');
    expect(fakeLlm.calls).toHaveLength(0);
  });
});

describe('reconcile schedule', () => {
  const DAY = 86_400_000;
  const meta = (m: Partial<MetaRow>): MetaRow => ({ project_key: 'DEMO', seq: 0, pass_count: 0, first_ticket_ms: null, last_pass_ms: null, tickets_since_pass: 0, pass_requested_ms: null, lock_owner: null, lock_until: null, journal_seq: 0, ingest_seq: 0, pass_watermark: 0, last_pass_failed_ms: null, ...m });
  const t0 = Date.parse('2026-12-01T06:43:00Z');
  it('is due after 25 new tickets', () => {
    expect(passDue(meta({ first_ticket_ms: t0, ingest_seq: 24 }), t0 + 3600_000)).toBe(false);
    expect(passDue(meta({ first_ticket_ms: t0, ingest_seq: 25 }), t0 + 3600_000)).toBe(true);
  });
  it('is due at the first sweep after 00:00 UTC if tickets came in', () => {
    const midnight = Math.ceil(t0 / DAY) * DAY;
    expect(passDue(meta({ first_ticket_ms: t0, ingest_seq: 3 }), midnight - 1)).toBe(false);
    expect(passDue(meta({ first_ticket_ms: t0, ingest_seq: 3 }), midnight)).toBe(true);
    expect(passDue(meta({ first_ticket_ms: t0, last_pass_ms: midnight, ingest_seq: 3 }), midnight + 5 * 60_000)).toBe(false);
    expect(passDue(meta({ first_ticket_ms: t0, last_pass_ms: midnight, ingest_seq: 0 }), midnight + DAY)).toBe(false);
  });
  it('is not requested twice while a requested pass is queued', () => {
    const midnight = Math.ceil(t0 / DAY) * DAY;
    expect(passDue(meta({ first_ticket_ms: t0, ingest_seq: 30, pass_requested_ms: midnight }), midnight + 5 * 60_000)).toBe(false);
    expect(passDue(meta({ first_ticket_ms: t0, ingest_seq: 30, pass_requested_ms: midnight }), midnight + 31 * 60_000)).toBe(true);
  });
});

describe('words', () => {
  const sig = (s: Partial<Signature>): Signature => ({
    lang: 'fr', gist_en: 'x', symptom: 'label_failure', carrier: null, carrier_country: null, system: null, error_signature: null, error_text: null,
    order_refs: [], sites: [], scope: 'unknown', is_followup: false, individual_cause_likely: false, ...s,
  });
  it('every headline fits the lane and every draft stays under 60 words', () => {
    for (const symptom of SYMPTOMS)
      for (const carrier of [...CARRIERS, null])
        for (const country of ['DE', 'US', 'NL', 'CH', 'XX', null])
          for (const system of ['woocommerce', 'prestashop', null] as const) {
            const f = pileFacts([sig({ symptom, carrier, carrier_country: country, system })]);
            const h = headline(f);
            expect(h.length, h).toBeLessThanOrEqual(HEADLINE_MAX);
            expect(h).not.toMatch(/…/);
            for (const l of ['FR', 'EN', 'ES'] as const) expect(wordCount(draftBody(f, l)), `${l} ${symptom} ${carrier}`).toBeLessThan(60);
          }
  });
  it('names the cause in each language', () => {
    const f = pileFacts([sig({ carrier: 'GLS', carrier_country: 'DE' })]);
    expect(headline(f)).toBe('GLS Germany labels failing');
    expect(draftBody(f, 'FR')).toContain('avec GLS vers l’Allemagne');
    expect(draftBody(f, 'ES')).toContain('con GLS a Alemania');
    expect(draftBody(f, 'EN')).toContain('with GLS to Germany');
  });
  it('ends a sentence once after an abbreviation ("a EE. UU.. Afecta", seen live)', () => {
    const f = pileFacts([sig({ carrier: 'Colissimo', carrier_country: 'US' })]);
    expect(draftBody(f, 'ES')).toContain('con Colissimo a EE. UU. Afecta');
    for (const symptom of SYMPTOMS)
      for (const carrier of [...CARRIERS, null])
        for (const country of ['DE', 'US', 'NL', 'GB', 'XX', null])
          for (const l of ['FR', 'EN', 'ES'] as const) {
            const body = draftBody(pileFacts([sig({ symptom, carrier, carrier_country: country })]), l, { requesters: 1 });
            expect(body, body).not.toMatch(/\.\.|\. ?\./);
            expect(draftBody(pileFacts([sig({ symptom, carrier, carrier_country: country })]), l)).not.toMatch(/\.\./);
          }
  });
  it('never says a word twice in a headline ("Email emails not sent", seen live)', () => {
    expect(headline(pileFacts([sig({ symptom: 'notification_missing', system: 'email' })]))).toBe('Emails not sent');
    const stem = (w: string) => w.toLowerCase().replace(/(?<=\w{3})s$/, '');
    for (const symptom of SYMPTOMS)
      for (const carrier of [...CARRIERS, null])
        for (const country of ['DE', 'US', 'NL', null])
          for (const system of ['email', 'printer', 'wms', 'shopify', null] as const) {
            const h = headline(pileFacts([sig({ symptom, carrier, carrier_country: country, system })]));
            const words = h.split(/\s+/).map(stem);
            expect(new Set(words).size, h).toBe(words.length);
          }
  });
});

describe('request reading', () => {
  it('normalizes JSM times to the form the core uses', () => {
    expect(normalizeIso('2026-12-10T08:00:00+0100')).toBe('2026-12-10T08:00:00+01:00');
    expect(normalizeIso('2026-12-10T08:00:00.123+0000')).toBe('2026-12-10T08:00:00+00:00');
    expect(Date.parse(normalizeIso('2026-12-10T08:00:00-0530'))).toBe(Date.parse('2026-12-10T13:30:00Z'));
  });
  it('flattens an ADF description', () => {
    expect(plainText({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a ' }, { type: 'text', text: 'b' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'c' }] }] })).toBe('a b\nc');
  });
  it('the seeder shifts times and keeps the offset', () => {
    expect(shiftIso('2026-12-01T07:43:00+01:00', 86_400_000)).toBe('2026-12-02T07:43:00+01:00');
    expect(shiftIso('2026-12-01T23:30:00-05:00', 3600_000)).toBe('2026-12-02T00:30:00-05:00');
  });
});

describe('Forge SQL dialect guard (fake)', () => {
  beforeEach(() => resetAll());
  it('every migration is one valid MySQL statement and runs', async () => {
    for (const [, ddl] of MIGRATIONS) expect(() => fakeSql.validate(ddl)).not.toThrow();
    const { runMigrations } = await import('../../src/forge/schema.js');
    expect(await runMigrations()).toHaveLength(MIGRATIONS.length);
    expect(await runMigrations()).toEqual([]);
  });
  it('rejects what Forge SQL rejects', () => {
    expect(() => fakeSql.validate('SELECT 1; SELECT 2')).toThrow(/one statement/);
    expect(() => fakeSql.validate('CREATE TABLE t (id INT AUTO_INCREMENT PRIMARY KEY)')).toThrow(/AUTO_INCREMENT/);
    expect(() => fakeSql.validate('USE other')).toThrow(/USE/);
    expect(() => fakeSql.validate('SELECT * FROM t WHERE a = "x" ORDER BY')).toThrow(/MySQL/);
  });
  it('translates the MySQL upsert for SQLite', () => {
    expect(toSqlite('INSERT INTO t (a, b) VALUES (?, ?) ON DUPLICATE KEY UPDATE b = VALUES(b)')).toBe('INSERT INTO t (a, b) VALUES (?, ?) ON CONFLICT DO UPDATE SET b = excluded.b');
    expect(toSqlite('INSERT INTO t (a) VALUES (?) ON DUPLICATE KEY UPDATE a = a')).toBe('INSERT INTO t (a) VALUES (?) ON CONFLICT DO NOTHING');
  });
});

describe('Forge LLM adapter', () => {
  beforeEach(() => resetAll());
  const req = { system: 's', user: 'u', tool: SIGNATURE_TOOL, model: 'claude-haiku-5-5' };
  it('the app adapter sends no temperature, so Forge accepts it for Haiku 5.5', async () => {
    const { runMigrations } = await import('../../src/forge/schema.js');
    await runMigrations(); // the app adapter keeps the daily AI spend in SQL
    fakeLlm.scripted = () => ({ ok: 1 });
    await expect(forgeLlm.callTool(req)).resolves.toMatchObject({ args: { ok: 1 } });
  });
  it('the core adapter sends no temperature, so 5-5 models accept it', async () => {
    fakeLlm.scripted = () => ({ ok: 1 });
    await expect(coreForgeLlm.callTool(req)).resolves.toMatchObject({ args: { ok: 1 } });
  });
});

describe('consumer retry requests', () => {
  beforeEach(() => resetAll());
  it('carry retryData, as in Forge\'s example (the wrapper logged ERR_INVALID_ARG_TYPE after each retry without it)', async () => {
    const { runMigrations } = await import('../../src/forge/schema.js');
    await runMigrations();
    const r = (await worker({ body: { kind: 'reply', issueKey: 'DEMO-9', atMs: 1 }, queueName: 'pileup-llm', jobId: 'j', eventId: 'e' } as never)) as any;
    expect(r).toMatchObject({ _retry: true, retryOptions: { retryAfter: 120, retryReason: 'FUNCTION_RETRY_REQUEST', retryData: { kind: 'reply' } } });
  });
});

describe('migrations on a fresh install and on an upgrade (round 3)', () => {
  beforeEach(() => resetAll());
  it('every migration runs against an empty schema, and a second run is a no-op', async () => {
    const { runMigrations } = await import('../../src/forge/schema.js');
    expect(await runMigrations()).toHaveLength(MIGRATIONS.length);
    expect(await runMigrations()).toEqual([]);
  });
  it('every migration runs against a round-1 schema holding a verification, and carries it over', async () => {
    const r1 = MIGRATIONS.filter(([n]) => Number(n.slice(1, 4)) <= 15);
    for (const [, ddl] of r1) fakeSql.execute(ddl);
    fakeSql.db.prepare("INSERT INTO verifications (issue_key, project_key, cluster_id, verified, actor_id, at_ms) VALUES ('DEMO-1', 'DEMO', 'C1', 1, 'a', 1)").run();
    for (const [, ddl] of MIGRATIONS.slice(r1.length)) fakeSql.execute(ddl);
    expect(fakeSql.rows('verifs')).toEqual([expect.objectContaining({ issue_key: 'DEMO-1', cluster_id: 'C1', verified: 1 })]);
    // A change that ran but was not recorded (a crash before the runner wrote its name) runs again safely.
    for (const [, ddl] of MIGRATIONS.slice(r1.length)) expect(() => fakeSql.execute(ddl)).not.toThrow();
    expect(fakeSql.rows('verifs')).toHaveLength(1);
  });
  it('the fake rejects an ambiguous column the way TiDB does', () => {
    fakeSql.db.exec('CREATE TABLE a (k INT PRIMARY KEY, v INT)');
    fakeSql.db.exec('CREATE TABLE b (k INT PRIMARY KEY, v INT)');
    expect(() => fakeSql.execute('INSERT INTO a (k, v) SELECT k, v FROM b WHERE 1 = 1 ON DUPLICATE KEY UPDATE v = v')).toThrow(/ambiguous/);
    expect(() => fakeSql.execute('INSERT INTO a (k, v) SELECT k, v FROM b WHERE 1 = 1 ON DUPLICATE KEY UPDATE v = VALUES(v)')).not.toThrow();
  });
  it('a UI call never runs DDL: before the schema is ready it says so at once', async () => {
    const { schemaReady, SchemaPending } = await import('../../src/forge/schema.js');
    await expect(schemaReady()).rejects.toBeInstanceOf(SchemaPending);
    expect(fakeSql.log.filter((l) => /^(CREATE|ALTER)/i.test(l.query))).toEqual([]);
  });
});
