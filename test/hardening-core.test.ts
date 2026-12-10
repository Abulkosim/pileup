// Regression tests for the round-1 review findings that live in the core (review/r1-codex.md).
// Each test names its finding. They were written to fail on the code before the fix.
import { describe, expect, it } from 'vitest';
import { addTicket, applyProposals, followupKind, newEngineState, removeTicket, sharedRefs, snapshot, type EngineState } from '../src/core/engine.js';
import { llmAdjudicator } from '../src/core/adjudicate.js';
import { sanitizeProposals } from '../src/core/reconcile.js';
import { llmSignatureExtractor, withTextRefs } from '../src/core/signature.js';
import { isTransientLlmError, type Llm, type Proposal, type Requester, type Signature, type SignedTicket } from '../src/core/types.js';

const base: Signature = {
  lang: 'en',
  gist_en: 'labels fail',
  symptom: 'label_failure',
  carrier: null,
  carrier_country: null,
  system: null,
  error_signature: null,
  error_text: null,
  order_refs: [],
  sites: [],
  scope: 'unknown',
  is_followup: false,
  individual_cause_likely: false,
};
const T0 = Date.parse('2026-12-01T08:00:00Z');
let n = 0;
const tk = (h: number, s: Partial<Signature> | null, who: Partial<Requester> = {}, text = ''): SignedTicket => {
  const id = `H${++n}`;
  return {
    ticket: {
      id,
      created: new Date(T0 + h * 3_600_000).toISOString(),
      requester: { name: 'x', email: who.email ?? `${id}@example.test`, org: who.org ?? `Org ${id}`, ...(who.id ? { id: who.id } : {}), ...(who.orgIds ? { orgIds: who.orgIds } : {}) },
      site: 'Site 1',
      channel: 'portal',
      summary: `summary ${id}`,
      description: text,
    },
    signature: s ? { ...base, ...s } : null,
    needs_look: s === null,
  };
};
const P = (p: Partial<Proposal>): Proposal => ({ op: 'merge', cluster_ids: [], ticket_ids: [], to_cluster: null, reason: 'r', evidence_ids: [], ...p });
const members = (st: EngineState) => snapshot(st).clusters.map((c) => c.members);
const gls = { carrier: 'GLS' as const, carrier_country: 'DE', error_signature: 'http_5xx', system: 'tms' as const };

/** A GLS Germany pile (C1, two tickets), a DPD Italy pile (C2, two tickets) and a lone GLS ticket (C3). */
async function piles() {
  const st = newEngineState();
  const a = tk(0, gls);
  const b = tk(1, gls);
  const c = tk(2, { carrier: 'DPD', carrier_country: 'IT', error_signature: 'label_limit_exceeded', system: 'tms' });
  const d = tk(3, { carrier: 'DPD', carrier_country: 'IT', error_signature: 'label_limit_exceeded', system: 'tms' });
  const e = tk(4, { ...gls, symptom: 'order_blocked' });
  for (const t of [a, b, c, d]) await addTicket(st, t);
  st.clusters.push({ id: `C${++st.seq}`, members: [e], lastActivity: Date.parse(e.ticket.created), history: [] });
  st.decisions.set(e.ticket.id, { ticketId: e.ticket.id, joined: null, clusterId: `C${st.seq}`, why: null, candidates: [], needs_look: false });
  expect(members(st)).toEqual([[a.ticket.id, b.ticket.id], [c.ticket.id, d.ticket.id], [e.ticket.id]]);
  return { st, a, b, c, d, e };
}

describe('#18 a merge marks every member of every cluster it touches', () => {
  it('rejects a later split of a just-merged ticket and a second merge of the result', async () => {
    const { st, b, c } = await piles();
    const res = applyProposals(
      st,
      [
        P({ op: 'merge', cluster_ids: ['C1', 'C3'] }),
        P({ op: 'split', ticket_ids: [b.ticket.id] }),
        P({ op: 'merge', cluster_ids: ['C1', 'C2'] }),
        P({ op: 'move', ticket_ids: [c.ticket.id], to_cluster: 'C1' }),
      ],
      { pass: 1 },
    );
    expect(res.map((r) => r.status)).toEqual(['applied', 'rejected', 'rejected', 'rejected']);
  });
});

describe('#17 proposals are validated whole', () => {
  it('rejects an oversized proposal instead of truncating it', () => {
    const ids = Array.from({ length: 201 }, (_, i) => `X-${i}`);
    const s = sanitizeProposals({ proposals: [{ op: 'split', cluster_ids: [], ticket_ids: ids, to_cluster: null, reason: 'r', evidence_ids: ['X-1'] }] });
    expect(s.proposals).toEqual([]);
    expect(s.dropped).toBe(1);
  });
  it('rejects a whole response with too many proposals', () => {
    const one = { op: 'split', cluster_ids: [], ticket_ids: ['X-1'], to_cluster: null, reason: 'r', evidence_ids: ['X-1'] };
    const s = sanitizeProposals({ proposals: Array.from({ length: 201 }, () => one) });
    expect(s.proposals).toEqual([]);
    expect(s.dropped).toBe(201);
  });
  it('rejects a proposal with a malformed id or fields its op does not use', () => {
    const s = sanitizeProposals({
      proposals: [
        { op: 'merge', cluster_ids: ['C1', 'C2', 3], ticket_ids: [], to_cluster: null, reason: 'x', evidence_ids: ['A-1'] },
        { op: 'merge', cluster_ids: ['C1', 'C2'], ticket_ids: ['A-1'], to_cluster: null, reason: 'x', evidence_ids: ['A-1'] },
        { op: 'move', cluster_ids: [], ticket_ids: ['A-1'], to_cluster: null, reason: 'x', evidence_ids: ['A-1'] },
        { op: 'move', cluster_ids: [], ticket_ids: ['A-1'], to_cluster: 'C1', reason: 'x', evidence_ids: ['A-1'] },
      ],
    });
    expect(s.dropped).toBe(3);
    expect(s.proposals).toHaveLength(1);
  });
  it('rejects evidence that cites an unshown ticket or no ticket at all', async () => {
    const { st, a, b, e } = await piles();
    const shown = new Set([a.ticket.id, e.ticket.id]);
    const res = applyProposals(
      st,
      [
        P({ op: 'move', ticket_ids: [e.ticket.id], to_cluster: 'C1', evidence_ids: [b.ticket.id] }),
        P({ op: 'move', ticket_ids: [e.ticket.id], to_cluster: 'C1', evidence_ids: [] }),
      ],
      { pass: 1, shownTickets: shown, shownClusters: new Set(['C1', 'C2', 'C3']) },
    );
    expect(res.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(res[0]!.detail).toMatch(/evidence/);
    expect(members(st)[2]).toEqual([e.ticket.id]);
  });
});

describe('#16 only code-supported proposals come without warnings', () => {
  const policy = { pass: 1, accept: (_p: Proposal, w: string[]) => w.length === 0 };
  it('holds a merge of a billing one-off into a delivery pile even with no field conflict', async () => {
    const st = newEngineState();
    const a = tk(0, { symptom: 'tracking_not_updating' });
    const b = tk(1, { symptom: 'tracking_not_updating' }, { email: a.ticket.requester.email });
    const billing = tk(2, { symptom: 'billing_question', individual_cause_likely: true });
    st.clusters.push({ id: 'C1', members: [a, b], lastActivity: T0, history: [] }, { id: 'C2', members: [billing], lastActivity: T0, history: [] });
    st.seq = 2;
    const [r] = applyProposals(st, [P({ op: 'merge', cluster_ids: ['C1', 'C2'] })], policy);
    expect(r!.status).toBe('declined');
    expect(r!.warnings.join(' ')).toMatch(/one-off/);
  });
  it('holds a move of an unread ticket', async () => {
    const { st } = await piles();
    const unread = tk(5, null);
    await addTicket(st, unread);
    const [r] = applyProposals(st, [P({ op: 'move', ticket_ids: [unread.ticket.id], to_cluster: 'C1' })], policy);
    expect(r!.status).toBe('declined');
    expect(r!.warnings.join(' ')).toMatch(/not read/);
  });
  it('holds a join the fields do not support, and a join across shop connectors', async () => {
    const st = newEngineState();
    const a = tk(0, { symptom: 'order_not_imported', system: 'shopify' });
    const b = tk(1, { symptom: 'order_not_imported', system: 'shopify' });
    const c = tk(2, { symptom: 'order_not_imported', system: 'prestashop' });
    const d = tk(3, { symptom: 'order_blocked' });
    st.clusters.push(
      { id: 'C1', members: [a, b], lastActivity: T0, history: [] },
      { id: 'C2', members: [c], lastActivity: T0, history: [] },
      { id: 'C3', members: [d], lastActivity: T0, history: [] },
    );
    st.seq = 3;
    const res = applyProposals(st, [P({ op: 'move', ticket_ids: [c.ticket.id], to_cluster: 'C1' }), P({ op: 'move', ticket_ids: [d.ticket.id], to_cluster: 'C1' })], policy);
    expect(res.map((r) => r.status)).toEqual(['declined', 'declined']);
    expect(res[0]!.warnings.join(' ')).toMatch(/systems differ/);
    expect(res[1]!.warnings.join(' ')).toMatch(/only the model/);
  });
  it('holds a split the fields do not support, and applies one they do', async () => {
    const { st, a, b } = await piles();
    const odd = tk(5, { carrier: 'GLS', carrier_country: 'DE', symptom: 'tracking_not_updating' });
    st.clusters[0]!.members.push(odd);
    const res = applyProposals(st, [P({ op: 'split', ticket_ids: [b.ticket.id] }), P({ op: 'split', ticket_ids: [odd.ticket.id] })], policy);
    expect(res.map((r) => r.status)).toEqual(['declined', 'applied']);
    expect(members(st)[0]).toEqual([a.ticket.id, b.ticket.id]);
  });
  it('applies a supported move without warnings', async () => {
    const { st, e } = await piles();
    const [r] = applyProposals(st, [P({ op: 'move', ticket_ids: [e.ticket.id], to_cluster: 'C1' })], policy);
    expect(r!.warnings).toEqual([]);
    expect(r!.status).toBe('applied');
  });
});

describe('#21 a late ticket never joins a cluster from its future', () => {
  it('ignores clusters whose members all arrived after it', async () => {
    const st = newEngineState();
    const later = tk(48, gls);
    await addTicket(st, later);
    const early = tk(0, gls); // processed late: created two days before the cluster it would join
    const d = await addTicket(st, early);
    expect(d.joined).toBeNull();
    expect(members(st)).toEqual([[later.ticket.id], [early.ticket.id]]);
  });
});

describe('#28 removing the newest member recomputes the source activity', () => {
  it('split, move and removal all leave the source at its newest remaining member', async () => {
    const st = newEngineState();
    const a = tk(0, gls);
    const b = tk(240, gls); // ten days later
    st.clusters.push({ id: 'C1', members: [a, b], lastActivity: Date.parse(b.ticket.created), history: [] });
    st.seq = 1;
    applyProposals(st, [P({ op: 'split', ticket_ids: [b.ticket.id] })], { pass: 1 });
    expect(st.clusters.find((c) => c.id === 'C1')!.lastActivity).toBe(Date.parse(a.ticket.created));
    const c = tk(1, gls);
    st.clusters.find((x) => x.id === 'C1')!.members.push(c);
    st.clusters.find((x) => x.id === 'C1')!.lastActivity = Date.parse(c.ticket.created);
    removeTicket(st, c.ticket.id);
    expect(st.clusters.find((x) => x.id === 'C1')!.lastActivity).toBe(Date.parse(a.ticket.created));
  });
});

describe('#20 order references', () => {
  it('a shop-local order number is matched only within the same customer', () => {
    const a = tk(0, { order_refs: ['#1001'] }, { org: 'Shop A' });
    const b = tk(1, { order_refs: ['#1001'] }, { org: 'Shop B' });
    const c = tk(2, { order_refs: ['#1001'] }, { org: 'Shop A' });
    expect(sharedRefs(b, [a], 168)).toEqual([]);
    expect(sharedRefs(c, [a], 168)).toEqual([a.ticket.id]);
  });
  it('a global tracking number still matches across customers', () => {
    const a = tk(0, { order_refs: ['1Z999AA10123456784'] }, { org: 'Shop A' });
    const b = tk(1, { order_refs: ['1Z999AA10123456784'] }, { org: 'Shop B' });
    expect(sharedRefs(b, [a], 168)).toEqual([a.ticket.id]);
  });
  it('keeps only references the ticket text supports', () => {
    const t = tk(0, null, {}, 'Order FB-4812 is stuck, idem 6012.');
    const sig = withTextRefs({ ...base, order_refs: ['FB-4812', 'FB-6012', 'ZZ-9999'] }, t.ticket);
    expect(sig.order_refs).toEqual(['FB-4812', 'FB-6012']);
  });
});

describe('#19 requester and organization identity', () => {
  const fu = { is_followup: true };
  it('the same account is the same requester whatever its email; an org matches by id, not by name', () => {
    const a = tk(0, gls, { id: 'acc-1', email: '', org: 'Gmail', orgIds: ['10'] });
    const sameAccount = tk(1, { ...gls, ...fu }, { id: 'acc-1', email: 'x@y.test', org: 'Gmail', orgIds: ['10'] });
    const otherOrg = tk(2, { ...gls, ...fu }, { id: 'acc-2', email: 'z@gmail.com', org: 'Gmail', orgIds: ['11'] });
    const sameOrg = tk(3, { ...gls, ...fu }, { id: 'acc-3', email: 'q@gmail.com', org: 'Other name', orgIds: ['10'] });
    expect(followupKind(sameAccount, [a], 168)).toBe('email');
    expect(followupKind(otherOrg, [a], 168)).toBeNull();
    expect(followupKind(sameOrg, [a], 168)).toBe('org');
  });
  it('a requester with no organization never matches by organization', () => {
    const a = tk(0, gls, { id: 'acc-1', org: '', orgIds: [] });
    const b = tk(1, { ...gls, ...fu }, { id: 'acc-2', org: '', orgIds: [] });
    expect(followupKind(b, [a], 168)).toBeNull();
  });
});

describe('#25 transient model failures are not stored as outcomes', () => {
  const failing = (status: number): Llm => ({
    callTool: async () => {
      throw Object.assign(new Error(`upstream ${status}`), { status });
    },
  });
  it('the extractor throws a transient error instead of returning needs_look', async () => {
    const t = tk(0, null);
    await expect(llmSignatureExtractor(failing(429))(t.ticket)).rejects.toSatisfy(isTransientLlmError);
    await expect(llmSignatureExtractor(failing(503))(t.ticket)).rejects.toSatisfy(isTransientLlmError);
    const bad: Llm = { callTool: async <T,>() => ({ args: { symptom: 'nonsense' } as T, usage: { input_tokens: 1, output_tokens: 1 } }) };
    expect((await llmSignatureExtractor(bad)(t.ticket)).needs_look).toBe(true);
  });
  it('the adjudicator throws a transient error instead of answering unsure', async () => {
    const t = tk(0, gls);
    await expect(llmAdjudicator(failing(429))({ shared: {}, size: 1, members: [] }, t)).rejects.toSatisfy(isTransientLlmError);
    const bad: Llm = { callTool: async <T,>() => ({ args: { same_cause: 'maybe' } as T, usage: { input_tokens: 1, output_tokens: 1 } }) };
    expect((await llmAdjudicator(bad)({ shared: {}, size: 1, members: [] }, t)).same_cause).toBe('unsure');
  });
});

describe('#26 a deleted request leaves the engine', () => {
  it('removeTicket drops the member, its decision and an emptied cluster', async () => {
    const { st, a, e } = await piles();
    expect(removeTicket(st, e.ticket.id)).toBe('C3');
    expect(st.clusters.some((c) => c.id === 'C3')).toBe(false);
    expect(st.decisions.has(e.ticket.id)).toBe(false);
    expect(st.order).not.toContain(e.ticket.id);
    expect(removeTicket(st, 'NOPE')).toBeNull();
    expect(members(st)[0]).toContain(a.ticket.id);
  });
});
