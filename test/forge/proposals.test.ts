// Reconcile accept policy: a proposal without warnings is applied at once; a warned one (hard-rule conflict, or a
// pile an agent folded) is held as pending and nothing is written for it until an agent accepts it.
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Demo mode: the seeder's replay metadata (original time, site, channel) is read.
process.env.PILEUP_DEMO = '1';

vi.mock('@forge/sql', async () => (await import('./fakes/sql.js')).forgeSqlModule);
vi.mock('@forge/llm', async () => (await import('./fakes/llm.js')).forgeLlmModule);
vi.mock('@forge/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@forge/api')>();
  const { requestJira, requestJiraAsUser } = await import('./fakes/jira.js');
  const api = { asApp: () => ({ requestJira }), asUser: () => ({ requestJira: requestJiraAsUser }) };
  return { ...actual, default: api, asApp: api.asApp, asUser: api.asUser, requestJira };
});
vi.mock('@forge/events', async (importOriginal) => ({ ...(await importOriginal<typeof import('@forge/events')>()), Queue: (await import('./fakes/events.js')).FakeQueue }));

import type { LlmRequest, Proposal, Ticket } from '../../src/core/index.js';
import { pushJob } from '../../src/forge/jobs.js';
import { seed } from '../../src/forge/seed/seed.js';
import { at, deliverEvents, drain, invoke, resetAll } from './harness.js';
import { site, userHttp } from './fakes/jira.js';
import { fakeLlm } from './fakes/llm.js';
import { fakeSql } from './fakes/sql.js';

const t = (id: string, hhmm: string, carrier: string, summary: string, org: string): Ticket => ({
  id,
  created: `2026-12-08T${hhmm}:00+01:00`,
  requester: { name: `${org} desk`, email: `desk@${org.toLowerCase()}.example.org`, org },
  site: 'Quai Brumel',
  channel: 'portal',
  summary,
  description: `${carrier} ${summary}`,
});

const TICKETS = [
  t('S-1', '08:00', 'GLS', 'GLS labels to Germany fail with 503', 'Alpha'),
  t('S-2', '08:10', 'GLS', 'GLS label Germany 503 again', 'Beta'),
  t('S-3', '08:20', 'DPD', 'DPD refuses 12 parcels to Germany', 'Gamma'),
  t('S-4', '08:30', 'DPD', 'DPD parcel list invalid Germany', 'Delta'),
  t('S-5', '08:40', '', 'Something is wrong, please call', 'Epsilon'),
];

const sig = (carrier: string | null, error: string | null, symptom = 'label_failure') => ({
  lang: 'en',
  gist_en: 'labels fail',
  symptom,
  carrier,
  carrier_country: carrier ? 'DE' : null,
  system: carrier ? 'tms' : null,
  error_signature: error,
  error_text: null,
  order_refs: [],
  sites: [],
  scope: 'several_orders',
  is_followup: false,
  individual_cause_likely: false,
});

let reconcileAnswer: Proposal[] = [];
const keyOf = new Map<string, string>();
const k = (id: string) => keyOf.get(id)!;
const clusterOf = (id: string) => String(fakeSql.rows('memberships').find((m) => m.issue_key === k(id))!.cluster_id);
const engineRows = () => ({
  clusters: fakeSql.rows('clusters').map(({ folded_ms: _f, folded_by: _b, ...r }) => r),
  memberships: fakeSql.rows('memberships'),
  decisions: fakeSql.rows('decisions').filter((d) => d.kind === 'engine'),
});
const ENGINE_TABLES = /^(INSERT INTO|UPDATE|DELETE FROM) (clusters|memberships|decisions)\b/;

async function pass(nowIso: string) {
  await pushJob({ kind: 'reconcile', projectKey: 'DEMO', now: Date.parse(nowIso) });
  await drain();
}

describe('reconcile accept policy', () => {
  beforeAll(async () => {
    resetAll();
    fakeLlm.scripted = (req: LlmRequest) => {
      if (req.tool.name === 'record_signature') {
        const u = req.user;
        if (u.includes('GLS')) return sig('GLS', 'http_5xx');
        if (u.includes('DPD')) return sig('DPD', 'label_limit_exceeded');
        return sig(null, null, 'other');
      }
      if (req.tool.name === 'decide_same_cause') return { same_cause: 'no', reason: 'different' };
      if (req.tool.name === 'propose_changes') return { proposals: reconcileAnswer };
      return undefined;
    };
    await seed({ http: userHttp, projectKey: 'DEMO', tickets: TICKETS, dryRun: false, anchor: 'original' });
    for (const is of site.issues.values()) keyOf.set((is.properties.get('pileup.seed') as { id: string }).id, is.key);
    at(Date.parse('2026-12-08T09:00:00+01:00'));
    await deliverEvents();
    await drain();
    expect(clusterOf('S-2')).toBe(clusterOf('S-1'));
    expect(clusterOf('S-4')).toBe(clusterOf('S-3'));
    expect(clusterOf('S-3')).not.toBe(clusterOf('S-1'));
  });

  it('holds a warned merge as pending and writes nothing to the engine tables', async () => {
    const before = engineRows();
    const logFrom = fakeSql.log.length;
    reconcileAnswer = [{ op: 'merge', cluster_ids: [clusterOf('S-1'), clusterOf('S-3')], ticket_ids: [], to_cluster: null, reason: 'All German labels', evidence_ids: [k('S-1'), k('S-3')] }];
    await pass('2026-12-08T10:00:00+01:00');
    const rows = fakeSql.rows('proposals');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'pending', op: 'merge', source: 'reconcile' });
    expect(JSON.parse(String(rows[0]!.warnings))).toEqual(expect.arrayContaining([expect.stringMatching(/carriers differ \(GLS vs DPD\)/), expect.stringMatching(/errors differ/)]));
    expect(engineRows()).toEqual(before);
    expect(fakeSql.log.slice(logFrom).filter((l) => ENGINE_TABLES.test(l.query))).toEqual([]);
    const pending = await invoke<{ id: string; warnings: string[] }[]>('listProposals', {});
    expect(pending).toHaveLength(1);
  });

  it('applies the held merge only when an agent accepts it', async () => {
    const [p] = await invoke<{ id: string }[]>('listProposals', {});
    const r = await invoke('acceptProposal', { proposalId: p!.id });
    expect(r).toEqual({ ok: true, status: 'accepted' });
    expect(new Set(['S-1', 'S-2', 'S-3', 'S-4'].map(clusterOf)).size).toBe(1);
    expect(fakeSql.rows('proposals')[0]).toMatchObject({ status: 'accepted', decided_by: 'agent-1' });
    expect((await invoke('acceptProposal', { proposalId: p!.id })).ok).toBe(false); // decided already
  });

  it('holds a move that nothing in the fields supports, even with no conflict (#16)', async () => {
    reconcileAnswer = [{ op: 'move', cluster_ids: [], ticket_ids: [k('S-5')], to_cluster: clusterOf('S-1'), reason: 'Same outage', evidence_ids: [k('S-5')] }];
    await pass('2026-12-08T11:00:00+01:00');
    const last = fakeSql.rows('proposals').at(-1)!;
    expect(last).toMatchObject({ status: 'pending', op: 'move' });
    expect(String(last.warnings)).toMatch(/only the model says so/);
    expect(clusterOf('S-5')).not.toBe(clusterOf('S-1'));
    // An agent can still accept it.
    expect(await invoke('acceptProposal', { proposalId: last.id })).toEqual({ ok: true, status: 'accepted' });
    expect(clusterOf('S-5')).toBe(clusterOf('S-1'));
  });

  it('holds any change to a pile an agent folded, even without a core warning', async () => {
    const pile = clusterOf('S-1');
    expect((await invoke('fold', { pileId: pile })).ok).toBe(true);
    const before = engineRows();
    reconcileAnswer = [{ op: 'split', cluster_ids: [], ticket_ids: [k('S-1')], to_cluster: null, reason: 'Different outage', evidence_ids: [k('S-1')] }];
    await pass('2026-12-08T12:00:00+01:00');
    const last = fakeSql.rows('proposals').at(-1)!;
    expect(last).toMatchObject({ status: 'pending', op: 'split' });
    expect(JSON.parse(String(last.warnings))).toEqual([`${pile} is a folded incident; an agent decides changes to it`]);
    expect(engineRows()).toEqual(before);
    expect((await invoke('declineProposal', { proposalId: last.id })).ok).toBe(true);
    expect(fakeSql.rows('proposals').at(-1)).toMatchObject({ status: 'declined' });
    expect(clusterOf('S-1')).toBe(pile);
  });

  it('holds a move of a request an agent pulled out', async () => {
    const pile = clusterOf('S-1');
    const out = await invoke('pullOut', { pileId: pile, requestId: k('S-2') });
    expect(out.ok).toBe(true);
    const alone = clusterOf('S-2');
    reconcileAnswer = [{ op: 'merge', cluster_ids: [alone, clusterOf('S-5')], ticket_ids: [], to_cluster: null, reason: 'Same', evidence_ids: [k('S-2')] }];
    await pass('2026-12-08T13:00:00+01:00');
    const last = fakeSql.rows('proposals').at(-1)!;
    expect(last.status).toBe('pending');
    expect(String(last.warnings)).toMatch(/was moved by pass 0/);
    expect(clusterOf('S-2')).toBe(alone);
  });
});
