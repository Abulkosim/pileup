// Read-only snapshot of one project's stored state, and the queue view built from it.
// Nothing here writes: the Rovo actions and the portal use the same reads.
import type { Signature } from '../core/index';
import type { Lang, MemberView, OneOffView, PileState, PileView, QueueView, SentUpdate } from './contract';
import * as repo from './repo';
import { drafts, headline, pileFacts, toLang, whyFacts, type PileFacts } from './words';

export const VIEW_WINDOW_MS = 30 * 86_400_000;

export interface Snapshot {
  projectKey: string;
  tickets: Map<string, repo.TicketRow>;
  sigs: Map<string, Signature | null>;
  needsLook: Set<string>;
  clusterOf: Map<string, string>;
  clusters: Map<string, repo.ClusterRow>;
  members: Map<string, string[]>; // cluster id -> issue keys in engine order
  updates: repo.UpdateRow[];
  verified: Set<string>;
}

export async function loadSnapshot(projectKey: string, nowMs: number): Promise<Snapshot> {
  const recent = await repo.ticketsSince(projectKey, nowMs - VIEW_WINDOW_MS);
  const recentKeys = recent.map((t) => t.issue_key);
  const ms1 = recentKeys.length ? await repo.membershipsByKeys(recentKeys) : [];
  const clusterIds = [...new Set(ms1.map((m) => m.cluster_id))];
  const ms = clusterIds.length ? await repo.membershipsOfClusters(projectKey, clusterIds) : [];
  const allKeys = [...new Set([...recentKeys, ...ms.map((m) => m.issue_key)])];
  const older = allKeys.filter((k) => !recentKeys.includes(k));
  const [olderRows, sigRows, clusterRows, updates, verifs] = await Promise.all([
    older.length ? repo.ticketsByKeys(older) : Promise.resolve([]),
    allKeys.length ? repo.signaturesByKeys(allKeys) : Promise.resolve([]),
    repo.clustersByIds(projectKey, clusterIds),
    repo.updatesOfProject(projectKey),
    repo.verificationsOfProject(projectKey),
  ]);
  const tickets = new Map([...recent, ...olderRows].map((t) => [t.issue_key, t]));
  const sigs = new Map<string, Signature | null>();
  const needsLook = new Set<string>();
  for (const s of sigRows) {
    sigs.set(s.issue_key, s.sig ? (JSON.parse(s.sig) as Signature) : null);
    if (Number(s.needs_look) === 1 || !s.sig) needsLook.add(s.issue_key);
  }
  const members = new Map<string, string[]>();
  for (const m of [...ms].sort((a, b) => a.position - b.position)) {
    if (!tickets.has(m.issue_key)) continue;
    (members.get(m.cluster_id) ?? members.set(m.cluster_id, []).get(m.cluster_id)!).push(m.issue_key);
  }
  return {
    projectKey,
    tickets,
    sigs,
    needsLook,
    clusterOf: new Map(ms.map((m) => [m.issue_key, m.cluster_id])),
    clusters: new Map(clusterRows.map((c) => [c.cluster_id, c])),
    members,
    updates,
    verified: new Set(verifs.filter((v) => Number(v.verified) === 1).map((v) => v.issue_key)),
  };
}

const iso = (ms: number) => new Date(ms).toISOString();
const STATE_ORDER: PileState[] = ['forming', 'incident', 'update_sent', 'verifying', 'cleared'];

export function isPile(s: Snapshot, clusterId: string): boolean {
  return (s.members.get(clusterId)?.length ?? 0) >= 2;
}

export function factsOf(s: Snapshot, clusterId: string): PileFacts {
  const sigs = (s.members.get(clusterId) ?? []).map((k) => s.sigs.get(k)).filter((x): x is Signature => !!x);
  return pileFacts(sigs);
}

/** Each requester once, in the language of their latest request in the pile. */
function requesterLangs(s: Snapshot, keys: string[]): Map<string, Lang> {
  const out = new Map<string, Lang>();
  const sorted = [...keys].sort((a, b) => s.tickets.get(a)!.created_ms - s.tickets.get(b)!.created_ms);
  for (const k of sorted) out.set(requesterId(s.tickets.get(k)!), toLang(s.sigs.get(k)?.lang));
  return out;
}

/** A requester is their email, or their account when the email is hidden. */
export const requesterId = (t: repo.TicketRow) => (t.requester_email || t.requester_account || t.issue_key).toLowerCase();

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
  const ups = s.updates.filter((u) => u.cluster_id === clusterId);
  const posted = ups.filter((u) => u.state === 'posted');
  const toldReq = new Set(posted.map((u) => u.requester_email));
  const langs = requesterLangs(s, keys);
  const verified = keys.filter((k) => s.verified.has(k)).length;
  const state: PileState = !folded ? 'forming' : verified > 0 ? 'verifying' : posted.length ? 'update_sent' : 'incident';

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
      description: t.description,
      requester: { name: t.requester_name, org: t.requester_org },
      site: t.site,
      channel: t.channel === 'email' ? 'email' : 'portal',
      lang: toLang(s.sigs.get(t.issue_key)?.lang),
      orders: s.sigs.get(t.issue_key)?.order_refs ?? [],
      state: !folded ? 'proposed' : s.verified.has(t.issue_key) ? 'verified' : 'waiting',
      told: toldReq.has(requesterId(t)),
    }));
  const byTime = [...rows].sort((a, b) => a.created_ms - b.created_ms);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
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
      requesters: new Set(rows.map(requesterId)).size,
      clients: uniq(rows.map((t) => t.requester_org)),
      sites: uniq(rows.map((t) => t.site)),
      orders: uniq(keys.flatMap((k) => s.sigs.get(k)?.order_refs ?? [])),
    },
    verified: folded ? verified : 0,
    waiting: folded ? rows.length - verified : 0,
    foldedAt: folded ? iso(Number(c!.folded_ms)) : null,
    updates,
    untold,
    drafts: folded && Object.keys(untold).length ? drafts(facts, untold) : null,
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

export function queueView(s: Snapshot, nowMs: number, timeZone?: string): QueueView {
  const placed = [...s.tickets.values()].filter((t) => s.clusterOf.has(t.issue_key) && t.created_ms >= nowMs - VIEW_WINDOW_MS && t.created_ms <= nowMs);
  const read = placed.filter((t) => !s.needsLook.has(t.issue_key)).sort((a, b) => a.created_ms - b.created_ms);
  const unread = placed.filter((t) => s.needsLook.has(t.issue_key));
  const oneOff = (t: repo.TicketRow): OneOffView => ({ id: t.issue_key, at: t.created, summary: t.summary, org: t.requester_org, lang: toLang(s.sigs.get(t.issue_key)?.lang) });
  const pileIds = [...new Set(read.map((t) => s.clusterOf.get(t.issue_key)!))].filter((id) => isPile(s, id));
  const piles = pileIds
    .map((id) => pileDetail(s, id).view)
    .sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || Date.parse(b.last) - Date.parse(a.last));
  const inPile = (t: repo.TicketRow) => isPile(s, s.clusterOf.get(t.issue_key)!);
  return {
    source: { kind: 'core', note: 'Grouped by Pileup from the requests in this project.' },
    now: iso(nowMs),
    timeZone: validTimeZone(timeZone),
    readSince: read[0]?.created ?? iso(nowMs),
    readCount: read.length,
    arrivals: read.map((t) => ({ requestId: t.issue_key, at: t.created, pileId: inPile(t) ? s.clusterOf.get(t.issue_key)! : null })),
    piles,
    oneOffs: read.filter((t) => !inPile(t)).reverse().map(oneOff),
    selectedPileId: piles[0]?.id ?? null,
    unreadDemo: unread.sort((a, b) => b.created_ms - a.created_ms).map(oneOff),
  };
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
