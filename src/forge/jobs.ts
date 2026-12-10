// The async work queue and its jobs. One queue, one concurrency key: the instant tier and reconcile passes of an
// installation run one at a time (the engine lock in ./state.ts guarantees it; this only avoids contention).
import { InvocationError, InvocationErrorCode, Queue, type AsyncEvent } from '@forge/events';
import { now } from './clock';
import { ingestRequest } from './ingest';
import { runReconcile } from './passes';
import * as repo from './repo';
import { ensureSchema } from './schema';
import { EngineBusy } from './state';

export const WORK_QUEUE = 'pileup-llm';
const CONCURRENCY = { key: 'pileup-engine', limit: 1 };

export type Job =
  | { kind: 'ingest'; issueKey: string; projectKey?: string }
  | { kind: 'reply'; issueKey: string; atMs: number }
  | { kind: 'reconcile'; projectKey: string; now: number };

const queue = new Queue({ key: WORK_QUEUE });

export async function pushJob(job: Job): Promise<void> {
  await queue.push({ body: job as unknown as Record<string, unknown>, concurrency: CONCURRENCY });
}

/** manifest: consumer pileup-llm-consumer -> function llm-worker (timeoutSeconds 900, so LLM calls get 5 minutes). */
export async function worker(event: AsyncEvent): Promise<InvocationError | void> {
  const job = event.body as unknown as Job;
  try {
    await ensureSchema();
    if (job.kind === 'ingest') {
      const r = await ingestRequest(job.issueKey, job.projectKey);
      console.log(`ingest ${job.issueKey}: ${r}`);
    } else if (job.kind === 'reply') {
      await repo.setLastReply(job.issueKey, job.atMs);
    } else if (job.kind === 'reconcile') {
      const r = await runReconcile(job.projectKey, job.now ?? now());
      console.log(`reconcile ${job.projectKey}: ${JSON.stringify(r)}`);
    }
  } catch (e) {
    if (e instanceof EngineBusy) return new InvocationError({ retryAfter: 30, retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST });
    if ((e as { status?: number })?.status === 429) return new InvocationError({ retryAfter: 60, retryReason: InvocationErrorCode.FUNCTION_UPSTREAM_RATE_LIMITED });
    throw e;
  }
}
