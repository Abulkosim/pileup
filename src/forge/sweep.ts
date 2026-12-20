// The one scheduled trigger (fiveMinute). Applies pending migrations (minor versions do not fire the upgrade
// event), finishes engine changes a crash cut short, requests a reconcile pass for each project that is due, and re-queues work that never finished: ingests
// whose job was dropped, and sends that stopped. The work itself runs in the consumer.
import { budgetReached } from './budget';
import { DEMO_TICKETS } from './demo/tickets';
import { now } from './clock';
import { getRequest } from './jira';
import { pushJob } from './jobs';
import { CATCH_UP_MS, passDue } from './passes';
import * as repo from './repo';
import { runMigrations } from './schema';
import { EngineBusy, replayJournal, withEngineLock } from './state';

const STUCK_AFTER_MS = 10 * 60_000;
const MAX_INGEST_TRIES = 5;

/** manifest: scheduledTrigger pileup-sweep -> function sweep. */
export async function sweep(): Promise<{ requested: string[]; requeued: number }> {
  await runMigrations({ deadlineMs: 30_000 });
  const t = now();
  const requested: string[] = [];
  let requeued = 0;
  // While the day's AI budget is used up, model work already waits in the queue (jobs.ts): nothing more is added.
  const spent = await budgetReached(t);
  for (const m of await repo.listMeta()) {
    // A change committed but cut short (a crash) is finished here even if no other writer comes along.
    if ((await repo.openJournals(m.project_key)).length) {
      await withEngineLock(m.project_key, () => replayJournal(m.project_key)).catch((e: unknown) => {
        if (!(e instanceof EngineBusy)) throw e;
      });
    }
    const catchUp = !!(await repo.getDemoLoad(m.project_key)) && (await repo.demoReadAndQuiet(m.project_key, DEMO_TICKETS.length, t - CATCH_UP_MS));
    if (!spent && passDue(m, t, catchUp)) {
      await repo.notePassRequested(m.project_key, t);
      await pushJob({ kind: 'reconcile', projectKey: m.project_key, now: t, after: Number(m.pass_count ?? 0) });
      requested.push(m.project_key);
    }
    for (const s of spent ? [] : await repo.stuckIngests(m.project_key, t - 86_400_000, t - STUCK_AFTER_MS, MAX_INGEST_TRIES, 20)) {
      await repo.noteIngestTry(s.issue_key);
      await pushJob({ kind: 'ingest', issueKey: s.issue_key, projectKey: m.project_key });
      requeued++;
    }
  }
  // Demo requests whose queued ingest was lost (no created event comes for them: the app raised them).
  for (const d of spent ? [] : await repo.demoNotIngested(Date.now() - STUCK_AFTER_MS, 40)) {
    await pushJob({ kind: 'ingest', issueKey: d.issue_key, projectKey: d.project_key });
    requeued++;
  }
  // Upgrade backfill, a few per sweep: rows stored before issue ids were kept get theirs (visibility needs them).
  for (const r of await repo.ticketsWithoutIssueId(20)) {
    const req = await getRequest(r.issue_key).catch(() => null);
    if (req?.issueId) await repo.setIssueId(r.issue_key, String(req.issueId));
  }
  for (const p of await repo.unfinishedPlans(t - STUCK_AFTER_MS)) {
    await pushJob({ kind: 'send', sendId: p.send_id });
    requeued++;
  }
  return { requested, requeued };
}
