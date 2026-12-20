// The core's EngineState, loaded from and saved to Forge SQL, and a lease lock so only one writer changes it.
//
// Crash safety: every change to engine state (clusters, memberships, decisions, the id sequence) and everything that
// must change with it (ingest numbers, proposal and pass audit, folds, cancelled deliveries) is committed as one
// journal entry: its statements are written first, then one header row commits them, then they run. A crash after
// the header leaves an open entry that the next lock holder replays before it reads anything, so a change is applied
// whole or not at all, and an id the engine handed out is never handed out again.
//
// Load is exact for everything the core reads. Clusters active in the last LOAD_WINDOW are loaded (older ones cannot
// take a new ticket nor appear in a reconcile window), plus any cluster an agent names explicitly.
import { randomUUID } from 'node:crypto';
import { newEngineState, type ClusterState, type Decision, type EngineState, type Signature, type SignedTicket } from '../core/index';
import * as repo from './repo';

export const LOAD_WINDOW_MS = 8 * 86_400_000;
/** Longer than the longest function timeout (900 s), so a live holder never loses the lock. */
const LEASE_MS = 16 * 60_000;
/** Journal payload parts stay well under Forge SQL's 1 MiB request limit, and are read back one at a time. */
const PART_CHARS = 200_000;
/** One statement of a change must fit one SQL request (1 MiB), with room for the driver's framing. */
export const MAX_STMT_BYTES = 700_000;

export interface LoadedEngine {
  projectKey: string;
  state: EngineState;
  /** The loaded clusters' rows, with the agent's columns (fold, incident). */
  rows: repo.ClusterRow[];
  /** Serialized forms at load time, for writing only what changed. */
  before: {
    clusters: Map<string, string>;
    memberships: Map<string, string>;
    decisions: Map<string, string>;
    seq: number;
  };
  meta: repo.MetaRow;
}

const parseIds = (s: string | null | undefined): string[] | undefined => {
  if (!s) return undefined;
  try {
    const v = JSON.parse(s) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined;
  } catch {
    return undefined;
  }
};

export function signedFromRows(t: repo.TicketRow, s: Pick<repo.SignatureRow, 'sig' | 'needs_look'> | undefined): SignedTicket {
  const signature = s?.sig ? (JSON.parse(s.sig) as Signature) : null;
  // A demo request's requester is its demo email and org (requester_key), not the reporter's account and orgs.
  const own = !t.requester_key;
  const orgIds = own ? parseIds(t.requester_org_ids) : undefined;
  return {
    ticket: {
      id: t.issue_key,
      created: t.created,
      requester: {
        name: t.requester_name,
        email: t.requester_email,
        org: t.requester_org,
        ...(own && t.requester_account ? { id: t.requester_account } : {}),
        ...(orgIds ? { orgIds } : {}),
      },
      site: t.site,
      channel: t.channel,
      summary: t.summary,
      description: t.description ?? '',
    },
    signature,
    needs_look: !signature || Number(s?.needs_look ?? 1) === 1,
  };
}

const clusterKey = (c: ClusterState) => JSON.stringify([c.lastActivity, c.history]);

/** A cluster's membership as one comparable string. */
export const fingerprint = (memberIds: string[]) => [...memberIds].sort().join(',');

/**
 * Loads the engine state. Call under the lock (withEngineLock replays the journal first).
 * `include` names clusters (and tickets, whose clusters come too) an agent acts on, loaded whatever their age.
 */
export async function loadEngine(projectKey: string, nowMs: number, include: { clusters?: string[]; tickets?: string[] } = {}): Promise<LoadedEngine> {
  // A read: no write here (withEngineLock creates the meta row for writers; a read-only caller such as Rovo gets zeros).
  const meta: repo.MetaRow = (await repo.getMeta(projectKey)) ?? { project_key: projectKey, seq: 0, pass_count: 0, first_ticket_ms: null, last_pass_ms: null, tickets_since_pass: 0, pass_requested_ms: null, lock_owner: null, lock_until: null, journal_seq: 0, ingest_seq: 0, pass_watermark: 0, last_pass_failed_ms: null };
  const recent = await repo.clustersActiveSince(projectKey, nowMs - LOAD_WINDOW_MS);
  const named = new Set(include.clusters ?? []);
  if (include.tickets?.length) for (const m of await repo.membershipsByKeys(include.tickets)) if (m.project_key === projectKey) named.add(m.cluster_id);
  const have = new Set(recent.map((r) => r.cluster_id));
  const extra = await repo.clustersByIds(projectKey, [...named].filter((id) => !have.has(id)));
  // A cleared incident is closed: it takes no new request automatically (an agent can still name it).
  const rows = [...recent.filter((r) => r.cleared_ms === null || r.cleared_ms === undefined || named.has(r.cluster_id)), ...extra].sort((a, b) => Number(a.seq_no) - Number(b.seq_no));
  const ids = rows.map((r) => r.cluster_id);
  const members = ids.length ? await repo.membershipsOfClusters(projectKey, ids) : [];
  const keys = members.map((m) => m.issue_key);
  const [tickets, sigs, decs] = keys.length
    ? await Promise.all([repo.ticketsByKeys(keys, repo.DESC_ENGINE), repo.signaturesByKeys(keys), repo.engineDecisions(keys)])
    : [[], [], []];
  const tById = new Map(tickets.map((t) => [t.issue_key, t]));
  const sById = new Map(sigs.map((s) => [s.issue_key, s]));
  const byCluster = new Map<string, repo.MembershipRow[]>();
  for (const m of members) (byCluster.get(m.cluster_id) ?? byCluster.set(m.cluster_id, []).get(m.cluster_id)!).push(m);

  const state = newEngineState();
  state.seq = Number(meta.seq ?? 0);
  const before: LoadedEngine['before'] = { clusters: new Map(), memberships: new Map(), decisions: new Map(), seq: state.seq };
  for (const r of rows) {
    const ms = (byCluster.get(r.cluster_id) ?? []).sort((a, b) => a.position - b.position);
    const c: ClusterState = {
      id: r.cluster_id,
      members: ms.filter((m) => tById.has(m.issue_key)).map((m) => signedFromRows(tById.get(m.issue_key)!, sById.get(m.issue_key))),
      lastActivity: Number(r.last_activity),
      history: JSON.parse(r.history),
    };
    state.clusters.push(c);
    before.clusters.set(c.id, clusterKey(c));
    c.members.forEach((m, i) => before.memberships.set(m.ticket.id, `${c.id}#${i}`));
  }
  for (const d of decs) {
    if (!d.issue_key) continue;
    state.decisions.set(d.issue_key, JSON.parse(d.payload) as Decision);
    before.decisions.set(d.issue_key, d.payload);
  }
  state.order = [...state.decisions.keys()].sort((a, b) => (tById.get(a)?.created_ms ?? 0) - (tById.get(b)?.created_ms ?? 0));
  return { projectKey, state, rows, before, meta };
}

/** The statements that write what changed since load. A request that left a pile has its unsent deliveries there cancelled. */
export function engineStatements(e: LoadedEngine, nowMs: number): repo.Stmt[] {
  const { state, before, projectKey } = e;
  const out: repo.Stmt[] = [];
  const live = new Set<string>();
  const placed = new Set<string>();
  for (const c of state.clusters) {
    live.add(c.id);
    if (before.clusters.get(c.id) !== clusterKey(c)) {
      out.push(repo.upsertClusterEngineStmt({ project_key: projectKey, cluster_id: c.id, seq_no: Number(c.id.slice(1)), last_activity: c.lastActivity, history: JSON.stringify(c.history) }));
    }
    for (const [i, m] of c.members.entries()) {
      placed.add(m.ticket.id);
      const was = before.memberships.get(m.ticket.id);
      if (was !== `${c.id}#${i}`) {
        out.push(repo.upsertMembershipStmt({ issue_key: m.ticket.id, project_key: projectKey, cluster_id: c.id, position: i }));
        const from = was?.split('#')[0];
        if (from && from !== c.id) out.push(...repo.leftPileStmts(m.ticket.id, from));
        // A request joining a cleared incident is not verified there: the incident is open again.
        if (from !== c.id) out.push(repo.setClearedStmt(projectKey, c.id, null));
      }
    }
  }
  for (const [key, was] of before.memberships) {
    if (placed.has(key)) continue;
    out.push(repo.deleteMembershipStmt(key), ...repo.leftPileStmts(key, was.split('#')[0]!));
  }
  for (const id of before.clusters.keys()) if (!live.has(id)) out.push(repo.deleteClusterStmt(projectKey, id));
  for (const [key, d] of state.decisions) {
    const json = JSON.stringify(d);
    if (before.decisions.get(key) !== json) {
      out.push(
        repo.upsertDecisionStmt({ id: repo.engineDecisionId(key), project_key: projectKey, kind: 'engine', issue_key: key, cluster_id: d.clusterId, actor_id: null, payload: json, created_ms: nowMs, undone_ms: null }),
      );
    }
  }
  for (const key of before.decisions.keys()) if (!state.decisions.has(key)) out.push(repo.deleteDecisionStmt(repo.engineDecisionId(key)));
  if (state.seq !== before.seq) out.push(repo.setMetaSeqStmt(projectKey, state.seq));
  return out;
}

/** Test hook: runs between the journal commit and the statements (crash-after-step injection). */
export const journalHooks: { afterOpen?: (projectKey: string, seq: number) => Promise<void> | void } = {};

/**
 * Commits one change: the engine's diff (when `e` is given) plus `extra`, all or nothing. Call under the lock.
 * Returns the journal number, or 0 when there was nothing to write.
 */
export async function commit(projectKey: string, e: LoadedEngine | null, extra: repo.Stmt[], nowMs: number): Promise<number> {
  const stmts = [...(e ? engineStatements(e, nowMs) : []), ...extra];
  if (!stmts.length) return 0;
  const meta = (await repo.getMeta(projectKey))!;
  const n = Number(meta.journal_seq ?? 0) + 1;
  stmts.push(repo.setJournalSeqStmt(projectKey, n));
  // Every statement must fit one Forge SQL request (1 MiB): checked before the commit point, so a poisoned entry
  // that no replay could apply is never committed.
  for (const st of stmts) {
    const bytes = new TextEncoder().encode(JSON.stringify(st)).length;
    if (bytes > MAX_STMT_BYTES) throw new Error(`a change of ${bytes} bytes is over the ${MAX_STMT_BYTES}-byte statement limit; nothing was written`);
  }
  const json = JSON.stringify(stmts);
  const parts: string[] = [];
  for (let i = 0; i < json.length; i += PART_CHARS) parts.push(json.slice(i, i + PART_CHARS));
  for (const [i, p] of parts.entries()) await repo.putJournalPart(projectKey, n, i + 1, parts.length, p, nowMs);
  await repo.openJournal(projectKey, n, parts.length, nowMs);
  await journalHooks.afterOpen?.(projectKey, n);
  for (const s of stmts) await repo.run(s);
  await repo.closeJournal(projectKey, n);
  return n;
}

/** Finishes every committed but unfinished change, oldest first. Idempotent. */
export async function replayJournal(projectKey: string): Promise<number> {
  const open = await repo.openJournals(projectKey);
  for (const h of open) {
    const parts: string[] = [];
    for (let i = 1; i <= Number(h.parts); i++) parts.push(await repo.journalPart(projectKey, Number(h.seq), i));
    const stmts = JSON.parse(parts.join('')) as repo.Stmt[];
    for (const s of stmts) await repo.run(s);
    await repo.closeJournal(projectKey, Number(h.seq));
  }
  return open.length;
}

/** Convenience: commit the engine's changes plus `extra`. */
export async function saveEngine(e: LoadedEngine, nowMs: number, extra: repo.Stmt[] = []): Promise<number> {
  return commit(e.projectKey, e, extra, nowMs);
}

export class EngineBusy extends Error {
  constructor(projectKey: string) {
    super(`engine state of ${projectKey} is locked by another invocation`);
  }
}

/**
 * Runs `f` while holding the project's lease lock (wall clock), after replaying any unfinished journal entry.
 * Waits up to `waitMs` for it. A crashed holder blocks the project for at most the lease (16 minutes).
 */
export async function withEngineLock<T>(projectKey: string, f: () => Promise<T>, opts: { waitMs?: number } = {}): Promise<T> {
  await repo.ensureMeta(projectKey);
  const owner = randomUUID();
  const until = Date.now() + (opts.waitMs ?? 0);
  while (!(await repo.tryLock(projectKey, owner, Date.now(), LEASE_MS))) {
    if (Date.now() >= until) throw new EngineBusy(projectKey);
    await new Promise((r) => setTimeout(r, 250));
  }
  try {
    await replayJournal(projectKey);
    return await f();
  } finally {
    await repo.unlock(projectKey, owner);
  }
}
