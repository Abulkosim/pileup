// The async work queue and its jobs. LLM jobs share one concurrency key (the instant tier and reconcile passes of an
// installation run one at a time; the engine lock in ./state.ts guarantees it, this only avoids contention). Sends
// have their own key, so an update is not stuck behind a reconcile pass.
//
// Retries: a transient failure (model rate limit or overload, Jira 429/5xx, the engine lock, a job that ran out of
// its time budget) returns an InvocationError with exponential backoff and stores nothing. After MAX_RETRIES the job
// is dropped with a log line; the sweep re-queues ingests and sends that never finished. Model limits wait at least
// a minute. The site's daily AI budget and Forge's hourly usage quota can last hours: the job is pushed again as a
// new event (with the longest delay) instead, so the wait does not use up its retries.
import { InvocationError, InvocationErrorCode, Queue, type AsyncEvent } from '@forge/events';
import { isTransientLlmError, TransientLlmError, type Llm } from '../core/index';
import { llmWait } from './budget';
import { now } from './clock';
import { forgetRequest } from './forget';
import { ingestRequest, refreshRequest } from './ingest';
import { JiraError } from './jira';
import { forgeLlm } from './llm';
import { runReconcile } from './passes';
import * as repo from './repo';
import { ensureSchema } from './schema';
import { EngineBusy } from './state';
import { runSend } from './updates';

export const WORK_QUEUE = 'pileup-llm';
const CONCURRENCY = { key: 'pileup-engine', limit: 1 };
const SEND_CONCURRENCY = { key: 'pileup-send', limit: 2 };
export const MAX_RETRIES = 8;
/**
 * Ingest and forget have nothing else that would rediscover them (no stored row yet, or a row to remove): they keep
 * retrying for about a day at the 900 s backoff cap, as long as Forge keeps the event.
 */
const MAX_RETRIES_UNRECOVERABLE = 100;
/** The consumer has 900 s; no new model call starts after this much of it, and the job continues in a new run. */
const LLM_BUDGET_MS = 540_000;

export type Job =
  | { kind: 'ingest'; issueKey: string; projectKey?: string }
  | { kind: 'reply'; issueKey: string; atMs: number }
  | { kind: 'reconcile'; projectKey: string; now: number; after?: number }
  | { kind: 'send'; sendId: string }
  | { kind: 'forget'; issueKey: string; issueId?: string }
  | { kind: 'refresh'; issueKey: string };

const queue = new Queue({ key: WORK_QUEUE });

export async function pushJob(job: Job, delayInSeconds?: number): Promise<void> {
  await queue.push({
    body: job as unknown as Record<string, unknown>,
    concurrency: job.kind === 'send' ? SEND_CONCURRENCY : CONCURRENCY,
    ...(delayInSeconds ? { delayInSeconds: Math.min(900, Math.max(1, Math.round(delayInSeconds))) } : {}),
  });
}

/** The model, refusing to start a call after the deadline (the job is retried in a fresh run). */
export function withDeadline(llm: Llm, deadline: number): Llm {
  return {
    callTool: (req) => {
      if (Date.now() > deadline) throw new TransientLlmError('the job ran out of time; it continues in a new run');
      return llm.callTool(req);
    },
  };
}

const transient = (e: unknown) => isTransientLlmError(e) || e instanceof EngineBusy || (e instanceof JiraError && e.transient);

/** manifest: consumer pileup-llm-consumer -> function llm-worker (timeoutSeconds 900, so LLM calls get 5 minutes). */
export async function worker(event: AsyncEvent): Promise<InvocationError | void> {
  const job = event.body as unknown as Job;
  const retry = Number(event.retryContext?.retryCount ?? 0);
  const started = Date.now();
  const llm = withDeadline(forgeLlm, started + LLM_BUDGET_MS);
  try {
    await ensureSchema();
    if (job.kind === 'ingest') {
      const r = await ingestRequest(job.issueKey, job.projectKey, llm);
      console.log(`ingest ${job.issueKey}: ${r}`);
    } else if (job.kind === 'reply') {
      if (!(await repo.getTicket(job.issueKey)) && retry < 3) {
        await repo.noteReply(job.issueKey, job.atMs); // kept; applied to the ticket row when it exists
        return retryIn(120, InvocationErrorCode.FUNCTION_RETRY_REQUEST, job);
      }
      await repo.noteReply(job.issueKey, job.atMs);
    } else if (job.kind === 'reconcile') {
      const r = await runReconcile(job.projectKey, job.now ?? now(), { after: job.after, llm });
      console.log(`reconcile ${job.projectKey}: ${JSON.stringify(r)}`);
    } else if (job.kind === 'send') {
      const r = await runSend(job.sendId, { deadline: started + LLM_BUDGET_MS });
      if (r.state === 'more') await pushJob(job, (r.retryInMs ?? 0) / 1000);
    } else if (job.kind === 'refresh') {
      console.log(`refresh ${job.issueKey}: ${await refreshRequest(job.issueKey, llm)}`);
    } else if (job.kind === 'forget') {
      console.log(`forget ${job.issueKey}: ${await forgetRequest(job.issueKey, job.issueId)}`);
    }
  } catch (e) {
    if (!transient(e)) throw e;
    const wait = llmWait(e);
    if (wait?.requeue) {
      // Hours, not seconds: a new event, so this one's retry count does not run out. Nothing was stored.
      console.warn(`${job.kind} waits ${wait.seconds} s: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      await pushJob(job, wait.seconds + Math.floor(Math.random() * 30));
      return;
    }
    if (retry >= (job.kind === 'ingest' || job.kind === 'forget' ? MAX_RETRIES_UNRECOVERABLE : MAX_RETRIES)) {
      console.error(`${job.kind} gave up after ${retry} retries: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
      return;
    }
    const rate = !!wait || (e as { status?: number })?.status === 429;
    const base = e instanceof EngineBusy ? 30 : 30 * 2 ** retry;
    const retryAfter = Math.min(900, Math.max(base, wait?.seconds ?? 0) + Math.floor(Math.random() * 10));
    return retryIn(retryAfter, rate ? InvocationErrorCode.FUNCTION_UPSTREAM_RATE_LIMITED : InvocationErrorCode.FUNCTION_RETRY_REQUEST, job);
  }
}

/**
 * A retry request, always with `retryData`, as in Forge's own example. The platform hands retryData back in
 * retryContext (where it is required) and limits it to 4 KB. Without it, Forge's wrapper logged
 * `ERR_INVALID_ARG_TYPE ... Received undefined at Buffer.byteLength ... wipeResultIfAsyncAndNotRetryRequest` after
 * each retry request: most likely the size check of JSON.stringify(undefined). Unconfirmed until the next deploy.
 */
export function retryIn(seconds: number, reason: InvocationErrorCode, job: Job): InvocationError {
  return new InvocationError({ retryAfter: seconds, retryReason: reason, retryData: { kind: job.kind } });
}
