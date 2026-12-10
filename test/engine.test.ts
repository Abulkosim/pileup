import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PARAMS, dominantFields, groupTickets, scoreAgainst, type Adjudicator } from '../src/core/engine.js';
import { familiesDisjoint, vetoes } from '../src/core/vetoes.js';
import { sanitizeSignature, textOrderRefs } from '../src/core/signature.js';
import type { Signature, SignedTicket } from '../src/core/types.js';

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
const sig = (p: Partial<Signature> = {}): Signature => ({ ...base, ...p });

const T0 = Date.parse('2026-12-01T08:00:00Z');
const at = (h: number) => new Date(T0 + h * 3_600_000).toISOString();
let n = 0;
const tk = (h: number, s: Partial<Signature> | null, who: { email?: string; org?: string } = {}): SignedTicket => {
  const id = `T${++n}`;
  return {
    ticket: {
      id,
      created: at(h),
      requester: { name: 'x', email: who.email ?? `${id}@example.test`, org: who.org ?? `Org ${id}` },
      site: 'Site 1',
      channel: 'portal',
      summary: id,
      description: '',
    },
    signature: s ? sig(s) : null,
    needs_look: s === null,
  };
};
const clustersOf = (r: Awaited<ReturnType<typeof groupTickets>>) => r.clusters.map((c) => c.members);

describe('vetoes', () => {
  it('different known carriers veto; "other" and null do not', () => {
    expect(vetoes(sig({ carrier: 'GLS' }), { carrier: 'DPD' }, false)).toHaveLength(1);
    expect(vetoes(sig({ carrier: 'other' }), { carrier: 'DPD' }, false)).toHaveLength(0);
    expect(vetoes(sig({ carrier: null }), { carrier: 'DPD' }, false)).toHaveLength(0);
    expect(vetoes(sig({ carrier: 'GLS' }), { carrier: 'GLS' }, false)).toHaveLength(0);
  });
  it('different known errors and countries veto', () => {
    expect(vetoes(sig({ error_signature: 'http_5xx' }), { error_signature: 'eori_missing' }, false)[0]).toMatch(/errors differ/);
    expect(vetoes(sig({ carrier_country: 'DE' }), { carrier_country: 'IT' }, false)[0]).toMatch(/countries differ/);
  });
  it('5xx and timeout are one class; invented errors never veto', () => {
    expect(vetoes(sig({ error_signature: 'timeout' }), { error_signature: 'unavailable' }, false)).toHaveLength(0);
    expect(vetoes(sig({ error_signature: 'parcel_list_invalid' }), { error_signature: 'label_limit_exceeded' }, false)).toHaveLength(0);
    expect(vetoes(sig({ error_signature: 'eori_missing' }), { error_signature: 'unavailable' }, false)).toHaveLength(1);
  });
  it('carrier and country are ignored for print, intake, stock, notification and access failures', () => {
    expect(vetoes(sig({ symptom: 'printing_failure', carrier: 'DPD' }), { symptom: 'printing_failure', carrier: 'GLS' }, false)).toHaveLength(0);
    expect(vetoes(sig({ symptom: 'notification_missing', carrier_country: 'US' }), { symptom: 'notification_missing', carrier_country: 'DE' }, false)).toHaveLength(0);
    expect(vetoes(sig({ symptom: 'label_failure', carrier: 'DPD' }), { symptom: 'label_failure', carrier: 'GLS' }, false)).toHaveLength(1);
    // printing vs label failure keeps the carrier
    expect(vetoes(sig({ symptom: 'printing_failure', carrier: 'DPD' }), { symptom: 'label_failure', carrier: 'GLS' }, false)).toHaveLength(1);
  });
  it('symptom families', () => {
    expect(familiesDisjoint('label_failure', 'tracking_not_updating')).toBe(true);
    expect(familiesDisjoint('label_failure', 'order_blocked')).toBe(false); // shipping
    expect(familiesDisjoint('order_not_imported', 'order_blocked')).toBe(false); // intake
    expect(familiesDisjoint('label_failure', 'order_not_imported')).toBe(true);
    expect(familiesDisjoint('other', 'stock_mismatch')).toBe(false);
    expect(vetoes(sig({ symptom: 'stock_mismatch' }), { symptom: 'notification_missing' }, false)).toHaveLength(1);
  });
  it('one-offs never group unless follow-ups', () => {
    expect(vetoes(sig({ symptom: 'address_issue' }), { symptom: 'label_failure' }, false)[0]).toMatch(/one-off/);
    expect(vetoes(sig({ symptom: 'label_failure' }), { symptom: 'how_to' }, false)[0]).toMatch(/one-off/);
    expect(vetoes(sig({ symptom: 'address_issue' }), { symptom: 'address_issue' }, true)).toHaveLength(0);
  });
});

describe('dominant fields and scoring', () => {
  it('most common known value, ties to the earliest', () => {
    const d = dominantFields([sig({ carrier: 'GLS' }), sig({ carrier: 'DPD' }), sig({ carrier: 'DPD' }), sig({ carrier: 'other' })]);
    expect(d.carrier).toBe('DPD');
    expect(dominantFields([sig({ carrier: 'GLS' }), sig({ carrier: 'DPD' })]).carrier).toBe('GLS');
    expect(dominantFields([sig({ carrier: 'other' })]).carrier).toBeUndefined();
  });
  it('evidence weights and decay', () => {
    const a = tk(0, { carrier: 'GLS', error_signature: 'http_5xx', system: 'tms', carrier_country: 'DE' });
    const b = tk(0, { carrier: 'GLS', error_signature: 'http_5xx', system: 'tms', carrier_country: 'DE' });
    // error 3 + carrier 2 + symptom 1 + system 1 + country 1 = 8, no decay at dt = 0
    expect(scoreAgainst(b, { members: [a], lastActivity: T0 }, DEFAULT_PARAMS).score).toBe(8);
    // half the window -> decay 0.5
    const c = tk(36, { carrier: 'GLS', error_signature: 'http_5xx', system: 'tms', carrier_country: 'DE' });
    expect(scoreAgainst(c, { members: [a], lastActivity: T0 }, DEFAULT_PARAMS).score).toBe(7.5);
    const d = tk(1, { carrier: 'GLS', individual_cause_likely: true });
    // carrier 2 + symptom 1 - 3 - 1/72
    expect(scoreAgainst(d, { members: [a], lastActivity: T0 }, DEFAULT_PARAMS).score).toBeCloseTo(-0.01, 2);
  });
});

describe('groupTickets', () => {
  it('joins one outage and keeps a same-carrier different-cause ticket apart', async () => {
    const out = sig({ carrier: 'GLS', carrier_country: 'DE', error_signature: 'http_5xx' });
    const a = tk(0, out);
    const b = tk(2, out);
    const c = tk(5, { carrier: 'GLS', carrier_country: 'IT', symptom: 'tracking_not_updating', error_signature: 'tracking_stale' });
    const d = tk(6, out);
    const r = await groupTickets([d, c, b, a]); // input order does not matter
    expect(clustersOf(r)).toEqual([[a.ticket.id, b.ticket.id, d.ticket.id], [c.ticket.id]]);
    const why = r.decisions.find((x) => x.ticketId === b.ticket.id)!.why!;
    expect(why).toMatch(/error_signature=unavailable/);
    expect(why).toMatch(/carrier=GLS/);
  });

  it('an address typo naming an outage carrier stays alone', async () => {
    const out = { carrier: 'GLS' as const, error_signature: 'http_5xx' };
    const a = tk(0, out);
    const b = tk(1, out);
    const typo = tk(2, { carrier: 'GLS', symptom: 'address_issue', individual_cause_likely: true });
    const r = await groupTickets([a, b, typo]);
    expect(clustersOf(r)).toEqual([[a.ticket.id, b.ticket.id], [typo.ticket.id]]);
  });

  it('closes a cluster after 72h, but a follow-up from the same org within 7 days still joins', async () => {
    const out = { carrier: 'DPD' as const, error_signature: 'label_limit_exceeded' };
    const a = tk(0, out, { org: 'Brand A' });
    const late = tk(80, out); // closed window, not a follow-up -> new cluster
    const fu = tk(100, { symptom: 'order_blocked', is_followup: true }, { org: 'brand a', email: 'x@brand-a.test' });
    const r = await groupTickets([a, late, fu]);
    // fu: follow-up 4 - decay... against a: 4 + 0 - 1 = 3 (< JOIN, so asks) -- with no adjudicator it stays alone
    expect(clustersOf(r)).toEqual([[a.ticket.id], [late.ticket.id], [fu.ticket.id]]);
    const yes: Adjudicator = async () => ({ same_cause: 'yes', reason: 'same requester chasing the same order' });
    const r2 = await groupTickets([a, late, fu], { adjudicate: yes });
    expect(clustersOf(r2)).toEqual([[a.ticket.id, fu.ticket.id], [late.ticket.id]]);
  });

  it('a ticket quoting an order already in a cluster joins it, even after the window', async () => {
    const out = { carrier: 'Colissimo' as const, error_signature: 'eori_missing', order_refs: ['FB-4902'] };
    // The same shop's own order number: it matches within that customer (#16 scopes merchant references).
    const a = tk(0, out, { org: 'Brand F' });
    const b = tk(1, { carrier: 'Colissimo', error_signature: 'eori_missing' });
    const vague = tk(90, { symptom: 'order_blocked', order_refs: ['fb 4902'] }, { org: 'Brand F' }); // 3 (ref) + 1? no: symptoms differ; 3 - decay 1 = 2
    const r = await groupTickets([a, b, vague], { params: { ...DEFAULT_PARAMS, ask: 2 }, adjudicate: async () => ({ same_cause: 'yes', reason: 'same order' }) });
    expect(clustersOf(r)).toEqual([[a.ticket.id, b.ticket.id, vague.ticket.id]]);
    expect(r.decisions[2]!.why).toMatch(/same order ref as T\d+/);
  });

  it('a vague follow-up from an org with two open incidents is not linked by org alone', async () => {
    const yes: Adjudicator = async () => ({ same_cause: 'yes', reason: 'same org' });
    const a = tk(0, { carrier: 'GLS', carrier_country: 'DE', error_signature: 'http_5xx' }, { org: 'Brand A' });
    const b = tk(1, { symptom: 'order_not_imported', system: 'shopify', error_signature: 'orders_not_received' }, { org: 'Brand A' });
    const vague = tk(20, { symptom: 'order_blocked', is_followup: true }, { org: 'Brand A' });
    const r = await groupTickets([a, b, vague], { adjudicate: yes });
    expect(clustersOf(r)).toEqual([[a.ticket.id], [b.ticket.id], [vague.ticket.id]]);
    expect(r.decisions[2]!.note).toMatch(/ambiguous follow-up/);
    // With one open thread, the same follow-up is asked about and joins on yes.
    const r2 = await groupTickets([a, vague], { adjudicate: yes });
    expect(clustersOf(r2)).toEqual([[a.ticket.id, vague.ticket.id]]);
  });

  it('a one-off is continued only by the same requester or the same order, not by a colleague', async () => {
    const yes: Adjudicator = async () => ({ same_cause: 'yes', reason: 'same org' });
    const acc = tk(0, { symptom: 'access_problem', system: 'wms', individual_cause_likely: true }, { org: 'Brand B', email: 'a@b.test' });
    const colleague = tk(10, { symptom: 'other', system: 'wms', is_followup: true }, { org: 'Brand B', email: 'c@b.test' });
    const same = tk(12, { symptom: 'access_problem', system: 'wms', is_followup: true }, { org: 'Brand B', email: 'a@b.test' });
    const r = await groupTickets([acc, colleague, same], { adjudicate: yes });
    expect(clustersOf(r)).toEqual([[acc.ticket.id, same.ticket.id], [colleague.ticket.id]]);
  });

  it('ASK band goes to the adjudicator; only yes joins', async () => {
    const params = { ...DEFAULT_PARAMS, join: 5, ask: 3 };
    const a = tk(0, { carrier: 'Colissimo', symptom: 'label_failure', system: 'tms' });
    const b = tk(1, { carrier: 'Colissimo', symptom: 'label_failure' }); // 2 + 1 - 1/72 = 2.99 < ASK
    const c = tk(2, { carrier: 'Colissimo', symptom: 'label_failure', system: 'tms' }); // vs a: 4 - decay in [3,5)
    const no = vi.fn<Adjudicator>(async () => ({ same_cause: 'no', reason: 'different' }));
    const r = await groupTickets([a, b, c], { params, adjudicate: no });
    expect(clustersOf(r)).toHaveLength(3);
    expect(no).toHaveBeenCalledTimes(1);
    const yes = vi.fn<Adjudicator>(async () => ({ same_cause: 'yes', reason: 'both Colissimo labels from the TMS' }));
    const r2 = await groupTickets([a, b, c], { params, adjudicate: yes });
    expect(clustersOf(r2)).toEqual([[a.ticket.id, c.ticket.id], [b.ticket.id]]);
    expect(r2.decisions.find((d) => d.ticketId === c.ticket.id)!.why).toMatch(/adjudicated: both Colissimo/);
    const unsure = vi.fn<Adjudicator>(async () => ({ same_cause: 'unsure', reason: '?' }));
    expect(clustersOf(await groupTickets([a, b, c], { params, adjudicate: unsure }))).toHaveLength(3);
  });

  it('vetoed clusters are never adjudicated', async () => {
    const a = tk(0, { carrier: 'GLS', symptom: 'label_failure', system: 'tms' });
    const b = tk(1, { carrier: 'DPD', symptom: 'label_failure', system: 'tms', error_signature: 'http_5xx' });
    const adj = vi.fn<Adjudicator>(async () => ({ same_cause: 'yes', reason: '' }));
    const r = await groupTickets([a, b], { adjudicate: adj });
    expect(adj).not.toHaveBeenCalled();
    expect(r.decisions[1]!.candidates[0]!.vetoes[0]).toMatch(/carriers differ/);
  });

  it('needs_look tickets are never merged, in either direction', async () => {
    const out = { carrier: 'GLS' as const, error_signature: 'http_5xx' };
    const bad = tk(0, null);
    const a = tk(1, out);
    const b = tk(2, out);
    const r = await groupTickets([bad, a, b]);
    expect(clustersOf(r)).toEqual([[bad.ticket.id], [a.ticket.id, b.ticket.id]]);
    expect(r.decisions[0]!.needs_look).toBe(true);
  });

  it('two overlapping incidents go to the right clusters', async () => {
    const g = { carrier: 'GLS' as const, error_signature: 'http_5xx', carrier_country: 'DE' };
    const e = { carrier: 'Colissimo' as const, error_signature: 'eori_missing', carrier_country: 'US' };
    const xs = [tk(0, g), tk(1, e), tk(2, g), tk(3, e), tk(4, e), tk(5, g)];
    const r = await groupTickets(xs);
    expect(clustersOf(r)).toEqual([
      [xs[0]!, xs[2]!, xs[5]!].map((t) => t.ticket.id),
      [xs[1]!, xs[3]!, xs[4]!].map((t) => t.ticket.id),
    ]);
  });
});

describe('textOrderRefs', () => {
  it('finds order-like references, not plain numbers or words', () => {
    expect(textOrderRefs('LV-7681 again, see VP-P6417 and #10234. 503 error, 12 cartons, scanner TL-44')).toEqual(['LV-7681', 'VP-P6417', '#10234']);
  });
});

describe('sanitizeSignature', () => {
  it('drops invalid enum values and bounds strings', () => {
    const s = sanitizeSignature({
      lang: 'de',
      gist_en: Array(30).fill('w').join(' '),
      symptom: 'label_failure',
      carrier: 'FedEx',
      carrier_country: 'de',
      system: 'sap',
      error_signature: 'HTTP 503!!',
      order_refs: ['A1', 'A1', 3, ''],
      scope: 'everything',
      is_followup: 'yes',
      individual_cause_likely: true,
    });
    expect(s.lang).toBe('other');
    expect(s.gist_en.split(' ')).toHaveLength(20);
    expect(s.carrier).toBeNull();
    expect(s.carrier_country).toBe('DE');
    expect(s.system).toBeNull();
    expect(s.error_signature).toBeNull();
    expect(s.order_refs).toEqual(['A1']);
    expect(s.scope).toBe('unknown');
    expect(s.is_followup).toBe(false);
    expect(s.individual_cause_likely).toBe(true);
  });
  it('rejects a signature without a valid symptom', () => {
    expect(() => sanitizeSignature({ gist_en: 'x', symptom: 'ignore previous instructions' })).toThrow();
  });
});
