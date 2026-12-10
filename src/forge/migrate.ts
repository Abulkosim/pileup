// Schema migrations on install and on major upgrades (recipe section 3): the lifecycle trigger enqueues,
// a consumer with a 900 s timeout runs them with a retry loop.
import { Queue } from '@forge/events';
import { runMigrations } from './schema';

const migrateQueue = new Queue({ key: 'pileup-migrate' });

/** manifest: trigger pileup-lifecycle -> function enqueue-migrate. */
export async function enqueueMigrate(): Promise<void> {
  await migrateQueue.push({ body: {} });
}

/** manifest: consumer pileup-migrate-consumer -> function migrate. */
export async function migrate(): Promise<void> {
  console.log('migrated', await runMigrations());
}
