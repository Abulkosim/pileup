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
  // Round 1 hardening (review/r1-codex.md). One column per ALTER: TiDB runs one schema change per statement.
  ['v016_tickets_issue_id', 'ALTER TABLE tickets ADD COLUMN issue_id VARCHAR(32)'],
  ['v017_tickets_org_ids', 'ALTER TABLE tickets ADD COLUMN requester_org_ids VARCHAR(1024)'],
  ['v018_tickets_ingest_seq', 'ALTER TABLE tickets ADD COLUMN ingest_seq BIGINT'],
  ['v019_tickets_ingest_tries', 'ALTER TABLE tickets ADD COLUMN ingest_tries INT NOT NULL DEFAULT 0'],
  ['v020_idx_tickets_issue_id', 'CREATE INDEX idx_tickets_issue_id ON tickets (issue_id)'],
  ['v021_idx_tickets_ingest', 'CREATE INDEX idx_tickets_ingest ON tickets (project_key, ingest_seq)'],
  ['v022_meta_journal_seq', 'ALTER TABLE engine_meta ADD COLUMN journal_seq BIGINT NOT NULL DEFAULT 0'],
  ['v023_meta_ingest_seq', 'ALTER TABLE engine_meta ADD COLUMN ingest_seq BIGINT NOT NULL DEFAULT 0'],
  ['v024_meta_pass_watermark', 'ALTER TABLE engine_meta ADD COLUMN pass_watermark BIGINT NOT NULL DEFAULT 0'],
  ['v025_meta_pass_failed', 'ALTER TABLE engine_meta ADD COLUMN last_pass_failed_ms BIGINT'],
  // The engine journal: every engine change is written here (one header row commits it) before it is applied.
  [
    'v026_journal',
    `CREATE TABLE IF NOT EXISTS journal (
      project_key VARCHAR(32) NOT NULL,
      seq BIGINT NOT NULL,
      part INT NOT NULL,
      parts INT NOT NULL,
      state VARCHAR(8) NOT NULL,
      payload MEDIUMTEXT NOT NULL,
      created_ms BIGINT NOT NULL,
      PRIMARY KEY (project_key, seq, part)
    )`,
  ],
  ['v027_idx_journal_state', 'CREATE INDEX idx_journal_state ON journal (project_key, state)'],
  // Reconcile passes: id, input watermark, the model's proposals (stored before anything changes), outcome.
  [
    'v028_passes',
    `CREATE TABLE IF NOT EXISTS passes (
      project_key VARCHAR(32) NOT NULL,
      pass INT NOT NULL,
      state VARCHAR(16) NOT NULL,
      now_ms BIGINT NOT NULL,
      watermark BIGINT NOT NULL,
      proposals MEDIUMTEXT,
      problems MEDIUMTEXT,
      error TEXT,
      created_ms BIGINT NOT NULL,
      updated_ms BIGINT NOT NULL,
      PRIMARY KEY (project_key, pass)
    )`,
  ],
  ['v029_proposals_expect', 'ALTER TABLE proposals ADD COLUMN expect MEDIUMTEXT'],
  // Sends: one immutable plan per (pile, n), run by the consumer; one delivery row per request.
  [
    'v030_send_plans',
    `CREATE TABLE IF NOT EXISTS send_plans (
      send_id VARCHAR(96) NOT NULL PRIMARY KEY,
      project_key VARCHAR(32) NOT NULL,
      cluster_id VARCHAR(16) NOT NULL,
      n INT NOT NULL,
      bodies MEDIUMTEXT NOT NULL,
      recipients MEDIUMTEXT NOT NULL,
      link_keys MEDIUMTEXT NOT NULL,
      actor_id VARCHAR(128),
      state VARCHAR(16) NOT NULL,
      error TEXT,
      incident_key VARCHAR(32),
      created_ms BIGINT NOT NULL,
      updated_ms BIGINT NOT NULL
    )`,
  ],
  ['v031_idx_send_plans', 'CREATE INDEX idx_send_plans_cluster ON send_plans (project_key, cluster_id)'],
  ['v032_updates_owner', 'ALTER TABLE updates ADD COLUMN owner VARCHAR(64)'],
  ['v033_updates_lease', 'ALTER TABLE updates ADD COLUMN lease_until BIGINT'],
  ['v034_updates_ref', 'ALTER TABLE updates ADD COLUMN ref VARCHAR(64)'],
  ['v035_updates_started', 'ALTER TABLE updates ADD COLUMN post_started_ms BIGINT'],
  ['v036_updates_error', 'ALTER TABLE updates ADD COLUMN error TEXT'],
  ['v037_idx_updates_issue', 'CREATE INDEX idx_updates_issue ON updates (issue_key)'],
  ['v038_clusters_incident_owner', 'ALTER TABLE clusters ADD COLUMN incident_owner VARCHAR(64)'],
  ['v039_clusters_incident_lease', 'ALTER TABLE clusters ADD COLUMN incident_lease BIGINT'],
  ['v040_clusters_incident_ambiguous', 'ALTER TABLE clusters ADD COLUMN incident_ambiguous_ms BIGINT'],
  // Verification is per incident and request: moving a request to another pile does not carry it along.
  [
    'v041_verifs',
    `CREATE TABLE IF NOT EXISTS verifs (
      project_key VARCHAR(32) NOT NULL,
      cluster_id VARCHAR(16) NOT NULL,
      issue_key VARCHAR(32) NOT NULL,
      verified TINYINT NOT NULL,
      actor_id VARCHAR(128),
      at_ms BIGINT NOT NULL,
      PRIMARY KEY (project_key, cluster_id, issue_key)
    )`,
  ],
  ['v042_idx_verifs_issue', 'CREATE INDEX idx_verifs_issue ON verifs (issue_key)'],
  // App-wide values (the app's own account id, learned from its first comment).
  ['v043_kv', 'CREATE TABLE IF NOT EXISTS kv (k VARCHAR(64) NOT NULL PRIMARY KEY, v VARCHAR(255) NOT NULL)'],
  ['v044_replies', 'CREATE TABLE IF NOT EXISTS replies (issue_key VARCHAR(32) NOT NULL PRIMARY KEY, last_ms BIGINT NOT NULL)'],
  ['v045_clusters_cleared', 'ALTER TABLE clusters ADD COLUMN cleared_ms BIGINT'],
  ['v046_verifs_source', "ALTER TABLE verifs ADD COLUMN source VARCHAR(16) NOT NULL DEFAULT 'agent'"],
  // Round 2: link outcomes per request; verifications recorded before v041 carried over (upgrade).
  ['v047_plans_link_results', 'ALTER TABLE send_plans ADD COLUMN link_results MEDIUMTEXT'],
  [
    'v048_verifs_backfill',
    "INSERT INTO verifs (project_key, cluster_id, issue_key, verified, actor_id, at_ms, source) SELECT project_key, cluster_id, issue_key, verified, actor_id, at_ms, 'agent' FROM verifications WHERE 1 = 1 ON DUPLICATE KEY UPDATE verified = verified",
  ],
];

for (const [name, ddl] of MIGRATIONS) migrationRunner.enqueue(name, ddl);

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

/**
 * Makes sure this installation's schema is current. Checked on every invocation (one read of the runner's list when
 * nothing is pending), never cached in memory: a warm runtime can serve another installation whose migrations have
 * not run yet.
 */
export async function ensureSchema(): Promise<void> {
  await runMigrations();
}

/** Tests only: kept for the harness; there is no cache to forget. */
export function resetSchemaCache(): void {}
