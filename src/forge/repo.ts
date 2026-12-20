// Repository layer: every SQL statement the app runs lives here. Table and column names are constants in this file;
// every value is a bound parameter.
//
// Writes come in two forms. A `...Stmt` builder returns the statement without running it: the engine journal
// (./state.ts) stores those and runs them, so an engine change is all-or-nothing across a crash. Every builder used
// by the journal is idempotent (an upsert, an absolute SET, a delete, or a conditional update that a second run
// cannot change further), because a replay may run a statement twice.
//
// Reads select only the columns their caller needs and never a whole history: descriptions and update bodies are
// loaded only where they are used, and bounded, so a response stays under Forge SQL's 4 MiB.
import { exec, marks, select } from './db';

const CHUNK = 200;

export interface Stmt {
  q: string;
  p: unknown[];
}

export const run = (s: Stmt) => exec(s.q, ...s.p);

async function chunked<T>(keys: string[], f: (part: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < keys.length; i += CHUNK) out.push(...(await f(keys.slice(i, i + CHUNK))));
  return out;
}

/** INSERT ... ON DUPLICATE KEY UPDATE for every non-key column (MySQL/TiDB upsert). */
function upsertStmt(table: string, row: Record<string, unknown>, keyCols: string[]): Stmt {
  const cols = Object.keys(row);
  const set = cols.filter((c) => !keyCols.includes(c));
  const q = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${marks(cols.length)}) ON DUPLICATE KEY UPDATE ${set.map((c) => `${c} = VALUES(${c})`).join(', ')}`;
  return { q, p: cols.map((c) => row[c] ?? null) };
}

// ---------------------------------------------------------------- engine_meta

export interface MetaRow {
  project_key: string;
  seq: number;
  pass_count: number;
  first_ticket_ms: number | null;
  last_pass_ms: number | null;
  tickets_since_pass: number;
  pass_requested_ms: number | null;
  lock_owner: string | null;
  lock_until: number | null;
  journal_seq: number;
  ingest_seq: number;
  pass_watermark: number;
  last_pass_failed_ms: number | null;
}

export async function ensureMeta(projectKey: string): Promise<void> {
  await exec(
    'INSERT INTO engine_meta (project_key, seq, pass_count, tickets_since_pass) VALUES (?, 0, 0, 0) ON DUPLICATE KEY UPDATE project_key = project_key',
    projectKey,
  );
}

export async function getMeta(projectKey: string): Promise<MetaRow | undefined> {
  return (await select<MetaRow>('SELECT * FROM engine_meta WHERE project_key = ?', projectKey))[0];
}

export async function listMeta(): Promise<MetaRow[]> {
  return select<MetaRow>('SELECT * FROM engine_meta ORDER BY project_key');
}

/** The engine's id sequence, as an absolute value (journal). */
export const setMetaSeqStmt = (projectKey: string, seq: number): Stmt => ({ q: 'UPDATE engine_meta SET seq = ? WHERE project_key = ?', p: [seq, projectKey] });

export const setJournalSeqStmt = (projectKey: string, n: number): Stmt => ({
  q: 'UPDATE engine_meta SET journal_seq = ? WHERE project_key = ? AND journal_seq < ?',
  p: [n, projectKey, n],
});

/** Marks one ticket ingested as number `n` of the project (journal, with the ticket's membership). */
export function ingestedStmts(projectKey: string, issueKey: string, n: number, createdMs: number): Stmt[] {
  return [
    { q: 'UPDATE tickets SET ingest_seq = ? WHERE issue_key = ?', p: [n, issueKey] },
    { q: 'UPDATE engine_meta SET ingest_seq = ? WHERE project_key = ? AND ingest_seq < ?', p: [n, projectKey, n] },
    {
      q: 'UPDATE engine_meta SET first_ticket_ms = CASE WHEN first_ticket_ms IS NULL OR first_ticket_ms > ? THEN ? ELSE first_ticket_ms END WHERE project_key = ?',
      p: [createdMs, createdMs, projectKey],
    },
  ];
}

export async function notePassRequested(projectKey: string, ms: number): Promise<void> {
  await exec('UPDATE engine_meta SET pass_requested_ms = ? WHERE project_key = ?', ms, projectKey);
}

/** A finished pass (journal): its number, when, and the input watermark it reviewed. */
export const passDoneStmt = (projectKey: string, pass: number, atMs: number, watermark: number): Stmt => ({
  q: 'UPDATE engine_meta SET pass_count = ?, last_pass_ms = ?, pass_watermark = CASE WHEN pass_watermark < ? THEN ? ELSE pass_watermark END, last_pass_failed_ms = NULL WHERE project_key = ?',
  p: [pass, atMs, watermark, watermark, projectKey],
});

/** A failed pass: its number is used up, the watermark stays, and the schedule waits before asking again. */
export async function notePassFailed(projectKey: string, pass: number, atMs: number): Promise<void> {
  await exec('UPDATE engine_meta SET pass_count = CASE WHEN pass_count < ? THEN ? ELSE pass_count END, last_pass_failed_ms = ? WHERE project_key = ?', pass, pass, atMs, projectKey);
}

/** Lease lock on one project's engine state. Every successful claim writes a new owner, so affectedRows is 1. */
export async function tryLock(projectKey: string, owner: string, nowMs: number, leaseMs: number): Promise<boolean> {
  const n = await exec(
    'UPDATE engine_meta SET lock_owner = ?, lock_until = ? WHERE project_key = ? AND (lock_owner IS NULL OR lock_until IS NULL OR lock_until < ?)',
    owner,
    nowMs + leaseMs,
    projectKey,
    nowMs,
  );
  return n === 1;
}

export async function unlock(projectKey: string, owner: string): Promise<void> {
  await exec('UPDATE engine_meta SET lock_owner = NULL, lock_until = NULL WHERE project_key = ? AND lock_owner = ?', projectKey, owner);
}

// ---------------------------------------------------------------- journal

export interface JournalHeader {
  seq: number;
  parts: number;
}

export async function openJournals(projectKey: string): Promise<JournalHeader[]> {
  return select<JournalHeader>("SELECT seq, parts FROM journal WHERE project_key = ? AND part = 0 AND state = 'open' ORDER BY seq", projectKey);
}

/** One part of a committed entry (parts are read one per request: each stays under the 4 MiB response limit). */
export async function journalPart(projectKey: string, seq: number, part: number): Promise<string> {
  const r = await select<{ payload: string }>('SELECT payload FROM journal WHERE project_key = ? AND seq = ? AND part = ?', projectKey, seq, part);
  if (!r[0]) throw new Error(`journal ${projectKey}#${seq} is missing part ${part}`);
  return r[0].payload;
}

/** The parts of a committed entry: exactly the `parts` its header names (a crash may have left stale extra parts). */
export async function journalParts(projectKey: string, seq: number, parts: number): Promise<string[]> {
  const rows = await select<{ payload: string }>('SELECT payload FROM journal WHERE project_key = ? AND seq = ? AND part > 0 AND part <= ? ORDER BY part', projectKey, seq, parts);
  return rows.map((r) => r.payload);
}

/** One payload part. An upsert: a part left by a crash before its header was written is overwritten. */
export async function putJournalPart(projectKey: string, seq: number, part: number, parts: number, payload: string, ms: number): Promise<void> {
  await run(upsertStmt('journal', { project_key: projectKey, seq, part, parts, state: 'part', payload, created_ms: ms }, ['project_key', 'seq', 'part']));
}

/** The commit point: once this row exists, the change is applied in full (now, or by the next lock holder). */
export async function openJournal(projectKey: string, seq: number, parts: number, ms: number): Promise<void> {
  await exec("INSERT INTO journal (project_key, seq, part, parts, state, payload, created_ms) VALUES (?, ?, 0, ?, 'open', '', ?)", projectKey, seq, parts, ms);
}

export async function closeJournal(projectKey: string, seq: number): Promise<void> {
  await exec("UPDATE journal SET state = 'done' WHERE project_key = ? AND seq = ? AND part = 0", projectKey, seq);
  await exec('DELETE FROM journal WHERE project_key = ? AND seq = ? AND part > 0', projectKey, seq);
}

// ---------------------------------------------------------------- tickets

export interface TicketRow {
  issue_key: string;
  issue_id: string | null;
  project_key: string;
  created: string;
  created_ms: number;
  requester_name: string;
  requester_email: string;
  requester_org: string;
  requester_org_ids: string | null;
  requester_account: string | null;
  /**
   * The requester's identity for grouping and the told ledger when it is not the Jira reporter: a demo request's
   * requester email (the agent who loaded the demo reported every one of them). Null for a real request.
   */
  requester_key?: string | null;
  site: string;
  channel: string;
  summary: string;
  description: string;
  seed_id: string | null;
  linked_incident: string | null;
  linked_link_id?: string | null;
  last_reply_ms: number | null;
  ingested_ms: number;
  ingest_seq: number | null;
}

/** Writes the request fields. Never touches linked_incident, last_reply_ms or ingest_seq, which other flows own. */
export async function upsertTicket(t: Omit<TicketRow, 'linked_incident' | 'last_reply_ms' | 'ingest_seq'>): Promise<void> {
  await run(upsertStmt('tickets', { ...t }, ['issue_key']));
}

/** Everything but the description, which callers load bounded (see DESC_*). */
const TICKET_COLS =
  'issue_key, issue_id, project_key, created, created_ms, requester_name, requester_email, requester_org, requester_org_ids, requester_account, requester_key, site, channel, summary, seed_id, linked_incident, last_reply_ms, ingested_ms, ingest_seq';
/** The adjudicator reads 2,000 characters of a description and the reconcile view 200; the queue shows 600. */
export const DESC_ENGINE = 2000;
export const DESC_VIEW = 600;
const withDesc = (n: number) => `${TICKET_COLS}, SUBSTRING(description, 1, ${Math.floor(n)}) AS description`;

export async function getTicket(issueKey: string): Promise<TicketRow | undefined> {
  return (await select<TicketRow>('SELECT * FROM tickets WHERE issue_key = ?', issueKey))[0];
}

export async function getTicketById(issueId: string): Promise<TicketRow | undefined> {
  return (await select<TicketRow>(`SELECT ${withDesc(1)} FROM tickets WHERE issue_id = ?`, issueId))[0];
}

/** Tickets by key with the description cut to `descChars`. */
export async function ticketsByKeys(keys: string[], descChars = DESC_ENGINE): Promise<TicketRow[]> {
  return chunked(keys, (part) => select<TicketRow>(`SELECT ${withDesc(descChars)} FROM tickets WHERE issue_key IN (${marks(part.length)})`, ...part));
}

const PAGE = 500;

/** Tickets created since `sinceMs`, paged by a stable (created_ms, issue_key) cursor. */
export async function ticketsSince(projectKey: string, sinceMs: number, descChars = DESC_VIEW): Promise<TicketRow[]> {
  const out: TicketRow[] = [];
  let cursor: { ms: number; key: string } | null = null;
  for (;;) {
    const page: TicketRow[] = cursor
      ? await select<TicketRow>(
          `SELECT ${withDesc(descChars)} FROM tickets WHERE project_key = ? AND (created_ms > ? OR (created_ms = ? AND issue_key > ?)) ORDER BY created_ms, issue_key LIMIT ${PAGE}`,
          projectKey,
          cursor.ms,
          cursor.ms,
          cursor.key,
        )
      : await select<TicketRow>(`SELECT ${withDesc(descChars)} FROM tickets WHERE project_key = ? AND created_ms >= ? ORDER BY created_ms, issue_key LIMIT ${PAGE}`, projectKey, sinceMs);
    out.push(...page);
    if (page.length < PAGE) return out;
    const last = page[page.length - 1]!;
    cursor = { ms: Number(last.created_ms), key: last.issue_key };
  }
}

/** Requests whose ingest never completed (no ingest number) and were read between the two times. */
export async function stuckIngests(projectKey: string, fromMs: number, toMs: number, maxTries: number, limit: number): Promise<{ issue_key: string }[]> {
  return select<{ issue_key: string }>(
    `SELECT issue_key FROM tickets WHERE project_key = ? AND ingest_seq IS NULL AND ingested_ms >= ? AND ingested_ms <= ? AND ingest_tries < ? ORDER BY ingested_ms LIMIT ${Math.floor(limit)}`,
    projectKey,
    fromMs,
    toMs,
    maxTries,
  );
}

/** Rows stored before issue ids were kept (upgrade backfill). */
export async function ticketsWithoutIssueId(limit: number): Promise<{ issue_key: string }[]> {
  return select(`SELECT issue_key FROM tickets WHERE issue_id IS NULL ORDER BY ingested_ms LIMIT ${Math.floor(limit)}`);
}

export async function setIssueId(issueKey: string, issueId: string): Promise<void> {
  await exec('UPDATE tickets SET issue_id = ? WHERE issue_key = ?', issueId, issueKey);
}

/** A request edited in Jira: its stored text and requester follow (the signature, and so the grouping, stays). */
export async function refreshTicket(
  issueKey: string,
  f: { summary: string; description: string; requester_name: string; requester_email: string; requester_account: string | null; requester_org?: string; requester_org_ids?: string },
): Promise<void> {
  await exec(
    'UPDATE tickets SET summary = ?, description = ?, requester_name = ?, requester_email = ?, requester_account = ?, requester_org = COALESCE(?, requester_org), requester_org_ids = COALESCE(?, requester_org_ids) WHERE issue_key = ?',
    f.summary,
    f.description,
    f.requester_name,
    f.requester_email,
    f.requester_account,
    f.requester_org ?? null,
    f.requester_org_ids ?? null,
    issueKey,
  );
}

export async function deleteSignature(issueKey: string): Promise<void> {
  await exec('DELETE FROM signatures WHERE issue_key = ?', issueKey);
}

export async function noteIngestTry(issueKey: string): Promise<void> {
  await exec('UPDATE tickets SET ingest_tries = ingest_tries + 1 WHERE issue_key = ?', issueKey);
}

/** The incident a request is linked to, and the id of the link Pileup made (null when the link already existed). */
export async function setLinkedIncident(issueKey: string, incidentKey: string, linkId: string | null = null): Promise<void> {
  await exec('UPDATE tickets SET linked_incident = ?, linked_link_id = ? WHERE issue_key = ?', incidentKey, linkId, issueKey);
}

export async function clearLinkedIncident(issueKey: string): Promise<void> {
  await exec('UPDATE tickets SET linked_incident = NULL, linked_link_id = NULL WHERE issue_key = ?', issueKey);
}

/** A requester reply, kept apart from the ticket row (it may arrive first) and only ever moved forward. */
export async function noteReply(issueKey: string, ms: number): Promise<void> {
  await exec('INSERT INTO replies (issue_key, last_ms) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_ms = CASE WHEN last_ms < VALUES(last_ms) THEN VALUES(last_ms) ELSE last_ms END', issueKey, ms);
  await exec('UPDATE tickets SET last_reply_ms = ? WHERE issue_key = ? AND (last_reply_ms IS NULL OR last_reply_ms < ?)', ms, issueKey, ms);
}

export async function lastReply(issueKey: string): Promise<number | null> {
  const r = await select<{ last_ms: number }>('SELECT last_ms FROM replies WHERE issue_key = ?', issueKey);
  return r[0] ? Number(r[0].last_ms) : null;
}

/** A deleted or moved request: its stored copy goes (journal). Delivery history stays, cancelled where unsent. */
export function forgetTicketStmts(issueKey: string): Stmt[] {
  return [
    { q: 'DELETE FROM tickets WHERE issue_key = ?', p: [issueKey] },
    { q: 'DELETE FROM signatures WHERE issue_key = ?', p: [issueKey] },
    { q: 'DELETE FROM verifs WHERE issue_key = ?', p: [issueKey] },
    { q: 'DELETE FROM replies WHERE issue_key = ?', p: [issueKey] },
    { q: "UPDATE updates SET state = 'cancelled', error = 'request deleted or moved' WHERE issue_key = ? AND (state = 'pending' OR (state = 'posting' AND post_started_ms IS NULL))", p: [issueKey] },
  ];
}

// ---------------------------------------------------------------- signatures

export interface SignatureRow {
  issue_key: string;
  project_key: string;
  sig: string | null;
  needs_look: number;
  model: string;
  input_tokens: number;
  output_tokens: number;
  extracted_ms: number;
}

export async function upsertSignature(r: SignatureRow): Promise<void> {
  await run(upsertStmt('signatures', { ...r }, ['issue_key']));
}

export async function signaturesByKeys(keys: string[]): Promise<Pick<SignatureRow, 'issue_key' | 'sig' | 'needs_look'>[]> {
  return chunked(keys, (part) => select<SignatureRow>(`SELECT issue_key, sig, needs_look FROM signatures WHERE issue_key IN (${marks(part.length)})`, ...part));
}

// ---------------------------------------------------------------- clusters

export interface ClusterRow {
  project_key: string;
  cluster_id: string;
  seq_no: number;
  last_activity: number;
  history: string;
  folded_ms: number | null;
  folded_by: string | null;
  incident_key: string | null;
  incident_token: string | null;
  incident_owner: string | null;
  incident_lease: number | null;
  incident_ambiguous_ms: number | null;
  cleared_ms: number | null;
}

export async function clustersActiveSince(projectKey: string, sinceMs: number): Promise<ClusterRow[]> {
  return select<ClusterRow>('SELECT * FROM clusters WHERE project_key = ? AND last_activity >= ? ORDER BY seq_no', projectKey, sinceMs);
}

export async function clustersByIds(projectKey: string, ids: string[]): Promise<ClusterRow[]> {
  if (!ids.length) return [];
  return chunked(ids, (part) => select<ClusterRow>(`SELECT * FROM clusters WHERE project_key = ? AND cluster_id IN (${marks(part.length)}) ORDER BY seq_no`, projectKey, ...part));
}

export async function getCluster(projectKey: string, id: string): Promise<ClusterRow | undefined> {
  return (await clustersByIds(projectKey, [id]))[0];
}

/** Writes the engine's columns only; the agent's columns (fold, incident) are left as they are. */
export const upsertClusterEngineStmt = (r: Pick<ClusterRow, 'project_key' | 'cluster_id' | 'seq_no' | 'last_activity' | 'history'>): Stmt => upsertStmt('clusters', { ...r }, ['project_key', 'cluster_id']);

export const deleteClusterStmt = (projectKey: string, id: string): Stmt => ({ q: 'DELETE FROM clusters WHERE project_key = ? AND cluster_id = ?', p: [projectKey, id] });

/** Folds (or unfolds, ms = null) a pile; `incidentKey` undefined leaves the incident as it is. Journal. */
export function setFoldedStmt(projectKey: string, id: string, ms: number | null, by: string | null, incidentKey?: string | null): Stmt {
  if (incidentKey !== undefined) {
    return { q: 'UPDATE clusters SET folded_ms = ?, folded_by = ?, incident_key = ?, cleared_ms = NULL WHERE project_key = ? AND cluster_id = ?', p: [ms, by, incidentKey, projectKey, id] };
  }
  return { q: 'UPDATE clusters SET folded_ms = ?, folded_by = ?, cleared_ms = NULL WHERE project_key = ? AND cluster_id = ?', p: [ms, by, projectKey, id] };
}

export const setClearedStmt = (projectKey: string, id: string, ms: number | null): Stmt => ({ q: 'UPDATE clusters SET cleared_ms = ? WHERE project_key = ? AND cluster_id = ?', p: [ms, projectKey, id] });

/**
 * Claims the right to create a pile's parent incident: one owner at a time, with a lease, and a token fixed on the
 * first claim. Returns the row after the claim when this owner holds it.
 */
export async function claimIncident(projectKey: string, id: string, owner: string, token: string, nowMs: number, leaseMs: number): Promise<ClusterRow | null> {
  const n = await exec(
    'UPDATE clusters SET incident_owner = ?, incident_lease = ?, incident_token = COALESCE(incident_token, ?) WHERE project_key = ? AND cluster_id = ? AND incident_key IS NULL AND (incident_owner IS NULL OR incident_lease IS NULL OR incident_lease < ?)',
    owner,
    nowMs + leaseMs,
    token,
    projectKey,
    id,
    nowMs,
  );
  if (n !== 1) return null;
  const c = await getCluster(projectKey, id);
  return c?.incident_owner === owner ? c : null;
}

/** Records the incident, fenced by the owner. Returns false when the claim was lost. */
export async function setIncidentKeyOwned(projectKey: string, id: string, owner: string, key: string): Promise<boolean> {
  return (
    (await exec(
      'UPDATE clusters SET incident_key = ?, incident_owner = NULL, incident_lease = NULL, incident_ambiguous_ms = NULL WHERE project_key = ? AND cluster_id = ? AND incident_owner = ?',
      key,
      projectKey,
      id,
      owner,
    )) === 1
  );
}

/** Marks a create as in flight before the POST, so a crash after it leaves a create to search for, not to repeat. */
export async function markIncidentCreating(projectKey: string, id: string, owner: string, ms: number): Promise<boolean> {
  return (await exec('UPDATE clusters SET incident_ambiguous_ms = ? WHERE project_key = ? AND cluster_id = ? AND incident_owner = ?', ms, projectKey, id, owner)) === 1;
}

export async function clearIncidentIntent(projectKey: string, id: string): Promise<void> {
  await exec('UPDATE clusters SET incident_ambiguous_ms = NULL WHERE project_key = ? AND cluster_id = ? AND incident_key IS NULL', projectKey, id);
}

/** Releases the claim; `ambiguousMs` records a create whose outcome is unknown (searched for before any retry). */
export async function releaseIncident(projectKey: string, id: string, owner: string, ambiguousMs: number | null): Promise<void> {
  await exec(
    'UPDATE clusters SET incident_owner = NULL, incident_lease = NULL, incident_ambiguous_ms = COALESCE(?, incident_ambiguous_ms) WHERE project_key = ? AND cluster_id = ? AND incident_owner = ?',
    ambiguousMs,
    projectKey,
    id,
    owner,
  );
}

export async function isIncidentIssue(issueKey: string): Promise<boolean> {
  return (await select<{ cluster_id: string }>('SELECT cluster_id FROM clusters WHERE incident_key = ?', issueKey)).length > 0;
}

// ---------------------------------------------------------------- memberships

export interface MembershipRow {
  issue_key: string;
  project_key: string;
  cluster_id: string;
  position: number;
}

export async function membershipsOfClusters(projectKey: string, ids: string[]): Promise<MembershipRow[]> {
  return chunked(ids, (part) =>
    select<MembershipRow>(`SELECT * FROM memberships WHERE project_key = ? AND cluster_id IN (${marks(part.length)}) ORDER BY cluster_id, position`, projectKey, ...part),
  );
}

export async function membershipsByKeys(keys: string[]): Promise<MembershipRow[]> {
  return chunked(keys, (part) => select<MembershipRow>(`SELECT * FROM memberships WHERE issue_key IN (${marks(part.length)})`, ...part));
}

export async function membershipOf(issueKey: string): Promise<MembershipRow | undefined> {
  return (await select<MembershipRow>('SELECT * FROM memberships WHERE issue_key = ?', issueKey))[0];
}

/**
 * A requester's identity in SQL, the same as view.requesterId: the demo key, else the Jira account, else the email,
 * else the request itself. It decides who has been told, so it also decides who counts as another person.
 */
const requesterIdSql = (t: string) => `LOWER(COALESCE(NULLIF(${t}.requester_key, ''), NULLIF(${t}.requester_account, ''), NULLIF(${t}.requester_email, ''), ${t}.issue_key))`;

/**
 * How many other people have a request in the same pile as `issueKey`: distinct requesters, the request's own
 * requester left out. One row back (a count), whatever the pile's size; only the number ever leaves.
 */
export async function otherRequesters(projectKey: string, clusterId: string, issueKey: string): Promise<number> {
  const rows = await select<{ n: number | string | null }>(
    `SELECT COUNT(DISTINCT ${requesterIdSql('t')}) AS n FROM memberships m JOIN tickets t ON t.issue_key = m.issue_key JOIN tickets me ON me.issue_key = ? WHERE m.project_key = ? AND m.cluster_id = ? AND ${requesterIdSql('t')} <> ${requesterIdSql('me')}`,
    issueKey,
    projectKey,
    clusterId,
  );
  return Number(rows[0]?.n ?? 0) || 0;
}

export const upsertMembershipStmt = (r: MembershipRow): Stmt => upsertStmt('memberships', { ...r }, ['issue_key']);
export const deleteMembershipStmt = (issueKey: string): Stmt => ({ q: 'DELETE FROM memberships WHERE issue_key = ?', p: [issueKey] });

/**
 * A request left a pile: its unsent deliveries for that pile are cancelled and its verification there is dropped
 * (journal, with the membership change).
 */
export function leftPileStmts(issueKey: string, clusterId: string): Stmt[] {
  return [
    // Pending, or claimed but not yet posting: a sender that has not started its POST finds the row cancelled.
    { q: "UPDATE updates SET state = 'cancelled', error = 'left the pile' WHERE issue_key = ? AND cluster_id = ? AND (state = 'pending' OR (state = 'posting' AND post_started_ms IS NULL))", p: [issueKey, clusterId] },
    { q: 'DELETE FROM verifs WHERE issue_key = ? AND cluster_id = ?', p: [issueKey, clusterId] },
  ];
}

// ---------------------------------------------------------------- decisions

export type DecisionKind = 'engine' | 'fold' | 'pull_out';

export interface DecisionRow {
  id: string;
  project_key: string;
  kind: DecisionKind;
  issue_key: string | null;
  cluster_id: string | null;
  actor_id: string | null;
  payload: string;
  created_ms: number;
  undone_ms: number | null;
}

export const engineDecisionId = (issueKey: string) => `engine:${issueKey}`;

export async function engineDecisions(keys: string[]): Promise<DecisionRow[]> {
  const ids = keys.map(engineDecisionId);
  return chunked(ids, (part) => select<DecisionRow>(`SELECT * FROM decisions WHERE id IN (${marks(part.length)})`, ...part));
}

export const upsertDecisionStmt = (r: DecisionRow): Stmt => upsertStmt('decisions', { ...r }, ['id']);
export const deleteDecisionStmt = (id: string): Stmt => ({ q: 'DELETE FROM decisions WHERE id = ?', p: [id] });
export const markUndoneStmt = (id: string, ms: number): Stmt => ({ q: 'UPDATE decisions SET undone_ms = ? WHERE id = ? AND undone_ms IS NULL', p: [ms, id] });

export async function getDecision(id: string): Promise<DecisionRow | undefined> {
  return (await select<DecisionRow>('SELECT * FROM decisions WHERE id = ?', id))[0];
}

/** The latest fold of a pile that is not undone. */
export async function latestFold(projectKey: string, clusterId: string): Promise<DecisionRow | undefined> {
  return (
    await select<DecisionRow>(
      "SELECT * FROM decisions WHERE project_key = ? AND kind = 'fold' AND cluster_id = ? AND undone_ms IS NULL ORDER BY created_ms DESC LIMIT 1",
      projectKey,
      clusterId,
    )
  )[0];
}

// ---------------------------------------------------------------- proposals

export type ProposalStatus = 'applied' | 'rejected' | 'pending' | 'accepted' | 'declined';

export interface ProposalRow {
  id: string;
  project_key: string;
  pass: number;
  source: 'reconcile' | 'rovo';
  op: string;
  payload: string;
  status: ProposalStatus;
  warnings: string;
  detail: string | null;
  created_ms: number;
  decided_ms: number | null;
  decided_by: string | null;
  /** What the piles looked like when it was proposed: { tickets: {id: cluster}, clusters: {id: fingerprint} }. */
  expect: string | null;
}

/** Idempotent: a replayed pass writes the same rows. */
export const putProposalStmt = (r: ProposalRow): Stmt => upsertStmt('proposals', { ...r }, ['id']);

export async function insertProposal(r: ProposalRow): Promise<void> {
  await run(putProposalStmt(r));
}

export async function getProposal(id: string): Promise<ProposalRow | undefined> {
  return (await select<ProposalRow>('SELECT * FROM proposals WHERE id = ?', id))[0];
}

export async function proposalsByStatus(projectKey: string, status: ProposalStatus): Promise<ProposalRow[]> {
  return select<ProposalRow>('SELECT * FROM proposals WHERE project_key = ? AND status = ? ORDER BY created_ms LIMIT 500', projectKey, status);
}

export const setProposalWarningsStmt = (id: string, warnings: string[]): Stmt => ({ q: 'UPDATE proposals SET warnings = ? WHERE id = ?', p: [JSON.stringify(warnings), id] });

/** Journal form of a decision taken under the engine lock (after checking it is still pending). */
export const decideProposalStmt = (id: string, status: ProposalStatus, ms: number, by: string | null, detail?: string | null): Stmt => ({
  q: 'UPDATE proposals SET status = ?, decided_ms = ?, decided_by = ?, detail = COALESCE(?, detail) WHERE id = ?',
  p: [status, ms, by, detail ?? null, id],
});

// ---------------------------------------------------------------- passes

export type PassState = 'llm' | 'proposed' | 'done' | 'failed';

export interface PassRow {
  project_key: string;
  pass: number;
  state: PassState;
  now_ms: number;
  watermark: number;
  proposals: string | null;
  problems: string | null;
  error: string | null;
  created_ms: number;
  updated_ms: number;
}

export const putPassStmt = (r: PassRow): Stmt => upsertStmt('passes', { ...r }, ['project_key', 'pass']);

export async function putPass(r: PassRow): Promise<void> {
  await run(putPassStmt(r));
}

export async function getPass(projectKey: string, pass: number): Promise<PassRow | undefined> {
  return (await select<PassRow>('SELECT * FROM passes WHERE project_key = ? AND pass = ?', projectKey, pass))[0];
}

// ---------------------------------------------------------------- send plans and deliveries

export type PlanState = 'queued' | 'sending' | 'done' | 'failed';

export interface PlanRecipient {
  issueKey: string;
  lang: string;
  requester: string;
}

export interface PlanRow {
  send_id: string;
  project_key: string;
  cluster_id: string;
  n: number;
  /** JSON Record<Lang, string>: the approved text, immutable. */
  bodies: string;
  /** JSON PlanRecipient[]: who is written to, fixed when the agent sent it. */
  recipients: string;
  /** JSON string[]: requests linked to the incident (every member the agent could link). */
  link_keys: string;
  actor_id: string | null;
  state: PlanState;
  error: string | null;
  incident_key: string | null;
  created_ms: number;
  updated_ms: number;
  /** The approved incident title (round 3); older plans have none. */
  title?: string | null;
  /** JSON Record<issueKey, 'linked' | 'left' | error text>: each link's outcome, so a failure is final, not retried forever. */
  link_results?: string | null;
}

export async function setLinkResults(sendId: string, results: Record<string, string>): Promise<void> {
  await exec('UPDATE send_plans SET link_results = ? WHERE send_id = ?', JSON.stringify(results), sendId);
}

/** The plan is one row, so it exists whole or not at all. Never overwritten. */
export const insertPlanStmt = (r: PlanRow): Stmt => ({
  q: `INSERT INTO send_plans (send_id, project_key, cluster_id, n, bodies, recipients, link_keys, actor_id, state, error, incident_key, created_ms, updated_ms, title) VALUES (${marks(14)}) ON DUPLICATE KEY UPDATE send_id = send_id`,
  p: [r.send_id, r.project_key, r.cluster_id, r.n, r.bodies, r.recipients, r.link_keys, r.actor_id, r.state, r.error, r.incident_key, r.created_ms, r.updated_ms, r.title ?? null],
});

export async function getPlan(sendId: string): Promise<PlanRow | undefined> {
  return (await select<PlanRow>('SELECT * FROM send_plans WHERE send_id = ?', sendId))[0];
}

/** Plans of one pile, without their bodies and recipient lists. */
export async function plansOfCluster(projectKey: string, clusterId: string): Promise<Pick<PlanRow, 'send_id' | 'n' | 'state' | 'created_ms'>[]> {
  return select('SELECT send_id, n, state, created_ms FROM send_plans WHERE project_key = ? AND cluster_id = ? ORDER BY n', projectKey, clusterId);
}

/** Which of these piles have a send plan (any state). */
export async function clustersWithPlans(projectKey: string, ids: string[]): Promise<Set<string>> {
  const rows = await chunked(ids, (part) => select<{ cluster_id: string }>(`SELECT DISTINCT cluster_id FROM send_plans WHERE project_key = ? AND cluster_id IN (${marks(part.length)})`, projectKey, ...part));
  return new Set(rows.map((r) => r.cluster_id));
}

export async function unfinishedPlans(olderThanMs: number): Promise<{ send_id: string }[]> {
  return select("SELECT send_id FROM send_plans WHERE state IN ('queued', 'sending') AND updated_ms < ? ORDER BY updated_ms LIMIT 20", olderThanMs);
}

export async function setPlanState(sendId: string, state: PlanState, ms: number, error?: string | null, incidentKey?: string | null): Promise<void> {
  await exec(
    "UPDATE send_plans SET state = ?, updated_ms = ?, error = COALESCE(?, error), incident_key = COALESCE(?, incident_key) WHERE send_id = ? AND state NOT IN ('done', 'failed')",
    state,
    ms,
    error ?? null,
    incidentKey ?? null,
    sendId,
  );
}

/**
 * unknown: a POST may have reached Jira and could not be confirmed either way. Terminal, and it counts as told for
 * later updates, so no replacement message goes to that requester; an agent checks the request.
 */
export type DeliveryState = 'pending' | 'posting' | 'posted' | 'cancelled' | 'failed' | 'unknown';

export interface UpdateRow {
  update_id: string;
  issue_key: string;
  project_key: string;
  cluster_id: string;
  n: number;
  lang: string;
  /** The requester's identity (account id, else email); the column name predates account ids. */
  requester_email: string;
  body: string;
  state: DeliveryState;
  attempts: number;
  comment_id: string | null;
  actor_id: string | null;
  created_ms: number;
  posted_ms: number | null;
  owner: string | null;
  lease_until: number | null;
  ref: string | null;
  post_started_ms: number | null;
  error: string | null;
}

/** The columns the views use: no bodies. */
export type UpdateSummary = Pick<UpdateRow, 'update_id' | 'issue_key' | 'cluster_id' | 'n' | 'lang' | 'requester_email' | 'state' | 'posted_ms'>;
const SUMMARY_COLS = 'update_id, issue_key, cluster_id, n, lang, requester_email, state, posted_ms';

export async function updatesOfClusters(projectKey: string, ids: string[]): Promise<UpdateSummary[]> {
  return chunked(ids, (part) => select<UpdateSummary>(`SELECT ${SUMMARY_COLS} FROM updates WHERE project_key = ? AND cluster_id IN (${marks(part.length)}) ORDER BY n, issue_key`, projectKey, ...part));
}

export async function updatesOfIssue(issueKey: string): Promise<UpdateSummary[]> {
  return select<UpdateSummary>(`SELECT ${SUMMARY_COLS} FROM updates WHERE issue_key = ? ORDER BY n`, issueKey);
}

export async function deliveryCounts(sendId: string): Promise<{ issue_key: string; state: DeliveryState; error: string | null }[]> {
  return select('SELECT issue_key, state, error FROM updates WHERE update_id = ?', sendId);
}

/** Deliveries of a send still to do, a bounded batch, with their bodies. */
export async function openDeliveries(sendId: string, limit: number): Promise<UpdateRow[]> {
  return select<UpdateRow>(`SELECT * FROM updates WHERE update_id = ? AND state IN ('pending', 'posting') ORDER BY issue_key LIMIT ${Math.floor(limit)}`, sendId);
}

/** Inserts a delivery row unless one exists for (update, request). */
export async function insertDeliveryIfAbsent(r: Omit<UpdateRow, 'owner' | 'lease_until' | 'post_started_ms' | 'error'>): Promise<void> {
  await exec(
    `INSERT INTO updates (update_id, issue_key, project_key, cluster_id, n, lang, requester_email, body, state, attempts, comment_id, actor_id, created_ms, posted_ms, ref) VALUES (${marks(15)}) ON DUPLICATE KEY UPDATE update_id = update_id`,
    r.update_id,
    r.issue_key,
    r.project_key,
    r.cluster_id,
    r.n,
    r.lang,
    r.requester_email,
    r.body,
    r.state,
    r.attempts,
    r.comment_id,
    r.actor_id,
    r.created_ms,
    r.posted_ms,
    r.ref,
  );
}

/**
 * Claims a delivery for one owner until `leaseUntil`: a pending row of a request still in the pile, or any posting
 * row whose lease ran out (its owner died; the new owner reconciles it, member or not). Exactly one caller wins.
 */
export async function claimDelivery(updateId: string, issueKey: string, owner: string, nowMs: number, leaseUntil: number): Promise<boolean> {
  const n = await exec(
    "UPDATE updates SET state = 'posting', owner = ?, lease_until = ?, attempts = attempts + 1 WHERE update_id = ? AND issue_key = ? AND ((state = 'pending' AND EXISTS (SELECT 1 FROM memberships m WHERE m.issue_key = updates.issue_key AND m.cluster_id = updates.cluster_id)) OR (state = 'posting' AND (lease_until IS NULL OR lease_until < ?)))",
    owner,
    leaseUntil,
    updateId,
    issueKey,
    nowMs,
  );
  return n === 1;
}

/**
 * The one step that lets a POST go out: fenced by the owner, the row still `posting` (a pull-out cancels it), and the
 * request still in the pile, all in one statement, so a removal either wins (no POST) or loses (the POST is in
 * flight, and the pull-out reports it). The lease is renewed, so the row always changes (MySQL counts changed rows).
 * After this, a retry must search before posting.
 */
export async function markPostStarted(updateId: string, issueKey: string, owner: string, ms: number, leaseUntil: number): Promise<boolean> {
  return (
    (await exec(
      "UPDATE updates SET post_started_ms = COALESCE(post_started_ms, ?), lease_until = ? WHERE update_id = ? AND issue_key = ? AND owner = ? AND state = 'posting' AND EXISTS (SELECT 1 FROM memberships m WHERE m.issue_key = updates.issue_key AND m.cluster_id = updates.cluster_id)",
      ms,
      leaseUntil,
      updateId,
      issueKey,
      owner,
    )) === 1
  );
}

/** Requests whose POST is in flight for a pile (pull-out reports these: their update may still arrive). */
export async function inFlight(issueKey: string, clusterId: string): Promise<number> {
  const r = await select<{ n: number }>("SELECT COUNT(*) AS n FROM updates WHERE issue_key = ? AND cluster_id = ? AND state = 'posting' AND post_started_ms IS NOT NULL", issueKey, clusterId);
  return Number(r[0]?.n ?? 0);
}

export async function markPosted(updateId: string, issueKey: string, owner: string, commentId: string, ms: number): Promise<boolean> {
  return (
    (await exec(
      "UPDATE updates SET state = 'posted', comment_id = ?, posted_ms = ?, owner = NULL, lease_until = NULL, error = NULL WHERE update_id = ? AND issue_key = ? AND owner = ? AND state = 'posting'",
      commentId,
      ms,
      updateId,
      issueKey,
      owner,
    )) === 1
  );
}

export async function getDelivery(updateId: string, issueKey: string): Promise<UpdateRow | undefined> {
  return (await select<UpdateRow>('SELECT * FROM updates WHERE update_id = ? AND issue_key = ?', updateId, issueKey))[0];
}

/** The comment a POST created (or a search found), kept before its visibility is confirmed. Fenced by the owner. */
export async function setDeliveryComment(updateId: string, issueKey: string, owner: string, commentId: string): Promise<void> {
  await exec("UPDATE updates SET comment_id = ? WHERE update_id = ? AND issue_key = ? AND owner = ? AND state = 'posting'", commentId, updateId, issueKey, owner);
}

/** Ends a delivery without posting (cancelled: no longer wanted; failed: cannot be done or confirmed). */
export async function endDelivery(updateId: string, issueKey: string, owner: string, state: 'cancelled' | 'failed' | 'unknown', error: string): Promise<void> {
  await exec("UPDATE updates SET state = ?, error = ?, owner = NULL, lease_until = NULL WHERE update_id = ? AND issue_key = ? AND owner = ? AND state = 'posting'", state, error.slice(0, 500), updateId, issueKey, owner);
}

/** Gives the delivery back for a later attempt (lease ends now), keeping post_started_ms if a POST may have gone. */
export async function releaseDelivery(updateId: string, issueKey: string, owner: string, error: string): Promise<void> {
  await exec("UPDATE updates SET lease_until = 0, owner = NULL, error = ? WHERE update_id = ? AND issue_key = ? AND owner = ? AND state = 'posting'", error.slice(0, 500), updateId, issueKey, owner);
}

/** A pending delivery of a request that left the pile (its claim failed on membership): cancelled. */
export async function cancelIfNotMember(updateId: string, issueKey: string): Promise<void> {
  await exec(
    "UPDATE updates SET state = 'cancelled', error = 'left the pile' WHERE update_id = ? AND issue_key = ? AND state = 'pending' AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.issue_key = updates.issue_key AND m.cluster_id = updates.cluster_id)",
    updateId,
    issueKey,
  );
}

// ---------------------------------------------------------------- verifications (per incident and request)

export interface VerifRow {
  project_key: string;
  cluster_id: string;
  issue_key: string;
  verified: number;
  actor_id: string | null;
  at_ms: number;
  source: 'agent' | 'customer';
}

export const putVerifStmt = (r: VerifRow): Stmt => upsertStmt('verifs', { ...r }, ['project_key', 'cluster_id', 'issue_key']);

export async function verifsOfClusters(projectKey: string, ids: string[]): Promise<VerifRow[]> {
  return chunked(ids, (part) => select<VerifRow>(`SELECT * FROM verifs WHERE project_key = ? AND cluster_id IN (${marks(part.length)})`, projectKey, ...part));
}

// ---------------------------------------------------------------- kv

export async function verifOf(projectKey: string, clusterId: string, issueKey: string): Promise<VerifRow | undefined> {
  return (await select<VerifRow>('SELECT * FROM verifs WHERE project_key = ? AND cluster_id = ? AND issue_key = ?', projectKey, clusterId, issueKey))[0];
}

export async function getKv(k: string): Promise<string | null> {
  return (await select<{ v: string }>('SELECT v FROM kv WHERE k = ?', k))[0]?.v ?? null;
}

export const putKvStmt = (k: string, v: string): Stmt => ({ q: 'INSERT INTO kv (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', p: [k, v.slice(0, 255)] });

export async function putKv(k: string, v: string): Promise<void> {
  await exec('INSERT INTO kv (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', k, v);
}

// ---------------------------------------------------------------- demo load

export interface DemoLoadRow {
  project_key: string;
  anchor_ms: number;
  desk_id: string | null;
  request_type_id: string | null;
  lock_owner: string | null;
  lock_until: number | null;
  started_by: string | null;
  started_ms: number;
}

export async function getDemoLoad(projectKey: string): Promise<DemoLoadRow | undefined> {
  return (await select<DemoLoadRow>('SELECT * FROM demo_loads WHERE project_key = ?', projectKey))[0];
}

/** Starts the project's demo load once: a second start (concurrent or later) keeps the first anchor. */
export async function startDemoLoad(projectKey: string, anchorMs: number, by: string | null, atMs: number): Promise<void> {
  await exec(
    'INSERT INTO demo_loads (project_key, anchor_ms, started_by, started_ms) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE project_key = project_key',
    projectKey,
    anchorMs,
    by,
    atMs,
  );
}

export async function setDemoTarget(projectKey: string, deskId: string, requestTypeId: string): Promise<void> {
  await exec('UPDATE demo_loads SET desk_id = ?, request_type_id = ? WHERE project_key = ?', deskId, requestTypeId, projectKey);
}

/** Lease lock serializing the demo load of one project. */
export async function claimDemoLock(projectKey: string, owner: string, nowMs: number, leaseMs: number): Promise<boolean> {
  const n = await exec(
    'UPDATE demo_loads SET lock_owner = ?, lock_until = ? WHERE project_key = ? AND (lock_owner IS NULL OR lock_until IS NULL OR lock_until < ?)',
    owner,
    nowMs + leaseMs,
    projectKey,
    nowMs,
  );
  return n === 1;
}

export async function releaseDemoLock(projectKey: string, owner: string): Promise<void> {
  await exec('UPDATE demo_loads SET lock_owner = NULL, lock_until = NULL WHERE project_key = ? AND lock_owner = ?', projectKey, owner);
}

export interface DemoRequestRow {
  project_key: string;
  seed_id: string;
  /** Null from the create attempt until its key is known. */
  issue_key: string | null;
  created: string;
  site: string;
  channel: string;
  requester_name: string;
  requester_email: string;
  requester_org: string;
  actor_id: string | null;
  attempt_ms: number;
}

export async function demoRequests(projectKey: string): Promise<DemoRequestRow[]> {
  return select<DemoRequestRow>('SELECT * FROM demo_requests WHERE project_key = ?', projectKey);
}

export async function demoRequestByKey(issueKey: string): Promise<DemoRequestRow | undefined> {
  return (await select<DemoRequestRow>('SELECT * FROM demo_requests WHERE issue_key = ?', issueKey))[0];
}

export async function demoLoadedCount(projectKey: string): Promise<number> {
  const r = await select<{ n: number }>('SELECT COUNT(*) AS n FROM demo_requests WHERE project_key = ? AND issue_key IS NOT NULL', projectKey);
  return Number(r[0]?.n ?? 0);
}

/** Whether a demo request of the project is being created, its key not yet known (ingest waits for it). */
export async function demoCreatePending(projectKey: string): Promise<boolean> {
  return (await select<{ seed_id: string }>('SELECT seed_id FROM demo_requests WHERE project_key = ? AND issue_key IS NULL LIMIT 1', projectKey)).length > 0;
}

/** Records the intent to create one demo request, before its POST. A repeated attempt only moves its time. */
export async function putDemoIntent(r: Omit<DemoRequestRow, 'issue_key'>): Promise<void> {
  await exec(
    `INSERT INTO demo_requests (project_key, seed_id, issue_key, created, site, channel, requester_name, requester_email, requester_org, actor_id, attempt_ms) VALUES (${marks(11)}) ON DUPLICATE KEY UPDATE actor_id = VALUES(actor_id), attempt_ms = VALUES(attempt_ms)`,
    r.project_key,
    r.seed_id,
    null,
    r.created,
    r.site,
    r.channel,
    r.requester_name,
    r.requester_email,
    r.requester_org,
    r.actor_id,
    r.attempt_ms,
  );
}

export async function setDemoKey(projectKey: string, seedId: string, issueKey: string): Promise<void> {
  await exec('UPDATE demo_requests SET issue_key = ? WHERE project_key = ? AND seed_id = ? AND issue_key IS NULL', issueKey, projectKey, seedId);
}

/** Whether the project's demo load created every request, ingest stored them all, and none was stored at or after `quietSinceMs`. */
export async function demoReadAndQuiet(projectKey: string, total: number, quietSinceMs: number): Promise<boolean> {
  const r = await select<{ made: number; seen: number; last_ms: number | null }>(
    'SELECT COUNT(d.issue_key) AS made, COUNT(t.issue_key) AS seen, MAX(t.ingested_ms) AS last_ms FROM demo_requests d LEFT JOIN tickets t ON t.issue_key = d.issue_key WHERE d.project_key = ?',
    projectKey,
  );
  const x = r[0];
  return Number(x?.made ?? 0) === total && Number(x?.seen ?? 0) === total && x?.last_ms !== null && x?.last_ms !== undefined && Number(x.last_ms) < quietSinceMs;
}

/** Demo requests created before `beforeMs` that ingest has not stored yet (their queued ingest was lost). */
export async function demoNotIngested(beforeMs: number, limit: number): Promise<{ project_key: string; issue_key: string }[]> {
  return select<{ project_key: string; issue_key: string }>(
    `SELECT d.project_key, d.issue_key FROM demo_requests d LEFT JOIN tickets t ON t.issue_key = d.issue_key WHERE d.issue_key IS NOT NULL AND t.issue_key IS NULL AND d.attempt_ms < ? ORDER BY d.attempt_ms LIMIT ${Math.max(1, Math.floor(limit))}`,
    beforeMs,
  );
}

/** An attempt Jira refused outright (nothing was created): its intent goes. */
export async function dropDemoIntent(projectKey: string, seedId: string): Promise<void> {
  await exec('DELETE FROM demo_requests WHERE project_key = ? AND seed_id = ? AND issue_key IS NULL', projectKey, seedId);
}

// ---------------------------------------------------------------- AI spend

export async function spentNanoUsd(day: string): Promise<number> {
  const r = await select<{ nano_usd: number }>('SELECT nano_usd FROM ai_spend WHERE day = ?', day);
  return Number(r[0]?.nano_usd ?? 0);
}

export async function addSpend(day: string, nanoUsd: number, inputTokens: number, outputTokens: number): Promise<void> {
  await exec(
    'INSERT INTO ai_spend (day, nano_usd, input_tokens, output_tokens, calls) VALUES (?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE nano_usd = nano_usd + VALUES(nano_usd), input_tokens = input_tokens + VALUES(input_tokens), output_tokens = output_tokens + VALUES(output_tokens), calls = calls + 1',
    day,
    Math.ceil(nanoUsd),
    inputTokens,
    outputTokens,
  );
}
