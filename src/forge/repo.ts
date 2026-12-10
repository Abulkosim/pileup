// Repository layer: every SQL statement the app runs lives here. Table and column names are constants in this file;
// every value is a bound parameter.
import { exec, marks, select } from './db';

const CHUNK = 200;

async function chunked<T>(keys: string[], f: (part: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < keys.length; i += CHUNK) out.push(...(await f(keys.slice(i, i + CHUNK))));
  return out;
}

/** INSERT ... ON DUPLICATE KEY UPDATE for every non-key column (MySQL/TiDB upsert). */
async function upsert(table: string, row: Record<string, unknown>, keyCols: string[]): Promise<void> {
  const cols = Object.keys(row);
  const set = cols.filter((c) => !keyCols.includes(c));
  const q = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${marks(cols.length)}) ON DUPLICATE KEY UPDATE ${set.map((c) => `${c} = VALUES(${c})`).join(', ')}`;
  await exec(q, ...cols.map((c) => row[c] ?? null));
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

export async function setMetaSeq(projectKey: string, seq: number): Promise<void> {
  await exec('UPDATE engine_meta SET seq = ? WHERE project_key = ?', seq, projectKey);
}

export async function noteTicketIngested(projectKey: string, createdMs: number): Promise<void> {
  await exec(
    'UPDATE engine_meta SET tickets_since_pass = tickets_since_pass + 1, first_ticket_ms = CASE WHEN first_ticket_ms IS NULL OR first_ticket_ms > ? THEN ? ELSE first_ticket_ms END WHERE project_key = ?',
    createdMs,
    createdMs,
    projectKey,
  );
}

export async function notePassRequested(projectKey: string, ms: number): Promise<void> {
  await exec('UPDATE engine_meta SET pass_requested_ms = ? WHERE project_key = ?', ms, projectKey);
}

/** Records a finished pass. Tickets that arrived while the pass ran stay counted. */
export async function notePassDone(projectKey: string, pass: number, atMs: number, ticketsSeen: number): Promise<void> {
  await exec(
    'UPDATE engine_meta SET pass_count = ?, last_pass_ms = ?, tickets_since_pass = CASE WHEN tickets_since_pass > ? THEN tickets_since_pass - ? ELSE 0 END WHERE project_key = ?',
    pass,
    atMs,
    ticketsSeen,
    ticketsSeen,
    projectKey,
  );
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

// ---------------------------------------------------------------- tickets

export interface TicketRow {
  issue_key: string;
  project_key: string;
  created: string;
  created_ms: number;
  requester_name: string;
  requester_email: string;
  requester_org: string;
  requester_account: string | null;
  site: string;
  channel: string;
  summary: string;
  description: string;
  seed_id: string | null;
  linked_incident: string | null;
  last_reply_ms: number | null;
  ingested_ms: number;
}

/** Writes the request fields. Never touches linked_incident or last_reply_ms, which other flows own. */
export async function upsertTicket(t: Omit<TicketRow, 'linked_incident' | 'last_reply_ms'>): Promise<void> {
  await upsert('tickets', { ...t }, ['issue_key']);
}

export async function getTicket(issueKey: string): Promise<TicketRow | undefined> {
  return (await select<TicketRow>('SELECT * FROM tickets WHERE issue_key = ?', issueKey))[0];
}

export async function ticketsByKeys(keys: string[]): Promise<TicketRow[]> {
  return chunked(keys, (part) => select<TicketRow>(`SELECT * FROM tickets WHERE issue_key IN (${marks(part.length)})`, ...part));
}

export async function ticketsSince(projectKey: string, sinceMs: number): Promise<TicketRow[]> {
  return select<TicketRow>('SELECT * FROM tickets WHERE project_key = ? AND created_ms >= ? ORDER BY created_ms, issue_key', projectKey, sinceMs);
}

export async function firstTicket(projectKey: string): Promise<TicketRow | undefined> {
  return (await select<TicketRow>('SELECT * FROM tickets WHERE project_key = ? ORDER BY created_ms LIMIT 1', projectKey))[0];
}

export async function countTickets(projectKey: string): Promise<number> {
  const r = await select<{ n: number }>('SELECT COUNT(*) AS n FROM tickets WHERE project_key = ?', projectKey);
  return Number(r[0]?.n ?? 0);
}

export async function setLinkedIncident(issueKey: string, incidentKey: string): Promise<void> {
  await exec('UPDATE tickets SET linked_incident = ? WHERE issue_key = ?', incidentKey, issueKey);
}

export async function setLastReply(issueKey: string, ms: number): Promise<void> {
  await exec('UPDATE tickets SET last_reply_ms = ? WHERE issue_key = ?', ms, issueKey);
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
  await upsert('signatures', { ...r }, ['issue_key']);
}

export async function signaturesByKeys(keys: string[]): Promise<SignatureRow[]> {
  return chunked(keys, (part) => select<SignatureRow>(`SELECT * FROM signatures WHERE issue_key IN (${marks(part.length)})`, ...part));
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
export async function upsertClusterEngine(r: Pick<ClusterRow, 'project_key' | 'cluster_id' | 'seq_no' | 'last_activity' | 'history'>): Promise<void> {
  await upsert('clusters', { ...r }, ['project_key', 'cluster_id']);
}

export async function deleteCluster(projectKey: string, id: string): Promise<void> {
  await exec('DELETE FROM clusters WHERE project_key = ? AND cluster_id = ?', projectKey, id);
}

export async function setFolded(projectKey: string, id: string, ms: number | null, by: string | null, incidentKey?: string | null): Promise<number> {
  if (incidentKey !== undefined) {
    return exec('UPDATE clusters SET folded_ms = ?, folded_by = ?, incident_key = ? WHERE project_key = ? AND cluster_id = ?', ms, by, incidentKey, projectKey, id);
  }
  return exec('UPDATE clusters SET folded_ms = ?, folded_by = ? WHERE project_key = ? AND cluster_id = ?', ms, by, projectKey, id);
}

export async function setIncidentToken(projectKey: string, id: string, token: string): Promise<void> {
  await exec('UPDATE clusters SET incident_token = ? WHERE project_key = ? AND cluster_id = ?', token, projectKey, id);
}

export async function setIncidentKey(projectKey: string, id: string, key: string): Promise<void> {
  await exec('UPDATE clusters SET incident_key = ? WHERE project_key = ? AND cluster_id = ?', key, projectKey, id);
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

export async function upsertMembership(r: MembershipRow): Promise<void> {
  await upsert('memberships', { ...r }, ['issue_key']);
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

export async function upsertDecision(r: DecisionRow): Promise<void> {
  await upsert('decisions', { ...r }, ['id']);
}

export async function getDecision(id: string): Promise<DecisionRow | undefined> {
  return (await select<DecisionRow>('SELECT * FROM decisions WHERE id = ?', id))[0];
}

/** Returns 1 when this call marked it undone, 0 when it was already undone. */
export async function markUndone(id: string, ms: number): Promise<number> {
  return exec('UPDATE decisions SET undone_ms = ? WHERE id = ? AND undone_ms IS NULL', ms, id);
}

export async function agentDecisions(projectKey: string, kind: DecisionKind): Promise<DecisionRow[]> {
  return select<DecisionRow>('SELECT * FROM decisions WHERE project_key = ? AND kind = ? ORDER BY created_ms', projectKey, kind);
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
}

export async function insertProposal(r: ProposalRow): Promise<void> {
  await exec(
    `INSERT INTO proposals (id, project_key, pass, source, op, payload, status, warnings, detail, created_ms, decided_ms, decided_by) VALUES (${marks(12)})`,
    r.id,
    r.project_key,
    r.pass,
    r.source,
    r.op,
    r.payload,
    r.status,
    r.warnings,
    r.detail,
    r.created_ms,
    r.decided_ms,
    r.decided_by,
  );
}

export async function getProposal(id: string): Promise<ProposalRow | undefined> {
  return (await select<ProposalRow>('SELECT * FROM proposals WHERE id = ?', id))[0];
}

export async function proposalsByStatus(projectKey: string, status: ProposalStatus): Promise<ProposalRow[]> {
  return select<ProposalRow>('SELECT * FROM proposals WHERE project_key = ? AND status = ? ORDER BY created_ms', projectKey, status);
}

/** Moves a proposal out of `pending`. Returns 0 when someone else decided it first. */
export async function decideProposal(id: string, status: ProposalStatus, ms: number, by: string | null, detail?: string | null): Promise<number> {
  return exec(
    "UPDATE proposals SET status = ?, decided_ms = ?, decided_by = ?, detail = COALESCE(?, detail) WHERE id = ? AND status = 'pending'",
    status,
    ms,
    by,
    detail ?? null,
    id,
  );
}

// ---------------------------------------------------------------- updates (one row per request per update)

export type DeliveryState = 'pending' | 'posting' | 'posted';

export interface UpdateRow {
  update_id: string;
  issue_key: string;
  project_key: string;
  cluster_id: string;
  n: number;
  lang: string;
  requester_email: string;
  body: string;
  state: DeliveryState;
  attempts: number;
  comment_id: string | null;
  actor_id: string | null;
  created_ms: number;
  posted_ms: number | null;
}

export async function updatesOfProject(projectKey: string): Promise<UpdateRow[]> {
  return select<UpdateRow>('SELECT * FROM updates WHERE project_key = ? ORDER BY n, issue_key', projectKey);
}

export async function updatesOfCluster(projectKey: string, clusterId: string): Promise<UpdateRow[]> {
  return select<UpdateRow>('SELECT * FROM updates WHERE project_key = ? AND cluster_id = ? ORDER BY n, issue_key', projectKey, clusterId);
}

export async function updatesOfIssue(issueKey: string): Promise<UpdateRow[]> {
  return select<UpdateRow>('SELECT * FROM updates WHERE issue_key = ? ORDER BY n', issueKey);
}

/** Inserts a delivery row unless one exists for (update, request). Returns true when this call created it. */
export async function insertDeliveryIfAbsent(r: UpdateRow): Promise<boolean> {
  const n = await exec(
    `INSERT INTO updates (update_id, issue_key, project_key, cluster_id, n, lang, requester_email, body, state, attempts, comment_id, actor_id, created_ms, posted_ms) VALUES (${marks(14)}) ON DUPLICATE KEY UPDATE update_id = update_id`,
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
  );
  return n === 1;
}

/** Claims a delivery for posting: pending -> posting, or a stale posting row (a crashed attempt) again. */
export async function claimDelivery(updateId: string, issueKey: string, attempts: number): Promise<boolean> {
  const n = await exec(
    "UPDATE updates SET state = 'posting', attempts = ? WHERE update_id = ? AND issue_key = ? AND state <> 'posted' AND attempts = ?",
    attempts + 1,
    updateId,
    issueKey,
    attempts,
  );
  return n === 1;
}

export async function markPosted(updateId: string, issueKey: string, commentId: string, ms: number): Promise<void> {
  await exec("UPDATE updates SET state = 'posted', comment_id = ?, posted_ms = ? WHERE update_id = ? AND issue_key = ?", commentId, ms, updateId, issueKey);
}

// ---------------------------------------------------------------- verifications

export interface VerificationRow {
  issue_key: string;
  project_key: string;
  cluster_id: string;
  verified: number;
  actor_id: string | null;
  at_ms: number;
}

export async function upsertVerification(r: VerificationRow): Promise<void> {
  await upsert('verifications', { ...r }, ['issue_key']);
}

export async function verificationsOfProject(projectKey: string): Promise<VerificationRow[]> {
  return select<VerificationRow>('SELECT * FROM verifications WHERE project_key = ?', projectKey);
}
