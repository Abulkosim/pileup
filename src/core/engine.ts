import { carrierBlind, vetoes, fieldValue, type Dominant } from './vetoes.js';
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
  Signature,
  SignedTicket,
} from './types.js';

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

/** True when the ticket is a follow-up and someone with the same email or org in the cluster wrote within the window. */
export function followupMatch(t: SignedTicket, members: SignedTicket[], windowH: number): boolean {
  return followupKind(t, members, windowH) !== null;
}

/** 'email' when the same requester wrote in the cluster within the window, 'org' when only the same org did. */
export function followupKind(t: SignedTicket, members: SignedTicket[], windowH: number): 'email' | 'org' | null {
  if (!t.signature?.is_followup) return null;
  const now = timeOf(t);
  const email = norm(t.ticket.requester.email);
  const org = norm(t.ticket.requester.org);
  let kind: 'email' | 'org' | null = null;
  for (const m of members) {
    const dt = now - timeOf(m);
    if (dt < 0 || dt > windowH * HOUR) continue;
    if (email && norm(m.ticket.requester.email) === email) return 'email';
    if (org && norm(m.ticket.requester.org) === org) kind = 'org';
  }
  return kind;
}

const normRef = (r: string) => r.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Ids of cluster members (within the window) that quote one of the ticket's order references. */
export function sharedRefs(t: SignedTicket, members: SignedTicket[], windowH: number): string[] {
  const mine = new Set((t.signature?.order_refs ?? []).map(normRef).filter((r) => r.length >= 4));
  if (!mine.size) return [];
  const now = timeOf(t);
  return members
    .filter((m) => {
      const dt = now - timeOf(m);
      return dt >= 0 && dt <= windowH * HOUR && (m.signature?.order_refs ?? []).some((r) => mine.has(normRef(r)));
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
  const open = age <= p.openWindowH * HOUR;
  // A one-off is one person's problem: only that requester's follow-up, or a ticket quoting the same order,
  // continues it. A colleague from the same org writing "still blocked" is not enough.
  const continuation = fuKind === 'email' || refs.length > 0;
  const v = vetoes(sig, dom, continuation);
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
    const org = t ? norm(t.ticket.requester.org) : '';
    const refs = t ? new Set((t.signature?.order_refs ?? []).map(normRef)) : new Set<string>();
    const related = members.filter(
      (m) => (org && norm(m.ticket.requester.org) === org) || (m.signature?.order_refs ?? []).some((r) => refs.has(normRef(r))),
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

  const cands: (Candidate & { s: Scored; c: ClusterState })[] = [];
  for (const c of clusters) {
    // A needs_look ticket is never joined silently; once the reconcile tier has placed it (listed), its cluster is fair.
    if (c.members.every((m) => m.needs_look || !m.signature)) continue;
    const s = scoreAgainst(t, c, p);
    if (!s.eligible) continue;
    cands.push({ clusterId: c.id, score: s.score, vetoes: s.vetoes, evidence: s.evidence, s, c });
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
      const adj = await opts.adjudicate(clusterCard(x.c.members, t, x.evidence), t);
      x.adjudication = adj;
      if (adj.same_cause === 'yes') {
        chosen = x;
        adjUsed = adj;
        break;
      }
    }
  }

  const top = cands.slice(0, 5).map(({ s: _s, c: _c, ...rest }) => rest);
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

export interface ApplyOptions {
  pass: number;
  /** Accept policy; eval accepts all. A declined proposal is still listed. */
  accept?: (p: Proposal, warnings: string[]) => boolean;
  /** Ids the reconcile tier was shown. A proposal naming anything else is rejected. */
  shownTickets?: ReadonlySet<string>;
  shownClusters?: ReadonlySet<string>;
}

/**
 * Apply reconcile proposals to the instant tier, in order. Every proposal is listed in `state.proposals` with its
 * status; nothing changes silently. Merges keep each ticket's instant `why` and record the merge on the cluster.
 * Proposals that are invalid or touch a ticket already changed in this pass are rejected.
 */
export function applyProposals(state: EngineState, proposals: Proposal[], opts: ApplyOptions): AppliedProposal[] {
  const out: AppliedProposal[] = [];
  const touched = new Set<string>();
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
  const detach = (tid: string): { t: SignedTicket; from: ClusterState } | undefined => {
    const from = clusterOfTicket(tid);
    const t = from?.members.find((m) => m.ticket.id === tid);
    if (!from || !t) return undefined;
    from.members = from.members.filter((m) => m !== t);
    return { t, from };
  };
  const relast = (c: ClusterState) => {
    c.members.sort((a, b) => timeOf(a) - timeOf(b) || a.ticket.id.localeCompare(b.ticket.id));
    c.lastActivity = Math.max(...c.members.map(timeOf), c.lastActivity);
  };
  const dropEmpty = () => {
    state.clusters = state.clusters.filter((c) => c.members.length > 0);
  };
  const newCluster = (members: SignedTicket[]): ClusterState => {
    const c: ClusterState = { id: `C${++state.seq}`, members, lastActivity: Math.max(...members.map(timeOf)), history: [] };
    relast(c);
    state.clusters.push(c);
    return c;
  };

  for (const p of proposals) {
    const unseen = [
      ...(opts.shownTickets ? p.ticket_ids.filter((id) => !opts.shownTickets!.has(id)) : []),
      ...(opts.shownClusters ? [...p.cluster_ids, ...(p.to_cluster ? [p.to_cluster] : [])].filter((id) => !opts.shownClusters!.has(id)) : []),
    ];
    if (unseen.length) {
      decide(p, 'rejected', [], `names ids it was not shown: ${unseen.join(', ')}`);
      continue;
    }
    const tickets = [...new Set(p.ticket_ids)];
    const evidence = p.evidence_ids.filter((id) => !!ticketById(id));
    if (p.op === 'merge') {
      const cs = [...new Set(p.cluster_ids.map((id) => byId(id)).filter((c): c is ClusterState => !!c))];
      if (cs.length < 2) {
        decide(p, 'rejected', [], 'merge needs two existing, distinct clusters');
        continue;
      }
      if (cs.some((c) => c.members.some((m) => touched.has(m.ticket.id)))) {
        decide(p, 'rejected', [], 'conflict: a ticket in these clusters was already changed in this pass');
        continue;
      }
      cs.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
      const [keep, ...rest] = cs as [ClusterState, ...ClusterState[]];
      const warnings = [...rest.flatMap((c) => conflictWarnings(keep.members, c.members)), ...reversals(rest.flatMap((c) => c.members.map((m) => m.ticket.id)))];
      if (opts.accept && !opts.accept(p, warnings)) {
        decide(p, 'declined', warnings);
        continue;
      }
      const merged = [keep, ...rest].map((c) => ({ id: c.id, members: c.members.map((m) => m.ticket.id) }));
      for (const c of rest) {
        for (const m of c.members) noteMove(m.ticket.id, p, c.id, keep.id);
        keep.members.push(...c.members);
        keep.history.push(...c.history);
        c.members = [];
        alias.set(c.id, keep.id);
      }
      relast(keep);
      keep.history.push({ pass: opts.pass, op: 'merge', reason: p.reason, evidence, merged });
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
      const moving = known.filter((id) => clusterOfTicket(id) !== to);
      if (!moving.length) {
        decide(p, 'rejected', [], 'tickets are already in the target cluster');
        continue;
      }
      const warnings = [...conflictWarnings(to.members, members), ...reversals(known)];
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
      const splitWarnings = [...reversals(splitting), ...tied.map((id) => `${id} was joined on hard evidence: ${state.decisions.get(id)!.why}`)];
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
    const warnings = [...conflictWarnings(members.slice(0, 1), members.slice(1)), ...reversals(known)];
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
