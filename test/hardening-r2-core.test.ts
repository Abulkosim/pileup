// Regression tests for the round-2 review findings that live in the core (review/r2-codex.md).
import { describe, expect, it } from 'vitest';
import { addTicket, applyProposals, newEngineState, sharedRefs, snapshot, type EngineState } from '../src/core/engine.js';
import { sanitizeProposals } from '../src/core/reconcile.js';
import type { Proposal, Requester, Signature, SignedTicket } from '../src/core/types.js';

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
const tk = (h: number, s: Partial<Signature> | null, who: Partial<Requester> = {}): SignedTicket => {
  const id = `R2-${++n}`;
  return {
    ticket: { id, created: new Date(T0 + h * 3_600_000).toISOString(), requester: { name: 'x', email: who.email ?? `${id}@example.test`, org: who.org ?? `Org ${id}` }, site: 'S', channel: 'portal', summary: id, description: '' },
    signature: s ? { ...base, ...s } : null,
    needs_look: s === null,
  };
};
const P = (p: Partial<Proposal>): Proposal => ({ op: 'merge', cluster_ids: [], ticket_ids: [], to_cluster: null, reason: 'r', evidence_ids: [], ...p });
const policy = { pass: 1, accept: (_p: Proposal, w: string[]) => w.length === 0 };
const gls = { carrier: 'GLS' as const, carrier_country: 'DE', error_signature: 'http_5xx', system: 'tms' as const };
const dpd = { carrier: 'DPD' as const, carrier_country: 'IT', error_signature: 'label_limit_exceeded', system: 'tms' as const };
const members = (st: EngineState) => snapshot(st).clusters.map((c) => c.members);
function state(groups: SignedTicket[][]): EngineState {
  const st = newEngineState();
  for (const g of groups) st.clusters.push({ id: `C${++st.seq}`, members: g, lastActivity: Math.max(...g.map((m) => Date.parse(m.ticket.created))), history: [] });
  return st;
}

describe('#12 a split that names every member is checked against the members it separates', () => {
  it('dissolving a consistent pile is held', () => {
    const a = tk(0, gls);
    const b = tk(1, gls);
    const st = state([[a, b]]);
    const [r] = applyProposals(st, [P({ op: 'split', ticket_ids: [a.ticket.id, b.ticket.id] })], policy);
    expect(r!.status).toBe('declined');
    expect(members(st)).toEqual([[a.ticket.id, b.ticket.id]]);
  });
});

describe('#13 batch joins check every member and every group', () => {
  it('a new_cluster with one conflicting ticket is held', () => {
    const a = tk(0, gls);
    const b = tk(1, gls);
    const c = tk(2, dpd);
    const st = state([[a], [b], [c]]);
    const [r] = applyProposals(st, [P({ op: 'new_cluster', ticket_ids: [a.ticket.id, b.ticket.id, c.ticket.id] })], policy);
    expect(r!.status).toBe('declined');
    expect(r!.warnings.join(' ')).toMatch(/carriers differ/);
  });
  it('a three-way merge whose incoming piles conflict with each other is held', () => {
    // C2 (GLS) and C3 (DPD) each share the error with C1 (no carrier), but conflict with each other.
    const err = { error_signature: 'http_5xx' };
    const st = state([[tk(0, err), tk(1, err)], [tk(2, { ...err, carrier: 'GLS' })], [tk(3, { ...err, carrier: 'DPD' })]]);
    const [r] = applyProposals(st, [P({ op: 'merge', cluster_ids: ['C1', 'C2', 'C3'] })], policy);
    expect(r!.status).toBe('declined');
    expect(r!.warnings.join(' ')).toMatch(/carriers differ/);
  });
  it('a move into a pile that holds an unread request is held', () => {
    const a = tk(0, gls);
    const u = tk(1, null);
    const m = tk(2, gls);
    const st = state([[a, u], [m]]);
    const [r] = applyProposals(st, [P({ op: 'move', ticket_ids: [m.ticket.id], to_cluster: 'C1' })], policy);
    expect(r!.status).toBe('declined');
    expect(r!.warnings.join(' ')).toMatch(/not read/);
  });
});

describe('#14 evidence must come from the requests the change affects; a carrier alone is not support', () => {
  it('a move citing only an unrelated ticket is rejected', () => {
    const a = tk(0, gls);
    const m = tk(1, gls);
    const other = tk(2, dpd);
    const st = state([[a], [m], [other]]);
    const ids = new Set([a.ticket.id, m.ticket.id, other.ticket.id]);
    const [r] = applyProposals(st, [P({ op: 'move', ticket_ids: [m.ticket.id], to_cluster: 'C1', evidence_ids: [other.ticket.id] })], { ...policy, shownTickets: ids, shownClusters: new Set(['C1', 'C2', 'C3']) });
    expect(r!.status).toBe('rejected');
    expect(r!.detail).toMatch(/evidence/);
  });
  it('a move tied only by the carrier is held', () => {
    const a = tk(0, { carrier: 'GLS' });
    const m = tk(1, { carrier: 'GLS' });
    const st = state([[a], [m]]);
    const [r] = applyProposals(st, [P({ op: 'move', ticket_ids: [m.ticket.id], to_cluster: 'C1' })], policy);
    expect(r!.status).toBe('declined');
    expect(r!.warnings.join(' ')).toMatch(/only the model/);
  });
});

describe('#15 different shop connectors never auto-join on the instant path', () => {
  it('a PrestaShop import outage does not join a Shopify one, even with the same error and order', async () => {
    const st = newEngineState();
    const who = { org: 'Shop A' };
    await addTicket(st, tk(0, { symptom: 'order_not_imported', system: 'shopify', error_signature: 'orders_not_received', order_refs: ['#10042'] }, who));
    const d = await addTicket(st, tk(1, { symptom: 'order_not_imported', system: 'prestashop', error_signature: 'orders_not_received', order_refs: ['#10042'] }, who));
    expect(d.joined).toBeNull();
    expect(d.candidates[0]!.vetoes.join(' ')).toMatch(/systems differ/);
  });
});

describe('#16 merchant order numbers are scoped to the customer', () => {
  it('ORD-1001 at two shops is not shared evidence; a global tracking number is', () => {
    const a = tk(0, { order_refs: ['ORD-1001', '1Z999AA10123456784'] }, { org: 'Shop A' });
    const b = tk(1, { order_refs: ['ORD-1001'] }, { org: 'Shop B' });
    const c = tk(2, { order_refs: ['1Z999AA10123456784'] }, { org: 'Shop C' });
    expect(sharedRefs(b, [a], 168)).toEqual([]);
    expect(sharedRefs(c, [a], 168)).toEqual([a.ticket.id]);
  });
});

describe('#4 a cluster history stays bounded', () => {
  it('a merge keeps at most HISTORY_MAX events', () => {
    const st = state([[tk(0, gls)], [tk(1, gls)]]);
    st.clusters[1]!.history = Array.from({ length: 200 }, (_, i) => ({ pass: i, op: 'move' as const, reason: 'x', evidence: [], added: ['A'] }));
    applyProposals(st, [P({ op: 'merge', cluster_ids: ['C1', 'C2'] })], { pass: 300 });
    expect(st.clusters[0]!.history.length).toBeLessThanOrEqual(50);
    expect(st.clusters[0]!.history.at(-1)!.pass).toBe(300);
  });
});

describe('#27 a malformed model response is not an empty review', () => {
  it('a missing or non-array proposals field throws; an explicit empty list is fine', () => {
    expect(() => sanitizeProposals({})).toThrow(/proposals/);
    expect(() => sanitizeProposals({ proposals: 'none' })).toThrow(/proposals/);
    expect(() => sanitizeProposals(null)).toThrow();
    expect(sanitizeProposals({ proposals: [] }).proposals).toEqual([]);
  });
});

// ---------------------------------------------------------------- round 3 (review/r3-backend-codex.md)

describe('r3 #13 a move checks incoming tickets against each other', () => {
  it('two lone tickets with different carriers moving into a carrier-less pile are held', () => {
    const err = { error_signature: 'http_5xx' };
    const a = tk(0, err);
    const b = tk(1, err);
    const g = tk(2, { ...err, carrier: 'GLS' });
    const d = tk(3, { ...err, carrier: 'DPD' });
    const st = state([[a, b], [g], [d]]);
    const [r] = applyProposals(st, [P({ op: 'move', ticket_ids: [g.ticket.id, d.ticket.id], to_cluster: 'C1' })], policy);
    expect(r!.status).toBe('declined');
    expect(r!.warnings.join(' ')).toMatch(/carriers differ/);
  });
});

describe('r3 #15 a reference the text supports only by its number stays local', () => {
  it('the model-added prefix is dropped, so it cannot match across customers', async () => {
    const { withTextRefs } = await import('../src/core/signature.js');
    const t = { id: 'X', created: '2026-12-01T08:00:00Z', requester: { name: 'x', email: 'x@x.test', org: 'A' }, site: '', channel: 'portal', summary: 'parcel 123456789 lost', description: '' };
    // "AB123456789FR" would read as a global S10 number, but only "123456789" is in the text.
    expect(withTextRefs({ ...base, order_refs: ['AB123456789FR', 'VP-123456789'] }, t).order_refs).toEqual(['123456789', 'VP-123456789']);
  });
});
