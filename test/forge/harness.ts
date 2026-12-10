// Test harness: drives the app's real handlers against the fakes the way Forge would.
// The test file must register the module mocks (see mocks.ts) before importing this.
import { InvocationError } from '@forge/events';
import { setClock } from '../../src/forge/clock.js';
import * as app from '../../src/forge/index.js';
import { resetSchemaCache } from '../../src/forge/schema.js';
import { pushed } from './fakes/events.js';
import { resetSite, site, type FakeJiraSite } from './fakes/jira.js';
import { fakeLlm } from './fakes/llm.js';
import { fakeSql } from './fakes/sql.js';

export function resetAll(s?: FakeJiraSite) {
  fakeSql.reset();
  fakeLlm.reset();
  pushed.length = 0;
  resetSchemaCache();
  return resetSite(s);
}

/** Delivers queued jobs to the consumer until the queue is empty. A returned InvocationError re-queues the job. */
export async function drain(max = 10_000): Promise<{ done: number; retried: number }> {
  let done = 0;
  let retried = 0;
  while (pushed.length) {
    if (done + retried > max) throw new Error('queue does not drain');
    const e = pushed.shift()!;
    if (e.queue === 'pileup-migrate') {
      await app.migrate();
      done++;
      continue;
    }
    const r = await app.worker({ body: e.body, queueName: e.queue, jobId: e.jobId, eventId: `${e.jobId}-e` });
    if (r instanceof InvocationError) {
      retried++;
      pushed.push(e);
    } else done++;
  }
  return { done, retried };
}

/** Delivers product events from the site's outbox to the trigger. `ignoreSelf: true` drops the app's own events. */
export async function deliverEvents(pick: (e: FakeJiraSite['outbox'][number]) => boolean = () => true): Promise<number> {
  const due = site.outbox.filter(pick);
  site.outbox = site.outbox.filter((e) => !due.includes(e));
  let n = 0;
  for (const e of due) {
    if (e.selfGenerated) continue;
    await app.onIssueEvent(e);
    n++;
  }
  return n;
}

export function agentContext(projectKey = 'DEMO', moduleKey = 'pileup-queue') {
  return { moduleKey, accountType: 'licensed', extension: { type: 'jiraServiceManagement:queuePage', project: { key: projectKey } } };
}

/** Calls the agent resolver as @forge/bridge invoke() would. */
export async function invoke<T = any>(functionKey: string, payload: unknown, context: Record<string, unknown> = agentContext(), accountId = 'agent-1'): Promise<T> {
  return (await app.resolver({ call: { functionKey, payload }, context }, { principal: { accountId } })) as T;
}

export async function invokePortal<T = any>(functionKey: string, payload: unknown, context: Record<string, unknown>): Promise<T> {
  return (await app.portal({ call: { functionKey, payload }, context }, { principal: { accountId: 'customer-1' } })) as T;
}

export function at(ms: number) {
  setClock(() => ms);
}
