// Forge SQL schema. Each migration is one statement (Forge rule); the runner records which names ran per install.
// Every statement is replay-safe (CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
// an INSERT that copies only missing rows): a change that ran before the runner recorded it runs again harmlessly.
// Migrations run only in background functions (install/upgrade consumer, sweep, worker); UI calls only check readiness.
// Dialect: MySQL as served by TiDB. No foreign keys, no AUTO_INCREMENT (both advised against by the SQL docs);
// ids are issue keys, engine cluster ids or random UUIDs. JSON is kept in MEDIUMTEXT so the console can show rows.
import { isMissingTable } from './db';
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
  ['v010_idx_tickets_project', 'CREATE INDEX IF NOT EXISTS idx_tickets_project ON tickets (project_key, created_ms)'],
  ['v011_idx_clusters_activity', 'CREATE INDEX IF NOT EXISTS idx_clusters_activity ON clusters (project_key, last_activity)'],
  ['v012_idx_memberships_cluster', 'CREATE INDEX IF NOT EXISTS idx_memberships_cluster ON memberships (project_key, cluster_id)'],
  ['v013_idx_decisions_kind', 'CREATE INDEX IF NOT EXISTS idx_decisions_kind ON decisions (project_key, kind)'],
  ['v014_idx_proposals_status', 'CREATE INDEX IF NOT EXISTS idx_proposals_status ON proposals (project_key, status)'],
  ['v015_idx_updates_cluster', 'CREATE INDEX IF NOT EXISTS idx_updates_cluster ON updates (project_key, cluster_id)'],
  // Round 1 hardening (review/r1-codex.md). One column per ALTER: TiDB runs one schema change per statement.
  ['v016_tickets_issue_id', 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS issue_id VARCHAR(32)'],
  ['v017_tickets_org_ids', 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS requester_org_ids VARCHAR(1024)'],
  ['v018_tickets_ingest_seq', 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ingest_seq BIGINT'],
  ['v019_tickets_ingest_tries', 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS ingest_tries INT NOT NULL DEFAULT 0'],
  ['v020_idx_tickets_issue_id', 'CREATE INDEX IF NOT EXISTS idx_tickets_issue_id ON tickets (issue_id)'],
  ['v021_idx_tickets_ingest', 'CREATE INDEX IF NOT EXISTS idx_tickets_ingest ON tickets (project_key, ingest_seq)'],
  ['v022_meta_journal_seq', 'ALTER TABLE engine_meta ADD COLUMN IF NOT EXISTS journal_seq BIGINT NOT NULL DEFAULT 0'],
  ['v023_meta_ingest_seq', 'ALTER TABLE engine_meta ADD COLUMN IF NOT EXISTS ingest_seq BIGINT NOT NULL DEFAULT 0'],
  ['v024_meta_pass_watermark', 'ALTER TABLE engine_meta ADD COLUMN IF NOT EXISTS pass_watermark BIGINT NOT NULL DEFAULT 0'],
  ['v025_meta_pass_failed', 'ALTER TABLE engine_meta ADD COLUMN IF NOT EXISTS last_pass_failed_ms BIGINT'],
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
  ['v027_idx_journal_state', 'CREATE INDEX IF NOT EXISTS idx_journal_state ON journal (project_key, state)'],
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
  ['v029_proposals_expect', 'ALTER TABLE proposals ADD COLUMN IF NOT EXISTS expect MEDIUMTEXT'],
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
  ['v031_idx_send_plans', 'CREATE INDEX IF NOT EXISTS idx_send_plans_cluster ON send_plans (project_key, cluster_id)'],
  ['v032_updates_owner', 'ALTER TABLE updates ADD COLUMN IF NOT EXISTS owner VARCHAR(64)'],
  ['v033_updates_lease', 'ALTER TABLE updates ADD COLUMN IF NOT EXISTS lease_until BIGINT'],
  ['v034_updates_ref', 'ALTER TABLE updates ADD COLUMN IF NOT EXISTS ref VARCHAR(64)'],
  ['v035_updates_started', 'ALTER TABLE updates ADD COLUMN IF NOT EXISTS post_started_ms BIGINT'],
  ['v036_updates_error', 'ALTER TABLE updates ADD COLUMN IF NOT EXISTS error TEXT'],
  ['v037_idx_updates_issue', 'CREATE INDEX IF NOT EXISTS idx_updates_issue ON updates (issue_key)'],
  ['v038_clusters_incident_owner', 'ALTER TABLE clusters ADD COLUMN IF NOT EXISTS incident_owner VARCHAR(64)'],
  ['v039_clusters_incident_lease', 'ALTER TABLE clusters ADD COLUMN IF NOT EXISTS incident_lease BIGINT'],
  ['v040_clusters_incident_ambiguous', 'ALTER TABLE clusters ADD COLUMN IF NOT EXISTS incident_ambiguous_ms BIGINT'],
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
  ['v042_idx_verifs_issue', 'CREATE INDEX IF NOT EXISTS idx_verifs_issue ON verifs (issue_key)'],
  // App-wide values (the app's own account id, learned from its first comment).
  ['v043_kv', 'CREATE TABLE IF NOT EXISTS kv (k VARCHAR(64) NOT NULL PRIMARY KEY, v VARCHAR(255) NOT NULL)'],
  ['v044_replies', 'CREATE TABLE IF NOT EXISTS replies (issue_key VARCHAR(32) NOT NULL PRIMARY KEY, last_ms BIGINT NOT NULL)'],
  ['v045_clusters_cleared', 'ALTER TABLE clusters ADD COLUMN IF NOT EXISTS cleared_ms BIGINT'],
  ['v046_verifs_source', "ALTER TABLE verifs ADD COLUMN IF NOT EXISTS source VARCHAR(16) NOT NULL DEFAULT 'agent'"],
  // Round 2: link outcomes per request; verifications recorded before v041 carried over (upgrade).
  ['v047_plans_link_results', 'ALTER TABLE send_plans ADD COLUMN IF NOT EXISTS link_results MEDIUMTEXT'],
  [
    'v048_verifs_backfill',
    // Idempotent and unambiguous (round 3): copies only rows the target does not have. An earlier text used
    // ON DUPLICATE KEY UPDATE verified = verified, which TiDB rejects as ambiguous (both tables have the column).
    "INSERT INTO verifs (project_key, cluster_id, issue_key, verified, actor_id, at_ms, source) SELECT v.project_key, v.cluster_id, v.issue_key, v.verified, v.actor_id, v.at_ms, 'agent' FROM verifications v WHERE NOT EXISTS (SELECT 1 FROM verifs x WHERE x.project_key = v.project_key AND x.cluster_id = v.cluster_id AND x.issue_key = v.issue_key)",
  ],
  // Round 3: the approved incident title on the plan; the id of the link Pileup made (removed on pull-out).
  ['v049_plans_title', 'ALTER TABLE send_plans ADD COLUMN IF NOT EXISTS title VARCHAR(255)'],
  ['v050_tickets_link_id', 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS linked_link_id VARCHAR(32)'],
  // Dec 20: the in-app demo load. One row per project that started it (time anchor, serializing lease, where it
  // creates), and one row per demo request from the moment its create is attempted (src/forge/demo/load.ts).
  [
    'v051_demo_loads',
    `CREATE TABLE IF NOT EXISTS demo_loads (
      project_key VARCHAR(32) NOT NULL PRIMARY KEY,
      anchor_ms BIGINT NOT NULL,
      desk_id VARCHAR(32),
      request_type_id VARCHAR(32),
      lock_owner VARCHAR(64),
      lock_until BIGINT,
      started_by VARCHAR(128),
      started_ms BIGINT NOT NULL
    )`,
  ],
  [
    'v052_demo_requests',
    `CREATE TABLE IF NOT EXISTS demo_requests (
      project_key VARCHAR(32) NOT NULL,
      seed_id VARCHAR(64) NOT NULL,
      issue_key VARCHAR(32),
      created VARCHAR(40) NOT NULL,
      site VARCHAR(255) NOT NULL,
      channel VARCHAR(32) NOT NULL,
      requester_name VARCHAR(255) NOT NULL,
      requester_email VARCHAR(255) NOT NULL,
      requester_org VARCHAR(255) NOT NULL,
      actor_id VARCHAR(128),
      attempt_ms BIGINT NOT NULL,
      PRIMARY KEY (project_key, seed_id)
    )`,
  ],
  ['v053_idx_demo_requests_issue', 'CREATE INDEX IF NOT EXISTS idx_demo_requests_issue ON demo_requests (issue_key)'],
  // The requester's identity when it is not the Jira reporter (a demo request: the agent who loaded it reported it).
  ['v054_tickets_requester_key', 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS requester_key VARCHAR(255)'],
  // The site's AI spend per UTC day (nano-dollars), for the daily budget (src/forge/budget.ts).
  [
    'v055_ai_spend',
    `CREATE TABLE IF NOT EXISTS ai_spend (
      day VARCHAR(10) NOT NULL PRIMARY KEY,
      nano_usd BIGINT NOT NULL,
      input_tokens BIGINT NOT NULL,
      output_tokens BIGINT NOT NULL,
      calls INT NOT NULL
    )`,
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

/** The schema of this installation is not current yet; a background function is applying it. */
export class SchemaPending extends Error {
  constructor(missing: number) {
    super(`Pileup is still setting up its storage (${missing} step${missing === 1 ? '' : 's'} left). Try again in a minute.`);
  }
}

/**
 * For background functions (900 s consumer, sweep): applies what is pending. Checked on every invocation, never
 * cached in memory: a warm runtime can serve another installation whose migrations have not run yet.
 */
export async function ensureSchema(): Promise<void> {
  await runMigrations();
}

/**
 * For UI and Rovo calls (25 s and 55 s budgets): never runs DDL. One read of the runner's list; throws SchemaPending
 * when anything is missing, which the caller turns into "still setting up".
 */
export async function schemaReady(): Promise<void> {
  let list: { name: string }[];
  try {
    list = await migrationRunner.list();
  } catch (e) {
    // A fresh install: not even the runner's table yet. Anything else is a real error, not "setting up".
    if (isMissingTable(e)) throw new SchemaPending(MIGRATIONS.length);
    console.warn(`schemaReady: ${String((e as Error)?.message ?? e).slice(0, 300)}`);
    throw e;
  }
  const done = new Set(list.map((m) => m.name));
  const missing = MIGRATIONS.filter(([n]) => !done.has(n)).length;
  if (missing) throw new SchemaPending(missing);
}

/** Tests only: kept for the harness; there is no cache to forget. */
export function resetSchemaCache(): void {}
