// Read-only snapshot of one project's stored state, and the queue view built from it.
// Nothing here writes: the Rovo actions and the portal use the same reads.
//
// Every snapshot is built for one caller: requests they cannot open are dropped before anything is counted, quoted
// or aggregated, so a pile shows only what that person could see in Jira. Reads are bounded: tickets are paged by
// cursor with their descriptions cut to DESC_VIEW, update rows come without bodies and only for the piles shown.
import type { Signature } from '../core/index';
import type { Visibility } from './auth';
import type { Lang, MemberView, OneOffView, PileState, PileView, QueueView, SentUpdate } from './contract';
import * as repo from './repo';
import { drafts, headline, pileFacts, toLang, whyFacts, type PileFacts } from './words';

export const VIEW_WINDOW_MS = 30 * 86_400_000;
/** The UI response limit is 5 MB; the view stays under this. */
export const VIEW_MAX_CHARS = 4_000_000;

export interface Snapshot {
  projectKey: string;
  tickets: Map<string, repo.TicketRow>;
  sigs: Map<string, Signature | null>;
  needsLook: Set<string>;
  clusterOf: Map<string, string>;
  clusters: Map<string, repo.ClusterRow>;
  members: Map<string, string[]>; // cluster id -> visible issue keys in engine order
  /** Update rows of visible requests, for display. */
  updates: repo.UpdateSummary[];
  /**
   * Every update row of the piles, whoever can see them: the receipt ledger that decides who was told. Never shown;
   * it only keeps a requester told on a hidden or departed request from being written to again.
   */
  receipts: repo.UpdateSummary[];
  /** cluster id -> issue keys verified in that incident. */
  verified: Map<string, Set<string>>;
}

export interface SnapshotScope {
  /** Only requests created since then (and the other members of their piles). Default: the 30-day view window. */
  sinceMs?: number;
  /** Instead of a window: exactly these piles. */
  clusters?: string[];
}

/**
 * Loads one project's state as `visible` allows (null: everything, for the app's own background work).
 */
export async function loadSnapshot(projectKey: string, nowMs: number, visible: Visibility | null, scope: SnapshotScope = {}): Promise<Snapshot> {
  let recent: repo.TicketRow[] = [];
  let clusterIds: string[];
  if (scope.clusters) {
    clusterIds = [...new Set(scope.clusters)];
  } else {
    recent = await repo.ticketsSince(projectKey, scope.sinceMs ?? nowMs - VIEW_WINDOW_MS);
    const ms1 = recent.length ? await repo.membershipsByKeys(recent.map((t) => t.issue_key)) : [];
    clusterIds = [...new Set(ms1.filter((m) => m.project_key === projectKey).map((m) => m.cluster_id))];
  }
  const ms = clusterIds.length ? await repo.membershipsOfClusters(projectKey, clusterIds) : [];
  const recentKeys = new Set(recent.map((t) => t.issue_key));
  const older = [...new Set(ms.map((m) => m.issue_key))].filter((k) => !recentKeys.has(k));
  const all = [...recent, ...(older.length ? await repo.ticketsByKeys(older, repo.DESC_VIEW) : [])];
  const allowed = visible ? await visible(all) : null;
  const rows = allowed ? all.filter((t) => allowed.has(t.issue_key)) : all;
  const keys = rows.map((t) => t.issue_key);
  const [sigRows, clusterRows, updates, verifs] = await Promise.all([
    keys.length ? repo.signaturesByKeys(keys) : Promise.resolve([]),
    repo.clustersByIds(projectKey, clusterIds),
    clusterIds.length ? repo.updatesOfClusters(projectKey, clusterIds) : Promise.resolve([]),
    clusterIds.length ? repo.verifsOfClusters(projectKey, clusterIds) : Promise.resolve([]),
  ]);
  const tickets = new Map(rows.map((t) => [t.issue_key, t]));
  const sigs = new Map<string, Signature | null>();
  const needsLook = new Set<string>(keys);
  for (const s of sigRows) {
    sigs.set(s.issue_key, s.sig ? (JSON.parse(s.sig) as Signature) : null);
    if (Number(s.needs_look) !== 1 && s.sig) needsLook.delete(s.issue_key);
  }
  const members = new Map<string, string[]>();
  const clusterOf = new Map<string, string>();
  for (const m of [...ms].sort((a, b) => a.position - b.position)) {
    if (!tickets.has(m.issue_key)) continue;
    clusterOf.set(m.issue_key, m.cluster_id);
    (members.get(m.cluster_id) ?? members.set(m.cluster_id, []).get(m.cluster_id)!).push(m.issue_key);
  }
  const verified = new Map<string, Set<string>>();
  for (const v of verifs) {
    // Verification counts only for a request that is in that incident now, and is visible.
    if (Number(v.verified) !== 1 || clusterOf.get(v.issue_key) !== v.cluster_id) continue;
    (verified.get(v.cluster_id) ?? verified.set(v.cluster_id, new Set()).get(v.cluster_id)!).add(v.issue_key);
  }
  return {
    projectKey,
    tickets,
    sigs,
    needsLook,
    clusterOf,
    clusters: new Map(clusterRows.map((c) => [c.cluster_id, c])),
    members,
    updates: updates.filter((u) => tickets.has(u.issue_key)),
    receipts: updates,
    verified,
  };
}

const iso = (ms: number) => new Date(ms).toISOString();
const STATE_ORDER: PileState[] = ['forming', 'incident', 'update_sent', 'verifying', 'cleared'];

/**
 * A pile: two or more requests the caller can see, or a folded incident with at least one. An incident stays
 * addressable (send, clear, unfold) when pull-outs leave it a single visible request; its history stays with it.
 */
export function isPile(s: Snapshot, clusterId: string): boolean {
  const n = s.members.get(clusterId)?.length ?? 0;
  const c = s.clusters.get(clusterId);
  return n >= 2 || (n >= 1 && !!c && c.folded_ms !== null && c.folded_ms !== undefined);
}

export function factsOf(s: Snapshot, clusterId: string): PileFacts {
  const sigs = (s.members.get(clusterId) ?? []).map((k) => s.sigs.get(k)).filter((x): x is Signature => !!x);
  return pileFacts(sigs);
}

/**
 * A requester is their Jira account; the email, then the request, only when no account is stored. A demo request's
 * requester is its demo email (requester_key): one agent reported them all.
 */
export const requesterId = (t: repo.TicketRow) => (t.requester_key || t.requester_account || t.requester_email || t.issue_key).toLowerCase();

/** Each requester once, in the language of their latest request in the pile. */
function requesterLangs(s: Snapshot, keys: string[]): Map<string, Lang> {
  const out = new Map<string, Lang>();
  const sorted = [...keys].sort((a, b) => s.tickets.get(a)!.created_ms - s.tickets.get(b)!.created_ms);
  for (const k of sorted) out.set(requesterId(s.tickets.get(k)!), toLang(s.sigs.get(k)?.lang));
  return out;
}

export interface PileDetail {
  view: PileView;
  facts: PileFacts;
  /** Requests of requesters not told yet, with the language each should be written in. */
  untoldRequests: { issueKey: string; lang: Lang; requester: string }[];
}

export function pileDetail(s: Snapshot, clusterId: string): PileDetail {
  const keys = s.members.get(clusterId) ?? [];
  const c = s.clusters.get(clusterId);
  const rows = keys.map((k) => s.tickets.get(k)!);
  const facts = factsOf(s, clusterId);
  const folded = c?.folded_ms !== null && c?.folded_ms !== undefined;
  const cleared = folded && c?.cleared_ms !== null && c?.cleared_ms !== undefined;
  const ups = s.updates.filter((u) => u.cluster_id === clusterId);
  const posted = ups.filter((u) => u.state === 'posted');
  // Told: posted, or possibly posted (unknown), on any request of that requester in this pile, visible or not.
  const toldReq = new Set(s.receipts.filter((u) => u.cluster_id === clusterId && (u.state === 'posted' || u.state === 'unknown')).map((u) => u.requester_email));
  const langs = requesterLangs(s, keys);
  const verifiedSet = s.verified.get(clusterId) ?? new Set<string>();
  const verified = keys.filter((k) => verifiedSet.has(k)).length;
  const state: PileState = !folded ? 'forming' : cleared ? 'cleared' : verified > 0 ? 'verifying' : posted.length ? 'update_sent' : 'incident';

  const updates: SentUpdate[] = [...new Set(posted.map((u) => Number(u.n)))]
    .sort((a, b) => a - b)
    .map((n) => {
      const rowsN = posted.filter((u) => Number(u.n) === n);
      const byReq = new Map(rowsN.map((u) => [u.requester_email, u.lang as Lang]));
      const byLang: Partial<Record<Lang, number>> = {};
      for (const l of byReq.values()) byLang[l] = (byLang[l] ?? 0) + 1;
      return { n, sentAt: iso(Math.min(...rowsN.map((u) => Number(u.posted_ms)))), requesters: byReq.size, byLang };
    });

  const untold: Partial<Record<Lang, number>> = {};
  if (folded) for (const [req, l] of langs) if (!toldReq.has(req)) untold[l] = (untold[l] ?? 0) + 1;
  const untoldRequests = folded
    ? rows.filter((t) => !toldReq.has(requesterId(t))).map((t) => ({ issueKey: t.issue_key, lang: langs.get(requesterId(t))!, requester: requesterId(t) }))
    : [];

  const memberViews: MemberView[] = [...rows]
    .sort((a, b) => b.created_ms - a.created_ms || b.issue_key.localeCompare(a.issue_key))
    .map((t) => ({
      id: t.issue_key,
      at: t.created,
      summary: t.summary,
      description: t.description ?? '',
      requester: { name: t.requester_name, org: t.requester_org },
      site: t.site,
      channel: t.channel === 'email' ? 'email' : 'portal',
      lang: toLang(s.sigs.get(t.issue_key)?.lang),
      orders: s.sigs.get(t.issue_key)?.order_refs ?? [],
      state: !folded ? 'proposed' : verifiedSet.has(t.issue_key) ? 'verified' : 'waiting',
      told: toldReq.has(requesterId(t)),
    }));
  const byTime = [...rows].sort((a, b) => a.created_ms - b.created_ms);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  const requesters = new Set(rows.map(requesterId)).size;
  const view: PileView = {
    id: clusterId,
    headline: headline(facts),
    state,
    first: byTime[0]?.created ?? '',
    last: byTime[byTime.length - 1]?.created ?? '',
    members: memberViews,
    why: whyFacts(
      keys.map((k) => ({ id: k, sig: s.sigs.get(k) ?? null })),
      facts,
    ),
    blast: {
      requests: rows.length,
      requesters,
      clients: uniq(rows.map((t) => t.requester_org)),
      sites: uniq(rows.map((t) => t.site)),
      orders: uniq(keys.flatMap((k) => s.sigs.get(k)?.order_refs ?? [])),
    },
    verified: folded ? verified : 0,
    waiting: folded ? rows.length - verified : 0,
    foldedAt: folded ? iso(Number(c!.folded_ms)) : null,
    updates,
    untold,
    drafts: folded && !cleared && Object.keys(untold).length ? drafts(facts, untold, { requesters }) : null,
  };
  return { view, facts, untoldRequests };
}

function validTimeZone(tz: string | undefined): string {
  if (!tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

export const oneOffView = (s: Snapshot, t: repo.TicketRow): OneOffView => ({ id: t.issue_key, at: t.created, summary: t.summary, org: t.requester_org, lang: toLang(s.sigs.get(t.issue_key)?.lang) });

export function queueView(s: Snapshot, nowMs: number, timeZone?: string): QueueView {
  const placed = [...s.tickets.values()].filter((t) => s.clusterOf.has(t.issue_key) && t.created_ms >= nowMs - VIEW_WINDOW_MS && t.created_ms <= nowMs);
  const read = placed.filter((t) => !s.needsLook.has(t.issue_key)).sort((a, b) => a.created_ms - b.created_ms);
  const unread = placed.filter((t) => s.needsLook.has(t.issue_key));
  const pileIds = [...new Set(read.map((t) => s.clusterOf.get(t.issue_key)!))].filter((id) => isPile(s, id));
  const piles = pileIds
    .map((id) => pileDetail(s, id).view)
    .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || Date.parse(b.last) - Date.parse(a.last));
  const inPile = (t: repo.TicketRow) => isPile(s, s.clusterOf.get(t.issue_key)!);
  const view: QueueView = {
    source: { kind: 'core', note: 'Grouped by Pileup from the requests in this project.' },
    now: iso(nowMs),
    timeZone: validTimeZone(timeZone),
    readSince: read[0]?.created ?? iso(nowMs),
    readCount: read.length,
    arrivals: read.map((t) => ({ requestId: t.issue_key, at: t.created, pileId: inPile(t) ? s.clusterOf.get(t.issue_key)! : null })),
    piles,
    oneOffs: read
      .filter((t) => !inPile(t))
      .reverse()
      .map((t) => oneOffView(s, t)),
    selectedPileId: piles[0]?.id ?? null,
    unreadDemo: unread.sort((a, b) => b.created_ms - a.created_ms).map((t) => oneOffView(s, t)),
  };
  return boundView(view);
}

/**
 * Keeps the view under VIEW_MAX_CHARS: first member descriptions go (getRequest loads one on demand), then the
 * oldest one-offs and arrivals, with a note saying so.
 */
export function boundView(v: QueueView, max = VIEW_MAX_CHARS): QueueView {
  // Encoded bytes, not UTF-16 characters: the 5 MB limit is on the response.
  const size = () => new TextEncoder().encode(JSON.stringify(v)).length;
  if (size() <= max) return v;
  for (const p of v.piles) for (const m of p.members) m.description = '';
  let trimmed = 0;
  while (size() > max && (v.oneOffs.length || v.arrivals.length)) {
    const n = Math.max(1, Math.ceil(v.oneOffs.length / 10));
    trimmed += Math.min(n, v.oneOffs.length);
    v.oneOffs = v.oneOffs.slice(0, Math.max(0, v.oneOffs.length - n));
    if (!v.oneOffs.length) v.arrivals = v.arrivals.slice(Math.ceil(v.arrivals.length / 10));
  }
  while (size() > max && v.unreadDemo.length) v.unreadDemo = v.unreadDemo.slice(0, Math.floor(v.unreadDemo.length / 2));
  // Then each pile shows its newest members only (counts stay whole in `blast`), with its evidence cut to ids.
  for (let keep = 200; size() > max && keep >= 10; keep = Math.floor(keep / 2)) for (const p of v.piles) p.members = p.members.slice(0, keep);
  for (const p of v.piles) if (size() > max) p.why = p.why.map((w) => ({ ...w, matches: w.matches.slice(0, 20) }));
  v.source = { ...v.source, note: `${v.source.note} The queue is too large to show whole: descriptions open per request${trimmed ? `, and the ${trimmed} oldest one-offs are not listed` : ''}.` };
  // Measured again with the note. If it still does not fit, the newest piles that fit are kept: never an oversized answer.
  while (size() > max && v.piles.length) v.piles = v.piles.slice(0, v.piles.length - 1);
  if (v.selectedPileId && !v.piles.some((p) => p.id === v.selectedPileId)) v.selectedPileId = v.piles[0]?.id ?? null;
  return v;
}

/** The empty view while the schema is still being created on a fresh install. */
export function emptyView(nowMs: number, note: string): QueueView {
  return {
    source: { kind: 'core', note },
    now: iso(nowMs),
    timeZone: 'UTC',
    readSince: iso(nowMs),
    readCount: 0,
    arrivals: [],
    piles: [],
    oneOffs: [],
    selectedPileId: null,
    unreadDemo: [],
  };
}
