import { carrierBlind, vetoes, fieldValue, type Dominant } from './vetoes.js';
import type {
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

interface ClusterState {
  id: string;
  members: SignedTicket[];
  lastActivity: number;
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

/**
 * Incremental grouping in `created` order. Deterministic given signatures and adjudications.
 * Without an adjudicator, the ASK band does not join.
 */
export async function groupTickets(
  input: SignedTicket[],
  opts: { params?: EngineParams; adjudicate?: Adjudicator } = {},
): Promise<GroupingResult> {
  const p = opts.params ?? DEFAULT_PARAMS;
  const tickets = [...input].sort((a, b) => timeOf(a) - timeOf(b) || a.ticket.id.localeCompare(b.ticket.id));
  const clusters: ClusterState[] = [];
  const decisions: Decision[] = [];
  let seq = 0;

  for (const t of tickets) {
    const now = timeOf(t);
    const open = () => {
      const c: ClusterState = { id: `C${++seq}`, members: [t], lastActivity: now };
      clusters.push(c);
      return c;
    };
    if (t.needs_look || !t.signature) {
      const c = open();
      decisions.push({ ticketId: t.ticket.id, joined: null, clusterId: c.id, why: null, candidates: [], needs_look: true });
      continue;
    }

    const cands: (Candidate & { s: Scored; c: ClusterState })[] = [];
    for (const c of clusters) {
      if (c.members.some((m) => m.needs_look || !m.signature)) continue; // never merged silently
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
      chosen.c.lastActivity = now;
      decisions.push({
        ticketId: t.ticket.id,
        joined: chosen.c.id,
        clusterId: chosen.c.id,
        why: whyText(chosen.s, adjUsed),
        candidates: top,
        needs_look: false,
      });
    } else {
      const c = open();
      decisions.push({ ticketId: t.ticket.id, joined: null, clusterId: c.id, why: null, candidates: top, needs_look: false, ...(note ? { note } : {}) });
    }
  }

  const out: Cluster[] = clusters.map((c) => ({ id: c.id, members: c.members.map((m) => m.ticket.id), lastActivity: c.lastActivity }));
  return { clusters: out, decisions };
}
