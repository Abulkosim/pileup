import { carrierBlind, familiesDisjoint, fieldValue, ONE_OFF_SYMPTOMS, vetoes, type Dominant } from './vetoes';
import type {
  AppliedProposal,
  ClusterEvent,
  Proposal,
  Adjudication,
  Candidate,
  Cluster,
  ClusterCard,
  Decision,
  DominantField,
  GroupingResult,
  Requester,
  Signature,
  SignedTicket,
} from './types';

const HOUR = 3_600_000;

export interface Weights {
  error: number;
  carrier: number;
  symptom: number;
  system: number;
  country: number;
  followup: number;
  /** The ticket quotes an order, shipment or tracking reference already quoted by a cluster member. */
  orderRef: number;
  individual: number;
}

export interface EngineParams {
  /** Score at or above JOIN joins without asking. */
  join: number;
  /** Score in [ASK, JOIN) goes to adjudication. */
  ask: number;
  /** A cluster is open while now - lastActivity <= openWindowH. */
  openWindowH: number;
  /** A follow-up may reach a cluster whose same-requester member is this recent, even if the cluster is closed. */
  followupWindowH: number;
  weights: Weights;
  /** Score lost at the edge of the open window; linear in the time since the cluster's last activity. */
  decayMax: number;
  /** At most this many ASK-band clusters are adjudicated per ticket, best score first. */
  maxAdjudications: number;
}

export const DEFAULT_PARAMS: EngineParams = {
  join: 5,
  ask: 1.5,
  openWindowH: 72,
  followupWindowH: 168,
  weights: { error: 3, carrier: 2, symptom: 1, system: 1, country: 1, followup: 4, orderRef: 3, individual: -3 },
  decayMax: 1,
  maxAdjudications: 2,
};

export type Adjudicator = (card: ClusterCard, ticket: SignedTicket) => Promise<Adjudication>;

/** Evidence that says nothing about the cause on its own. */
const GENERIC_EVIDENCE = /^(follow-up|individual cause likely|symptom=(order_blocked|other))/;

const DOMINANT_FIELDS: DominantField[] = ['carrier', 'error_signature', 'symptom', 'system', 'carrier_country'];

/** Most common known value per field among members; ties go to the earliest member. */
export function dominantFields(sigs: Signature[]): Dominant {
  const out: Dominant = {};
  for (const f of DOMINANT_FIELDS) {
    const counts = new Map<string, number>();
    for (const s of sigs) {
      const v = fieldValue(s, f);
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    let best: string | undefined;
    let bestN = 0;
    for (const [v, n] of counts) if (n > bestN) [best, bestN] = [v, n]; // Map keeps insertion order = earliest first
    if (best) out[f] = best;
  }
  return out;
}

export interface ClusterState {
  id: string;
  members: SignedTicket[];
  lastActivity: number;
  history: ClusterEvent[];
}

/**
 * The instant tier's state. It is the source of truth: tickets are added one at a time with `addTicket`, and the
 * reconcile tier changes it only through `applyProposals`, which records every change.
 */
export interface EngineState {
  clusters: ClusterState[];
  decisions: Map<string, Decision>;
  order: string[]; // ticket ids in processing order
  seq: number;
  proposals: AppliedProposal[];
}

export function newEngineState(): EngineState {
  return { clusters: [], decisions: new Map(), order: [], seq: 0, proposals: [] };
}

const timeOf = (t: SignedTicket) => Date.parse(t.ticket.created);
const norm = (s: string) => s.trim().toLowerCase();

/**
 * Same requester: the same account id when both tickets carry one (the app), else the same non-empty email (the
 * eval's data). A hidden email therefore never hides the requester.
 */
export function sameRequester(a: Requester, b: Requester): boolean {
  if (a.id && b.id) return a.id === b.id;
  const e = norm(a.email);
  return !!e && norm(b.email) === e;
}

/** Same organization: a shared organization id when both carry ids (JSM organizations), else the same org name. */
export function sameOrg(a: Requester, b: Requester): boolean {
  if (a.orgIds && b.orgIds) return a.orgIds.some((x) => b.orgIds!.includes(x));
  const o = norm(a.org);
  return !!o && norm(b.org) === o;
}

/** True when the ticket is a follow-up and someone with the same email or org in the cluster wrote within the window. */
export function followupMatch(t: SignedTicket, members: SignedTicket[], windowH: number): boolean {
  return followupKind(t, members, windowH) !== null;
}

/** 'email' when the same requester wrote in the cluster within the window, 'org' when only the same org did. */
export function followupKind(t: SignedTicket, members: SignedTicket[], windowH: number): 'email' | 'org' | null {
  if (!t.signature?.is_followup) return null;
  const now = timeOf(t);
  let kind: 'email' | 'org' | null = null;
  for (const m of members) {
    const dt = now - timeOf(m);
    if (dt < 0 || dt > windowH * HOUR) continue;
    if (sameRequester(t.ticket.requester, m.ticket.requester)) return 'email';
    if (sameOrg(t.ticket.requester, m.ticket.requester)) kind = 'org';
  }
  return kind;
}

const normRef = (r: string) => r.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * A reference is a shop's own order number unless it has a recognised global format: two shops can both have order
 * "1001" or "ORD-1001", so such a reference matches only within one customer. Global formats (a UPS 1Z number, a
 * UPU S10 parcel number like "6A123456789FR", or a long all-digit carrier tracking number) match across customers.
 */
export const globalRef = (r: string) => /^1Z[0-9A-Z]{16}$/.test(r) || /^[0-9A-Z]{2}\d{9}[A-Z]{2}$/.test(r) || /^\d{12,}$/.test(r);

/** Ids of cluster members (within the window) that quote one of the ticket's order references. */
export function sharedRefs(t: SignedTicket, members: SignedTicket[], windowH: number): string[] {
  const mine = new Set((t.signature?.order_refs ?? []).map(normRef).filter((r) => r.length >= 4));
  if (!mine.size) return [];
  const now = timeOf(t);
  const me = t.ticket.requester;
  return members
    .filter((m) => {
      const dt = now - timeOf(m);
      if (dt < 0 || dt > windowH * HOUR) return false;
      const sameCustomer = sameOrg(me, m.ticket.requester) || sameRequester(me, m.ticket.requester);
      return (m.signature?.order_refs ?? []).some((r) => {
        const x = normRef(r);
        return mine.has(x) && (globalRef(x) || sameCustomer);
      });
    })
    .map((m) => m.ticket.id);
}

export interface Scored {
  score: number;
  evidence: string[];
  vetoes: string[];
  eligible: boolean;
  /** Same-org or same-requester follow-up. */
  followup: boolean;
  /** Members that quote one of the ticket's order references. */
  refs: string[];
}

/** Vetoes and evidence of one ticket against one cluster. Pure. */
export function scoreAgainst(t: SignedTicket, c: { members: SignedTicket[]; lastActivity: number }, p: EngineParams): Scored {
  const sig = t.signature!;
  const now = timeOf(t);
  const sigs = c.members.map((m) => m.signature!).filter(Boolean);
  const dom = dominantFields(sigs);
  const fuKind = followupKind(t, c.members, p.followupWindowH);
  const fu = fuKind !== null;
  const refs = sharedRefs(t, c.members, p.followupWindowH);
  const age = now - c.lastActivity;
  // A negative age (a cluster active after the ticket) is never "open": a late ticket must not join its future.
  const open = age >= 0 && age <= p.openWindowH * HOUR;
  // A one-off is one person's problem: only that requester's follow-up, or a ticket quoting the same order,
  // continues it. A colleague from the same org writing "still blocked" is not enough.
  const continuation = fuKind === 'email' || refs.length > 0;
  const v = vetoes(sig, dom, continuation);
  // Two different shop connectors are two incidents, whatever else they share (the reconcile rules say the same).
  if (systemsIncompatible(sig.system, dom.system)) v.push(`systems differ (${sig.system} vs ${dom.system})`);
  if (!continuation && sigs.length > 0 && sigs.every((s) => s.individual_cause_likely)) {
    v.push('cluster is one person\'s problem (all members individual)');
  }
  const w = p.weights;
  const evidence: string[] = [];
  let score = 0;
  const same = (f: DominantField, weight: number) => {
    const a = fieldValue(sig, f);
    if (a && a === dom[f]) {
      score += weight;
      evidence.push(`${f}=${a}`);
    }
  };
  const blind = carrierBlind(sig.symptom, dom.symptom as Signature['symptom'] | undefined);
  same('error_signature', w.error);
  if (!blind) same('carrier', w.carrier);
  if (sig.symptom === dom.symptom) {
    score += w.symptom;
    evidence.push(`symptom=${sig.symptom}`);
  }
  same('system', w.system);
  if (!blind) same('carrier_country', w.country);
  if (fu) {
    score += w.followup;
    evidence.push('follow-up from same requester or org');
  }
  if (refs.length) {
    score += w.orderRef;
    evidence.push(`same order ref as ${refs.slice(0, 3).join(', ')}`);
  }
  if (sig.individual_cause_likely) {
    score += w.individual;
    evidence.push('individual cause likely');
  }
  const decay = p.decayMax * Math.min(1, Math.max(0, age) / (p.openWindowH * HOUR));
  score -= decay;
  return { score: Math.round(score * 100) / 100, evidence, vetoes: v, eligible: open || fu || refs.length > 0, followup: fu, refs };
}

/**
 * The cluster as the adjudicator sees it: shared fields and up to 8 members. When a ticket is given, members from
 * the same org or quoting the same order come first, so a vague follow-up can be checked against what it follows.
 */
export function clusterCard(members: SignedTicket[], t?: SignedTicket, evidence?: string[]): ClusterCard {
  const sigs = members.map((m) => m.signature!).filter(Boolean);
  let pick: SignedTicket[];
  if (members.length <= 8) pick = members;
  else {
    const refs = t ? new Set((t.signature?.order_refs ?? []).map(normRef)) : new Set<string>();
    const related = members.filter(
      (m) => (t && sameOrg(t.ticket.requester, m.ticket.requester)) || (m.signature?.order_refs ?? []).some((r) => refs.has(normRef(r))),
    );
    const chosen = new Set<SignedTicket>([members[0]!, ...related.slice(-3)]);
    for (const m of [...members].reverse()) {
      if (chosen.size >= 8) break;
      chosen.add(m);
    }
    pick = members.filter((m) => chosen.has(m));
  }
  return {
    shared: dominantFields(sigs),
    size: members.length,
    members: pick.map((m) => ({
      id: m.ticket.id,
      created: m.ticket.created,
      org: m.ticket.requester.org,
      site: m.ticket.site,
      gist: m.signature?.gist_en ?? m.ticket.summary,
      ...(m.signature?.order_refs.length ? { order_refs: m.signature.order_refs.slice(0, 5) } : {}),
    })),
    ...(evidence ? { asked_because: evidence } : {}),
  };
}

function whyText(s: Scored, adj?: Adjudication): string {
  const parts = [`shared: ${s.evidence.filter((e) => e !== 'individual cause likely').join(', ') || 'none'}`];
  parts.push(`score ${s.score}`);
  if (adj) parts.push(`adjudicated: ${adj.reason}`);
  return parts.join('; ');
}

export interface AddOptions {
  params?: EngineParams;
  adjudicate?: Adjudicator;
}

/** Add one ticket to the instant tier. Tickets must arrive in `created` order. */
export async function addTicket(state: EngineState, t: SignedTicket, opts: AddOptions = {}): Promise<Decision> {
  const p = opts.params ?? DEFAULT_PARAMS;
  const now = timeOf(t);
  const clusters = state.clusters;
  const open = () => {
    const c: ClusterState = { id: `C${++state.seq}`, members: [t], lastActivity: now, history: [] };
    clusters.push(c);
    return c;
  };
  const record = (d: Decision) => {
    state.decisions.set(d.ticketId, d);
    state.order.push(d.ticketId);
    return d;
  };
  if (t.needs_look || !t.signature) {
    const c = open();
    return record({ ticketId: t.ticket.id, joined: null, clusterId: c.id, why: null, candidates: [], needs_look: true });
  }

  const cands: (Candidate & { s: Scored; c: ClusterState; past: SignedTicket[] })[] = [];
  for (const c of clusters) {
    // A needs_look ticket is never joined silently; once the reconcile tier has placed it (listed), its cluster is fair.
    if (c.members.every((m) => m.needs_look || !m.signature)) continue;
    // A ticket processed late is scored only against the members that existed when it was created. A cluster made
    // only of later tickets is its future: never a candidate.
    const past = c.members.filter((m) => timeOf(m) <= now);
    if (!past.length) continue;
    const asOf = past.length === c.members.length && c.lastActivity <= now ? c : { members: past, lastActivity: Math.max(...past.map(timeOf)) };
    const s = scoreAgainst(t, asOf, p);
    if (!s.eligible) continue;
    cands.push({ clusterId: c.id, score: s.score, vetoes: s.vetoes, evidence: s.evidence, s, c, past });
  }
  cands.sort((a, b) => b.score - a.score || b.c.lastActivity - a.c.lastActivity);
  let live = cands.filter((x) => x.vetoes.length === 0);

  // A "still blocked" follow-up tied only by its org is ambiguous when the org has more than one open thread:
  // we cannot tell which one it chases, so it is not linked by org alone.
  let note: string | undefined;
  const orgThreads = live.filter((x) => x.s.followup);
  if (orgThreads.length >= 2) {
    const orgOnly = (x: (typeof live)[number]) => x.s.followup && x.s.refs.length === 0 && x.evidence.every((e) => GENERIC_EVIDENCE.test(e));
    const dropped = live.filter(orgOnly);
    if (dropped.length) {
      live = live.filter((x) => !orgOnly(x));
      note = `ambiguous follow-up: the org has ${orgThreads.length} open threads (${orgThreads.map((x) => x.clusterId).join(', ')}) and nothing but the org ties this ticket to ${dropped.map((x) => x.clusterId).join(', ')}`;
    }
  }

  let chosen: (typeof cands)[number] | undefined;
  let adjUsed: Adjudication | undefined;
  const best = live[0];
  if (best && best.score >= p.join) {
    chosen = best;
  } else if (opts.adjudicate) {
    const band = live.filter((x) => x.score >= p.ask && x.score < p.join).slice(0, p.maxAdjudications);
    for (const x of band) {
      const adj = await opts.adjudicate(clusterCard(x.past, t, x.evidence), t);
      x.adjudication = adj;
      if (adj.same_cause === 'yes') {
        chosen = x;
        adjUsed = adj;
        break;
      }
    }
  }

  const top = cands.slice(0, 5).map(({ s: _s, c: _c, past: _p, ...rest }) => rest);
  if (chosen) {
    chosen.c.members.push(t);
    chosen.c.lastActivity = Math.max(chosen.c.lastActivity, now);
    return record({
      ticketId: t.ticket.id,
      joined: chosen.c.id,
      clusterId: chosen.c.id,
      why: whyText(chosen.s, adjUsed),
      candidates: top,
      needs_look: false,
    });
  }
  const c = open();
  return record({ ticketId: t.ticket.id, joined: null, clusterId: c.id, why: null, candidates: top, needs_look: false, ...(note ? { note } : {}) });
}

/** A plain copy of the state for callers and the UI. */
export function snapshot(state: EngineState): GroupingResult {
  return {
    clusters: state.clusters.map((c) => ({
      id: c.id,
      members: c.members.map((m) => m.ticket.id),
      lastActivity: c.lastActivity,
      ...(c.history.length ? { history: c.history.map((h) => ({ ...h })) } : {}),
    })),
    decisions: state.order.map((id) => state.decisions.get(id)!),
    ...(state.proposals.length ? { proposals: [...state.proposals] } : {}),
  };
}

/**
 * Incremental grouping in `created` order. Deterministic given signatures and adjudications.
 * Without an adjudicator, the ASK band does not join.
 */
export async function groupTickets(input: SignedTicket[], opts: AddOptions = {}): Promise<GroupingResult> {
  const state = newEngineState();
  for (const t of sortByTime(input)) await addTicket(state, t, opts);
  return snapshot(state);
}

export function sortByTime(input: SignedTicket[]): SignedTicket[] {
  return [...input].sort((a, b) => timeOf(a) - timeOf(b) || a.ticket.id.localeCompare(b.ticket.id));
}

// ---- Applying reconcile proposals ----

/** Hard-rule conflicts between two groups of tickets, as warnings for the agent. */
export function conflictWarnings(a: SignedTicket[], b: SignedTicket[]): string[] {
  const sa = a.map((m) => m.signature).filter((x): x is Signature => !!x);
  const sb = b.map((m) => m.signature).filter((x): x is Signature => !!x);
  if (!sa.length || !sb.length) return [];
  const da = dominantFields(sa);
  const db = dominantFields(sb);
  const out: string[] = [];
  const blind = carrierBlind(da.symptom as Signature['symptom'], db.symptom as Signature['symptom'] | undefined);
  const checks: [DominantField, string][] = [
    ['carrier', 'carriers differ'],
    ['carrier_country', 'countries differ'],
    ['error_signature', 'errors differ'],
  ];
  for (const [f, label] of checks) {
    if (blind && f !== 'error_signature') continue;
    const x = da[f];
    const y = db[f];
    if (x && y && x !== y) out.push(`${label} (${x} vs ${y})`);
  }
  return out;
}

/** Shop connectors are separate systems: a Shopify break and a PrestaShop break are two incidents. */
const SHOP_CONNECTORS: ReadonlySet<string> = new Set(['shopify', 'prestashop', 'woocommerce']);
/** Systems whose name alone identifies a failure (unlike wms/tms, which every label or order touches). */
const IDENTIFYING_SYSTEMS: ReadonlySet<string> = new Set([...SHOP_CONNECTORS, 'email', 'printer']);

export function systemsIncompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a !== b && SHOP_CONNECTORS.has(a) && SHOP_CONNECTORS.has(b);
}

/** A cluster keeps at most this many history events (newest), and a merge records at most this many ids per side. */
export const HISTORY_MAX = 50;

const sigsOf = (g: SignedTicket[]) => g.map((m) => m.signature).filter((x): x is Signature => !!x);
const isOneOff = (s: Signature) => ONE_OFF_SYMPTOMS.has(s.symptom) || s.individual_cause_likely;

/**
 * The ticket continues a thread in the group: the same requester's follow-up, or the same order (see sharedRefs).
 * Time windows do not apply here: an agent or a pass is looking at the whole window at once.
 */
function continues(t: SignedTicket, group: SignedTicket[]): boolean {
  const refs = new Set((t.signature?.order_refs ?? []).map(normRef).filter((r) => r.length >= 4));
  return group.some((m) => {
    if (m === t) return false;
    if (t.signature?.is_followup && sameRequester(t.ticket.requester, m.ticket.requester)) return true;
    const same = sameOrg(t.ticket.requester, m.ticket.requester) || sameRequester(t.ticket.requester, m.ticket.requester);
    return (m.signature?.order_refs ?? []).some((r) => {
      const x = normRef(r);
      return refs.has(x) && (globalRef(x) || same);
    });
  });
}

/**
 * Code-level rules for putting `moving` and `target` in one pile, independent of the model: conflicts the fields
 * show, and whether anything in the fields supports the join at all. Every line is a warning for the agent; a
 * proposal with any warning is never applied without one.
 */
export function joinWarnings(moving: SignedTicket[], target: SignedTicket[], opts: { wholeCluster?: boolean } = {}): string[] {
  const out: string[] = [];
  const unread = moving.filter((m) => m.needs_look || !m.signature);
  for (const m of unread) out.push(`${m.ticket.id} was not read (needs a look); an agent places it`);
  for (const m of target.filter((x) => x.needs_look || !x.signature)) out.push(`${m.ticket.id} in the target pile was not read; an agent decides`);
  const sa = sigsOf(moving);
  const sb = sigsOf(target);
  if (!sa.length || !sb.length) {
    if (!unread.length) out.push('nothing in the requests’ fields ties them together; only the model says so');
    return out;
  }
  const da = dominantFields(sa);
  const db = dominantFields(sb);
  out.push(...conflictWarnings(target, moving));
  const symA = da.symptom as Signature['symptom'] | undefined;
  const symB = db.symptom as Signature['symptom'] | undefined;
  if (symA && symB && familiesDisjoint(symA, symB)) out.push(`symptom families disjoint (${symA} vs ${symB})`);
  if (systemsIncompatible(da.system, db.system)) out.push(`systems differ (${da.system} vs ${db.system})`);
  // One-offs: a whole cluster is a one-off when its dominant symptom is one, or every member is individual (the
  // instant tier's rule); a moving ticket is one when its own signature says so. A continuation lifts the rule.
  if (opts.wholeCluster) {
    for (const [g, sigs, d] of [[moving, sa, symA], [target, sb, symB]] as const) {
      const oneOff = (d && ONE_OFF_SYMPTOMS.has(d)) || sigs.every((x) => x.individual_cause_likely);
      if (oneOff && !g.some((m) => continues(m, g === moving ? target : moving))) out.push(`${g.map((m) => m.ticket.id).slice(0, 3).join(', ')} look like a one-off (${d ?? 'individual cause'})`);
    }
  } else {
    for (const m of moving) {
      if (m.signature && isOneOff(m.signature) && !continues(m, target)) out.push(`${m.ticket.id} looks like a one-off (${m.signature.individual_cause_likely ? 'individual cause' : m.signature.symptom})`);
    }
    const tb = db.symptom as Signature['symptom'] | undefined;
    if (tb && ONE_OFF_SYMPTOMS.has(tb) && !moving.some((m) => continues(m, target))) out.push(`the target is a one-off (${tb})`);
  }
  // Positive support: a shared error class, a shared carrier with a shared destination (a carrier alone is too
  // broad; unless the failure is carrier-agnostic), a shared identifying system, or a continuation (same requester's
  // follow-up, same order).
  const blind = carrierBlind(symA ?? 'other', symB);
  const supported =
    (!!da.error_signature && da.error_signature === db.error_signature) ||
    (!blind && !!da.carrier && da.carrier === db.carrier && !!da.carrier_country && da.carrier_country === db.carrier_country) ||
    (!!da.system && da.system === db.system && IDENTIFYING_SYSTEMS.has(da.system)) ||
    moving.some((m) => continues(m, target)) ||
    target.some((m) => continues(m, moving));
  if (!supported) out.push('nothing in the requests’ fields ties them together; only the model says so');
  return out;
}

/**
 * Code-level support for taking `t` out of a pile whose other members are `rest`: a veto the instant tier would
 * raise, an unread ticket, or a one-off. Without one, the split is the model's say-so and an agent decides.
 */
export function leaveWarnings(t: SignedTicket, rest: SignedTicket[], clusterId: string): string[] {
  if (!rest.length || t.needs_look || !t.signature) return [];
  const sr = sigsOf(rest);
  if (!sr.length) return [];
  const cont = continues(t, rest);
  if (vetoes(t.signature, dominantFields(sr), cont).length) return [];
  if (isOneOff(t.signature) && !cont) return [];
  const d = dominantFields(sr);
  if (systemsIncompatible(t.signature.system, d.system)) return [];
  return [`nothing in the fields separates ${t.ticket.id} from ${clusterId}; only the model says so`];
}

export interface ApplyOptions {
  pass: number;
  /** Accept policy; eval accepts all. A declined proposal is still listed. */
  accept?: (p: Proposal, warnings: string[]) => boolean;
  /**
   * Ids the reconcile tier was shown. A proposal naming anything else is rejected, and so is one whose evidence is
   * empty or cites a ticket outside this set. Not set for an agent's own change.
   */
  shownTickets?: ReadonlySet<string>;
  shownClusters?: ReadonlySet<string>;
}

/** Clusters a proposal would delete (merged away, or emptied by its moves), in the state as it is now. */
export function clustersRemoved(p: Proposal, state: EngineState): string[] {
  if (p.op === 'merge') {
    const cs = [...new Set(p.cluster_ids)].map((id) => state.clusters.find((c) => c.id === id)).filter((c): c is ClusterState => !!c);
    if (cs.length < 2) return [];
    cs.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    return cs.slice(1).map((c) => c.id);
  }
  const leaving = new Set(p.ticket_ids);
  return state.clusters.filter((c) => c.id !== p.to_cluster && c.members.length > 0 && c.members.every((m) => leaving.has(m.ticket.id))).map((c) => c.id);
}

/** Takes one ticket out of the state (a deleted or moved request). Returns the cluster it left, or null. */
export function removeTicket(state: EngineState, id: string): string | null {
  const c = state.clusters.find((x) => x.members.some((m) => m.ticket.id === id));
  state.decisions.delete(id);
  state.order = state.order.filter((x) => x !== id);
  if (!c) return null;
  c.members = c.members.filter((m) => m.ticket.id !== id);
  if (c.members.length) c.lastActivity = Math.max(...c.members.map(timeOf));
  else state.clusters = state.clusters.filter((x) => x !== c);
  return c.id;
}

/**
 * Apply reconcile proposals to the instant tier, in order. Every proposal is listed in `state.proposals` with its
 * status; nothing changes silently. Merges keep each ticket's instant `why` and record the merge on the cluster.
 * Proposals that are invalid or touch a ticket already changed in this pass are rejected. Warnings carry every
 * code-level rule a proposal breaks and say when nothing but the model supports it (see joinWarnings).
 */
export function applyProposals(state: EngineState, proposals: Proposal[], opts: ApplyOptions): AppliedProposal[] {
  const out: AppliedProposal[] = [];
  const touched = new Set<string>();
  /** Clusters this pass merged into or created: their shape is not the one the model saw. */
  const reshaped = new Set<string>();
  const alias = new Map<string, string>(); // merged cluster id -> surviving id
  const byId = (id: string) => {
    let cur = id;
    while (alias.has(cur)) cur = alias.get(cur)!;
    return state.clusters.find((c) => c.id === cur);
  };
  const clusterOfTicket = (id: string) => state.clusters.find((c) => c.members.some((m) => m.ticket.id === id));
  const ticketById = (id: string) => clusterOfTicket(id)?.members.find((m) => m.ticket.id === id);
  const decide = (p: Proposal, status: AppliedProposal['status'], warnings: string[], detail?: string) => {
    const a: AppliedProposal = { pass: opts.pass, proposal: p, status, warnings, ...(detail ? { detail } : {}) };
    out.push(a);
    state.proposals.push(a);
  };
  /** A proposal that moves a ticket an earlier pass already moved is flagged: passes should not flip-flop silently. */
  const reversals = (ids: string[]): string[] =>
    ids.flatMap((id) => {
      const prev = state.decisions.get(id)?.reconciled?.filter((r) => r.pass < opts.pass) ?? [];
      const last = prev[prev.length - 1];
      return last ? [`${id} was moved by pass ${last.pass} (${last.op}); this changes it again`] : [];
    });
  const noteMove = (tid: string, p: Proposal, from: string, to: string) => {
    const d = state.decisions.get(tid);
    if (!d) return;
    d.clusterId = to;
    (d.reconciled ??= []).push({ pass: opts.pass, op: p.op, reason: p.reason, from, to });
  };
  /** A cluster's activity is its newest member's time, recomputed after every change (members may have left). */
  const relast = (c: ClusterState) => {
    c.members.sort((a, b) => timeOf(a) - timeOf(b) || a.ticket.id.localeCompare(b.ticket.id));
    if (c.members.length) c.lastActivity = Math.max(...c.members.map(timeOf));
  };
  const detach = (tid: string): { t: SignedTicket; from: ClusterState } | undefined => {
    const from = clusterOfTicket(tid);
    const t = from?.members.find((m) => m.ticket.id === tid);
    if (!from || !t) return undefined;
    from.members = from.members.filter((m) => m !== t);
    relast(from);
    return { t, from };
  };
  const dropEmpty = () => {
    state.clusters = state.clusters.filter((c) => c.members.length > 0);
  };
  const newCluster = (members: SignedTicket[]): ClusterState => {
    const c: ClusterState = { id: `C${++state.seq}`, members, lastActivity: Math.max(...members.map(timeOf)), history: [] };
    relast(c);
    state.clusters.push(c);
    reshaped.add(c.id);
    return c;
  };
  /**
   * Leaving warnings for tickets that would leave a pile, against the members they are separated from: what stays
   * (move, new_cluster: the selected tickets go together), or every other member (split: each ends up alone).
   */
  const leaving = (ids: string[], except?: ClusterState, each = false) =>
    ids.flatMap((id) => {
      const from = clusterOfTicket(id);
      const t = ticketById(id);
      if (!from || !t || from === except) return [];
      const rest = from.members.filter((m) => m !== t && (each || !ids.includes(m.ticket.id)));
      return leaveWarnings(t, rest, from.id);
    });

  for (const p of proposals) {
    const unseen = [
      ...(opts.shownTickets ? p.ticket_ids.filter((id) => !opts.shownTickets!.has(id)) : []),
      ...(opts.shownClusters ? [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])].filter((id) => !opts.shownClusters!.has(id)) : []),
    ];
    if (unseen.length) {
      decide(p, 'rejected', [], `names ids it was not shown: ${unseen.join(', ')}`);
      continue;
    }
    if (opts.shownTickets) {
      const badEvidence = p.evidence_ids.filter((id) => !opts.shownTickets!.has(id));
      if (!p.evidence_ids.length || badEvidence.length) {
        decide(p, 'rejected', [], badEvidence.length ? `cites evidence it was not shown: ${badEvidence.join(', ')}` : 'gives no evidence');
        continue;
      }
      // At least one piece of evidence must be a request the change affects: a moved ticket, or a member of a named
      // or target cluster. Evidence from an unrelated ticket does not support it.
      const affected = new Set([...p.ticket_ids, ...[...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])].flatMap((id) => byId(id)?.members.map((m) => m.ticket.id) ?? [])]);
      if (!p.evidence_ids.some((id) => affected.has(id))) {
        decide(p, 'rejected', [], 'its evidence names none of the requests it changes');
        continue;
      }
    }
    const tickets = [...new Set(p.ticket_ids)];
    const evidence = p.evidence_ids.filter((id) => !!ticketById(id));
    if (p.op === 'merge') {
      const cs = [...new Set(p.cluster_ids.map((id) => byId(id)).filter((c): c is ClusterState => !!c))];
      if (cs.length < 2 || cs.length !== new Set(p.cluster_ids).size) {
        decide(p, 'rejected', [], cs.length < 2 ? 'merge needs two existing, distinct clusters' : 'merge names a cluster that does not exist');
        continue;
      }
      if (cs.some((c) => c.members.some((m) => touched.has(m.ticket.id)))) {
        decide(p, 'rejected', [], 'conflict: a ticket in these clusters was already changed in this pass');
        continue;
      }
      cs.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
      const [keep, ...rest] = cs as [ClusterState, ...ClusterState[]];
      const warnings = [
        ...new Set([
          // Every pair of merged clusters, not only each against the survivor: incoming piles may conflict too.
          ...cs.flatMap((a, i) => cs.slice(i + 1).flatMap((b) => joinWarnings(b.members, a.members, { wholeCluster: true }))),
          ...reversals(rest.flatMap((c) => c.members.map((m) => m.ticket.id))),
        ]),
      ];
      if (opts.accept && !opts.accept(p, warnings)) {
        decide(p, 'declined', warnings);
        continue;
      }
      const merged = [keep, ...rest].map((c) => ({ id: c.id, members: c.members.map((m) => m.ticket.id) }));
      for (const c of rest) {
        for (const m of c.members) noteMove(m.ticket.id, p, c.id, keep.id);
        keep.members.push(...c.members);
        keep.history.push(...c.history.slice(-HISTORY_MAX));
        c.members = [];
        alias.set(c.id, keep.id);
      }
      relast(keep);
      keep.history.push({ pass: opts.pass, op: 'merge', reason: p.reason, evidence, merged: merged.map((m) => ({ id: m.id, members: m.members.slice(0, HISTORY_MAX) })) });
      keep.history = keep.history.slice(-HISTORY_MAX);
      // Every member of every merged cluster is changed by this pass: a later proposal may not touch them again.
      for (const m of keep.members) touched.add(m.ticket.id);
      reshaped.add(keep.id);
      dropEmpty();
      decide(p, 'applied', warnings);
      continue;
    }

    const known = tickets.filter((id) => !!ticketById(id));
    if (known.length !== tickets.length || !known.length) {
      decide(p, 'rejected', [], `unknown ticket ids: ${tickets.filter((id) => !ticketById(id)).join(', ') || 'none given'}`);
      continue;
    }
    if (known.some((id) => touched.has(id))) {
      decide(p, 'rejected', [], 'conflict: a ticket was already changed in this pass');
      continue;
    }
    const members = known.map((id) => ticketById(id)!);

    if (p.op === 'move') {
      const to = p.to_cluster ? byId(p.to_cluster) : undefined;
      if (!to) {
        decide(p, 'rejected', [], `unknown target cluster ${p.to_cluster ?? '(none)'}`);
        continue;
      }
      if (reshaped.has(to.id)) {
        decide(p, 'rejected', [], 'conflict: the target cluster was merged or created in this pass');
        continue;
      }
      const moving = known.filter((id) => clusterOfTicket(id) !== to);
      if (!moving.length) {
        decide(p, 'rejected', [], 'tickets are already in the target cluster');
        continue;
      }
      const movingT = moving.map((id) => ticketById(id)!);
      // Each moving ticket against the target, and against every other ticket moving with it: two incoming tickets
      // that conflict with each other must not land together because each matches the target alone.
      const incoming = movingT.flatMap((t, i) => movingT.slice(i + 1).flatMap((o) => conflictWarnings([t], [o])));
      const warnings = [...new Set([...movingT.flatMap((t) => joinWarnings([t], to.members)), ...incoming, ...leaving(moving, to), ...reversals(known)])];
      if (opts.accept && !opts.accept(p, warnings)) {
        decide(p, 'declined', warnings);
        continue;
      }
      for (const id of moving) {
        const { t, from } = detach(id)!;
        from.history.push({ pass: opts.pass, op: 'move', reason: p.reason, evidence, removed: [id] });
        to.members.push(t);
        noteMove(id, p, from.id, to.id);
        touched.add(id);
      }
      relast(to);
      to.history.push({ pass: opts.pass, op: 'move', reason: p.reason, evidence, added: moving });
      dropEmpty();
      decide(p, 'applied', warnings);
      continue;
    }

    if (p.op === 'split') {
      const splitting = known.filter((id) => (clusterOfTicket(id)?.members.length ?? 0) > 1);
      if (!splitting.length) {
        decide(p, 'rejected', [], 'tickets are already alone');
        continue;
      }
      // Splitting a ticket the instant tier tied in by the same order or the same requester undoes hard evidence.
      const tied = splitting.filter((id) => /same order ref|follow-up from same requester/.test(state.decisions.get(id)?.why ?? ''));
      const splitWarnings = [
        ...new Set([...reversals(splitting), ...tied.map((id) => `${id} was joined on hard evidence (same order or same requester)`), ...leaving(splitting, undefined, true)]),
      ];
      if (opts.accept && !opts.accept(p, splitWarnings)) {
        decide(p, 'declined', splitWarnings);
        continue;
      }
      for (const id of splitting) {
        const { t, from } = detach(id)!;
        from.history.push({ pass: opts.pass, op: 'split', reason: p.reason, evidence, removed: [id] });
        const c = newCluster([t]);
        c.history.push({ pass: opts.pass, op: 'split', reason: p.reason, evidence, added: [id] });
        noteMove(id, p, from.id, c.id);
        touched.add(id);
      }
      dropEmpty();
      decide(p, 'applied', splitWarnings);
      continue;
    }

    // new_cluster
    if (known.length < 2) {
      decide(p, 'rejected', [], 'a new cluster needs two or more tickets');
      continue;
    }
    const sources = new Set(known.map((id) => clusterOfTicket(id)!));
    if (sources.size === 1 && [...sources][0]!.members.length === known.length) {
      decide(p, 'rejected', [], 'these tickets already form a cluster');
      continue;
    }
    // Each ticket against all the others it would be grouped with, so a majority cannot hide a conflicting one.
    const warnings = [...new Set([...members.flatMap((t) => joinWarnings([t], members.filter((m) => m !== t))), ...leaving(known), ...reversals(known)])];
    if (opts.accept && !opts.accept(p, warnings)) {
      decide(p, 'declined', warnings);
      continue;
    }
    const moved = known.map((id) => detach(id)!);
    for (const { from } of moved) from.history.push({ pass: opts.pass, op: 'new_cluster', reason: p.reason, evidence, removed: known.filter((id) => moved.some((m) => m.from === from && m.t.ticket.id === id)) });
    const c = newCluster(moved.map((m) => m.t));
    c.history.push({ pass: opts.pass, op: 'new_cluster', reason: p.reason, evidence, added: known });
    for (const m of moved) noteMove(m.t.ticket.id, p, m.from.id, c.id);
    known.forEach((id) => touched.add(id));
    dropEmpty();
    decide(p, 'applied', warnings);
  }
  return out;
}
