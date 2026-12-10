// The core's EngineState, loaded from and saved to Forge SQL, and a lease lock so only one writer changes it.
// Load is exact for everything the core reads: clusters keep their ids, order (by sequence) and member order;
// decisions keep their `why` and reconcile history. Only clusters active in the last LOAD_WINDOW are loaded: older
// ones cannot take a new ticket (the follow-up window is 7 days) nor appear in a reconcile window (7 days).
import { randomUUID } from 'node:crypto';
import { newEngineState, type ClusterState, type Decision, type EngineState, type Signature, type SignedTicket } from '../core/index';
import * as repo from './repo';

export const LOAD_WINDOW_MS = 8 * 86_400_000;
/** Longer than the longest function timeout (900 s), so a live holder never loses the lock. */
const LEASE_MS = 16 * 60_000;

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
}

export function signedFromRows(t: repo.TicketRow, s: repo.SignatureRow | undefined): SignedTicket {
  const signature = s?.sig ? (JSON.parse(s.sig) as Signature) : null;
  return {
    ticket: {
      id: t.issue_key,
      created: t.created,
      requester: { name: t.requester_name, email: t.requester_email, org: t.requester_org },
      site: t.site,
      channel: t.channel,
      summary: t.summary,
      description: t.description,
    },
    signature,
    needs_look: !signature || Number(s?.needs_look ?? 1) === 1,
  };
}

const clusterKey = (c: ClusterState) => JSON.stringify([c.lastActivity, c.history]);

export async function loadEngine(projectKey: string, nowMs: number): Promise<LoadedEngine> {
  await repo.ensureMeta(projectKey);
  const meta = await repo.getMeta(projectKey);
  const rows = await repo.clustersActiveSince(projectKey, nowMs - LOAD_WINDOW_MS);
  const ids = rows.map((r) => r.cluster_id);
  const members = ids.length ? await repo.membershipsOfClusters(projectKey, ids) : [];
  const keys = members.map((m) => m.issue_key);
  const [tickets, sigs, decs] = keys.length
    ? await Promise.all([repo.ticketsByKeys(keys), repo.signaturesByKeys(keys), repo.engineDecisions(keys)])
    : [[], [], []];
  const tById = new Map(tickets.map((t) => [t.issue_key, t]));
  const sById = new Map(sigs.map((s) => [s.issue_key, s]));
  const byCluster = new Map<string, repo.MembershipRow[]>();
  for (const m of members) (byCluster.get(m.cluster_id) ?? byCluster.set(m.cluster_id, []).get(m.cluster_id)!).push(m);

  const state = newEngineState();
  state.seq = Number(meta?.seq ?? 0);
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
  return { projectKey, state, rows, before };
}

/** Writes what changed since load: clusters, memberships, engine decisions, the id sequence. */
export async function saveEngine(e: LoadedEngine, nowMs: number): Promise<{ writes: number }> {
  const { state, before, projectKey } = e;
  let writes = 0;
  const live = new Set<string>();
  for (const c of state.clusters) {
    live.add(c.id);
    if (before.clusters.get(c.id) !== clusterKey(c)) {
      await repo.upsertClusterEngine({ project_key: projectKey, cluster_id: c.id, seq_no: Number(c.id.slice(1)), last_activity: c.lastActivity, history: JSON.stringify(c.history) });
      writes++;
    }
    for (const [i, m] of c.members.entries()) {
      if (before.memberships.get(m.ticket.id) !== `${c.id}#${i}`) {
        await repo.upsertMembership({ issue_key: m.ticket.id, project_key: projectKey, cluster_id: c.id, position: i });
        writes++;
      }
    }
  }
  for (const id of before.clusters.keys()) {
    if (!live.has(id)) {
      await repo.deleteCluster(projectKey, id);
      writes++;
    }
  }
  for (const [key, d] of state.decisions) {
    const json = JSON.stringify(d);
    if (before.decisions.get(key) !== json) {
      await repo.upsertDecision({
        id: repo.engineDecisionId(key),
        project_key: projectKey,
        kind: 'engine',
        issue_key: key,
        cluster_id: d.clusterId,
        actor_id: null,
        payload: json,
        created_ms: nowMs,
        undone_ms: null,
      });
      writes++;
    }
  }
  if (state.seq !== before.seq) {
    await repo.setMetaSeq(projectKey, state.seq);
    writes++;
  }
  return { writes };
}

export class EngineBusy extends Error {
  constructor(projectKey: string) {
    super(`engine state of ${projectKey} is locked by another invocation`);
  }
}

/**
 * Runs `f` while holding the project's lease lock (wall clock). Waits up to `waitMs` for it.
 * A crashed holder blocks the project for at most the lease (16 minutes).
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
    return await f();
  } finally {
    await repo.unlock(projectKey, owner);
  }
}
