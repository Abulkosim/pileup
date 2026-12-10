// Forge SQL schema. Each migration is one statement (Forge rule); the runner records which names ran per install.
// Dialect: MySQL as served by TiDB. No foreign keys, no AUTO_INCREMENT (both advised against by the SQL docs);
// ids are issue keys, engine cluster ids or random UUIDs. JSON is kept in MEDIUMTEXT so the console can show rows.
import { migrationRunner } from '@forge/sql';

export const MIGRATIONS: ReadonlyArray<readonly [name: string, ddl: string]> = [
  [
    'v001_tickets',
    `CREATE TABLE IF NOT EXISTS tickets (
      issue_key VARCHAR(32) NOT NULL PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      created VARCHAR(40) NOT NULL,
      created_ms BIGINT NOT NULL,
      requester_name VARCHAR(255) NOT NULL,
      requester_email VARCHAR(255) NOT NULL,
      requester_org VARCHAR(255) NOT NULL,
      requester_account VARCHAR(128),
      site VARCHAR(255) NOT NULL,
      channel VARCHAR(32) NOT NULL,
      summary VARCHAR(512) NOT NULL,
      description MEDIUMTEXT NOT NULL,
      seed_id VARCHAR(64),
      linked_incident VARCHAR(32),
      last_reply_ms BIGINT,
      ingested_ms BIGINT NOT NULL
    )`,
  ],
  [
    'v002_signatures',
    `CREATE TABLE IF NOT EXISTS signatures (
      issue_key VARCHAR(32) NOT NULL PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      sig MEDIUMTEXT,
      needs_look TINYINT NOT NULL,
      model VARCHAR(64) NOT NULL,
      input_tokens INT NOT NULL,
      output_tokens INT NOT NULL,
      extracted_ms BIGINT NOT NULL
    )`,
  ],
  [
    'v003_clusters',
    `CREATE TABLE IF NOT EXISTS clusters (
      project_key VARCHAR(32) NOT NULL,
      cluster_id VARCHAR(16) NOT NULL,
      seq_no INT NOT NULL,
      last_activity BIGINT NOT NULL,
      history MEDIUMTEXT NOT NULL,
      folded_ms BIGINT,
      folded_by VARCHAR(128),
      incident_key VARCHAR(32),
      incident_token VARCHAR(64),
      PRIMARY KEY (project_key, cluster_id)
    )`,
  ],
  [
    'v004_memberships',
    `CREATE TABLE IF NOT EXISTS memberships (
      issue_key VARCHAR(32) NOT NULL PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      cluster_id VARCHAR(16) NOT NULL,
      position INT NOT NULL
    )`,
  ],
  [
    'v005_decisions',
    `CREATE TABLE IF NOT EXISTS decisions (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      kind VARCHAR(16) NOT NULL,
      issue_key VARCHAR(32),
      cluster_id VARCHAR(16),
      actor_id VARCHAR(128),
      payload MEDIUMTEXT NOT NULL,
      created_ms BIGINT NOT NULL,
      undone_ms BIGINT
    )`,
  ],
  [
    'v006_proposals',
    `CREATE TABLE IF NOT EXISTS proposals (
      id VARCHAR(64) NOT NULL PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      pass INT NOT NULL,
      source VARCHAR(16) NOT NULL,
      op VARCHAR(16) NOT NULL,
      payload MEDIUMTEXT NOT NULL,
      status VARCHAR(16) NOT NULL,
      warnings MEDIUMTEXT NOT NULL,
      detail TEXT,
      created_ms BIGINT NOT NULL,
      decided_ms BIGINT,
      decided_by VARCHAR(128)
    )`,
  ],
  [
    'v007_updates',
    `CREATE TABLE IF NOT EXISTS updates (
      update_id VARCHAR(96) NOT NULL,
      issue_key VARCHAR(32) NOT NULL,
      project_key VARCHAR(32) NOT NULL,
      cluster_id VARCHAR(16) NOT NULL,
      n INT NOT NULL,
      lang VARCHAR(4) NOT NULL,
      requester_email VARCHAR(255) NOT NULL,
      body MEDIUMTEXT NOT NULL,
      state VARCHAR(16) NOT NULL,
      attempts INT NOT NULL,
      comment_id VARCHAR(64),
      actor_id VARCHAR(128),
      created_ms BIGINT NOT NULL,
      posted_ms BIGINT,
      PRIMARY KEY (update_id, issue_key)
    )`,
  ],
  [
    'v008_verifications',
    `CREATE TABLE IF NOT EXISTS verifications (
      issue_key VARCHAR(32) NOT NULL PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      cluster_id VARCHAR(16) NOT NULL,
      verified TINYINT NOT NULL,
      actor_id VARCHAR(128),
      at_ms BIGINT NOT NULL
    )`,
  ],
  [
    'v009_engine_meta',
    `CREATE TABLE IF NOT EXISTS engine_meta (
      project_key VARCHAR(32) NOT NULL PRIMARY KEY,
      seq INT NOT NULL,
      pass_count INT NOT NULL,
      first_ticket_ms BIGINT,
      last_pass_ms BIGINT,
      tickets_since_pass INT NOT NULL,
      pass_requested_ms BIGINT,
      lock_owner VARCHAR(64),
      lock_until BIGINT
    )`,
  ],
  ['v010_idx_tickets_project', 'CREATE INDEX idx_tickets_project ON tickets (project_key, created_ms)'],
  ['v011_idx_clusters_activity', 'CREATE INDEX idx_clusters_activity ON clusters (project_key, last_activity)'],
  ['v012_idx_memberships_cluster', 'CREATE INDEX idx_memberships_cluster ON memberships (project_key, cluster_id)'],
  ['v013_idx_decisions_kind', 'CREATE INDEX idx_decisions_kind ON decisions (project_key, kind)'],
  ['v014_idx_proposals_status', 'CREATE INDEX idx_proposals_status ON proposals (project_key, status)'],
  ['v015_idx_updates_cluster', 'CREATE INDEX idx_updates_cluster ON updates (project_key, cluster_id)'],
];

for (const [name, ddl] of MIGRATIONS) migrationRunner.enqueue(name, ddl);

let applied: Promise<void> | undefined;

/**
 * Apply pending migrations. Idempotent: the runner skips names it already ran on this install.
 * Retries for up to 60 s because Forge allows 25 DDL statements a minute.
 */
export async function runMigrations(opts: { deadlineMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<string[]> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const deadline = Date.now() + (opts.deadlineMs ?? 60_000);
  let last: unknown;
  do {
    try {
      return await migrationRunner.run();
    } catch (e) {
      last = e;
      await sleep(2000);
    }
  } while (Date.now() < deadline);
  throw last;
}

/** Once per runtime instance. A failure is not cached, so the next call tries again. */
export function ensureSchema(): Promise<void> {
  applied ??= runMigrations().then(
    () => undefined,
    (e) => {
      applied = undefined;
      throw e;
    },
  );
  return applied;
}

/** Tests only: forget that this runtime instance already migrated. */
export function resetSchemaCache(): void {
  applied = undefined;
}
