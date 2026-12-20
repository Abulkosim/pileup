// The site's daily AI budget and Forge LLM's limits (Dec 20): every call's cost is counted per UTC day; once the day
// is spent, model work waits (pushed again, not retried) until the next day, and the queue says so. Forge's 429s
// wait at least a minute, the hourly usage quota until the next hour. 
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/sql', async () => (await import('./fakes/sql.js')).forgeSqlModule);
vi.mock('@forge/llm', async () => (await import('./fakes/llm.js')).forgeLlmModule);
vi.mock('@forge/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@forge/api')>();
  const { requestJira, requestJiraAsUser } = await import('./fakes/jira.js');
  const api = { asApp: () => ({ requestJira }), asUser: () => ({ requestJira: requestJiraAsUser }) };
  return { ...actual, default: api, asApp: api.asApp, asUser: api.asUser, requestJira };
});
vi.mock('@forge/events', async (importOriginal) => ({ ...(await importOriginal<typeof import('@forge/events')>()), Queue: (await import('./fakes/events.js')).FakeQueue }));

import { SIGNATURE_TOOL, TransientLlmError } from '../../src/core/index.js';
import { BudgetReached, costNanoUsd, dailyBudgetUsd, llmWait, utcDay } from '../../src/forge/budget.js';
import type { QueueView } from '../../src/forge/contract.js';
import * as app from '../../src/forge/index.js';
import { forgeLlm } from '../../src/forge/llm.js';
import * as repo from '../../src/forge/repo.js';
import { runMigrations } from '../../src/forge/schema.js';
import { pushed } from './fakes/events.js';
import { site } from './fakes/jira.js';
import { FakeForgeLlmError, fakeLlm } from './fakes/llm.js';
import { fakeSql } from './fakes/sql.js';
import { at, invoke, resetAll } from './harness.js';

const T = Date.parse('2026-12-20T23:50:00Z'); // ten minutes before the next UTC day
const SIG = { lang: 'en', gist_en: 'labels fail', symptom: 'label_failure', carrier: 'GLS', carrier_country: 'DE', system: null, error_signature: null, error_text: null, order_refs: [], sites: [], scope: 'single_order', is_followup: false, individual_cause_likely: false };
const req = { system: 's', user: 'u', tool: SIGNATURE_TOOL, model: 'claude-haiku-5-5' };

function addRequest(key = 'DEMO-1') {
  site.customers.set('c@example.com', { accountId: 'cust-1', emailAddress: 'c@example.com', displayName: 'Cust' });
  site.issues.set(key, { key, id: key.replace(/\D/g, ''), projectKey: 'DEMO', summary: 'GLS labels fail', description: 'No label for Germany.', reporter: 'cust-1', createdMs: Date.now() - 3_600_000, isRequest: true, issueTypeId: '10', properties: new Map(), comments: [] });
}
const work = (body: object, retryCount = 0) =>
  app.worker({ body, queueName: 'pileup-llm', jobId: 'j', eventId: 'e', ...(retryCount ? { retryContext: { retryCount, retryReason: 'FUNCTION_RETRY_REQUEST', retryData: {} } } : {}) } as never) as Promise<any>;

describe('daily AI budget', () => {
  beforeEach(async () => {
    resetAll();
    at(T);
    await runMigrations();
  });
  afterEach(() => {
    delete process.env.PILEUP_DAILY_BUDGET_USD;
  });

  it('prices calls at Forge prices, and an unknown model at the dearest tier', () => {
    expect(costNanoUsd('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBe(3e9);
    expect(costNanoUsd('claude-sonnet-5-5', { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBe(12e9);
    expect(costNanoUsd('claude-opus-9', { input_tokens: 1_000_000, output_tokens: 0 })).toBe(5e9);
  });

  it('reads PILEUP_DAILY_BUDGET_USD, default 3', () => {
    expect(dailyBudgetUsd()).toBe(3);
    process.env.PILEUP_DAILY_BUDGET_USD = '0.5';
    expect(dailyBudgetUsd()).toBe(0.5);
    process.env.PILEUP_DAILY_BUDGET_USD = 'lots';
    expect(dailyBudgetUsd()).toBe(3);
  });

  it('adds each call to its UTC day, and refuses without calling once the day is spent', async () => {
    fakeLlm.scripted = () => ({ ok: 1 });
    // The fake answers scripted calls with zero usage: count a known one through the core adapter's usage instead.
    await forgeLlm.callTool(req);
    expect(fakeSql.rows('ai_spend')).toEqual([expect.objectContaining({ day: '2026-12-20', calls: 1 })]);
    await repo.addSpend(utcDay(T), 3e9, 0, 0);
    await expect(forgeLlm.callTool(req)).rejects.toBeInstanceOf(BudgetReached);
    expect(fakeLlm.calls).toHaveLength(1);
    at(T + 10 * 60_000); // the next UTC day
    await expect(forgeLlm.callTool(req)).resolves.toMatchObject({ args: { ok: 1 } });
  });

  it('the queue view says when the budget is reached', async () => {
    expect((await invoke<QueueView>('getQueueView', {})).budgetReached).toBeUndefined();
    await repo.addSpend(utcDay(T), 3e9, 0, 0);
    expect((await invoke<QueueView>('getQueueView', {})).budgetReached).toBe(true);
  });

  it('an ingest waits for the next day as a new event, without using its retries, and nothing is lost', async () => {
    addRequest();
    await repo.addSpend(utcDay(T), 3e9, 0, 0);
    fakeLlm.scripted = (r) => (r.tool.name === 'record_signature' ? SIG : undefined);
    // Even on its 99th retry (one short of giving up), the budget does not drop it.
    const r = await work({ kind: 'ingest', issueKey: 'DEMO-1', projectKey: 'DEMO' }, 99);
    expect(r).toBeUndefined();
    expect(pushed).toEqual([expect.objectContaining({ body: { kind: 'ingest', issueKey: 'DEMO-1', projectKey: 'DEMO' } })]);
    expect(pushed[0]!.delayInSeconds).toBeGreaterThanOrEqual(600);
    expect(pushed[0]!.delayInSeconds).toBeLessThanOrEqual(900);
    expect(fakeLlm.calls).toEqual([]);
    expect(fakeSql.rows('signatures')).toEqual([]);
    at(T + 15 * 60_000);
    expect(await work(pushed.shift()!.body)).toBeUndefined();
    expect(fakeSql.rows('tickets')[0]).toMatchObject({ issue_key: 'DEMO-1', ingest_seq: 1 });
  });

  it('the sweep adds no model work while the day is spent', async () => {
    await repo.upsertTicket({ issue_key: 'DEMO-2', issue_id: '2', project_key: 'DEMO', created: '2026-12-20T20:00:00Z', created_ms: T - 3 * 3_600_000, requester_name: 'a', requester_email: 'a@x', requester_org: '', requester_org_ids: null, requester_account: null, site: '', channel: 'portal', summary: 's', description: '', seed_id: null, ingested_ms: T - 3_600_000 });
    await repo.ensureMeta('DEMO');
    await repo.addSpend(utcDay(T), 3e9, 0, 0);
    expect(await app.sweep()).toEqual({ requested: [], requeued: 0 });
    at(T + 15 * 60_000);
    expect((await app.sweep()).requeued).toBe(1);
  });
});

describe('Forge LLM limits', () => {
  beforeEach(async () => {
    resetAll();
    at(T);
    await runMigrations();
    addRequest();
  });
  const limited = (code: string) => new TransientLlmError('signature of DEMO-1: limited', new FakeForgeLlmError(429, code, `Forge LLM ${code}`));

  it('the per-minute token and request limits wait at least a minute', () => {
    expect(llmWait(limited('FORGE_LLMS_TOKEN_LIMIT_EXCEEDED'), T)).toEqual({ seconds: 60, requeue: false });
    expect(llmWait(limited('RATE_LIMITED'), T)).toEqual({ seconds: 60, requeue: false });
    expect(llmWait(new Error('boom'), T)).toBeNull();
  });

  it('the hourly usage quota waits until the next UTC hour, as a new event', () => {
    expect(llmWait(limited('FORGE_LLMS_USAGE_QUOTA_EXCEEDED'), Date.parse('2026-12-20T10:45:00Z'))).toEqual({ seconds: 900, requeue: true });
  });

  it('a 429 from the model is retried after at least 60 s, as an upstream rate limit, with retryData', async () => {
    fakeLlm.scripted = () => {
      throw new FakeForgeLlmError(429, 'FORGE_LLMS_TOKEN_LIMIT_EXCEEDED', 'Forge LLM token usage limit exceeded');
    };
    const r = await work({ kind: 'ingest', issueKey: 'DEMO-1', projectKey: 'DEMO' });
    expect(r._retry).toBe(true);
    expect(r.retryOptions.retryAfter).toBeGreaterThanOrEqual(60);
    expect(r.retryOptions.retryReason).toBe('FUNCTION_UPSTREAM_RATE_LIMITED');
    expect(r.retryOptions.retryData).toEqual({ kind: 'ingest' });
    expect(fakeSql.rows('signatures')).toEqual([]);
  });

  it('the hourly quota pushes the job again instead of retrying it', async () => {
    fakeLlm.scripted = () => {
      throw new FakeForgeLlmError(429, 'FORGE_LLMS_USAGE_QUOTA_EXCEEDED', 'usage quota exceeded');
    };
    expect(await work({ kind: 'ingest', issueKey: 'DEMO-1', projectKey: 'DEMO' })).toBeUndefined();
    expect(pushed).toHaveLength(1);
  });

});
