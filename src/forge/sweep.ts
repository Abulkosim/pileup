// The one scheduled trigger (fiveMinute). Applies pending migrations (minor versions do not fire the upgrade
// event), then requests a reconcile pass for each project that is due. The pass itself runs in the consumer,
// where Forge LLM gets its 5-minute inference limit.
import { now } from './clock';
import { pushJob } from './jobs';
import { passDue } from './passes';
import * as repo from './repo';
import { runMigrations } from './schema';

/** manifest: scheduledTrigger pileup-sweep -> function sweep. */
export async function sweep(): Promise<{ requested: string[] }> {
  await runMigrations({ deadlineMs: 30_000 });
  const t = now();
  const requested: string[] = [];
  for (const m of await repo.listMeta()) {
    if (!passDue(m, t)) continue;
    await repo.notePassRequested(m.project_key, t);
    await pushJob({ kind: 'reconcile', projectKey: m.project_key, now: t });
    requested.push(m.project_key);
  }
  return { requested };
}
