// Regression tests for the round-1 review findings in the Forge app (review/r1-codex.md). Each names its finding.
// They run the app's real handlers against the in-process fakes, with interleaving hooks (fakeSql.hook, site.hook,
// passHooks, sendHooks) and crash-after-step injection (journalHooks, fakeSql.failNext, site.failures).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import type { LlmRequest, Proposal, Signature, Ticket } from '../../src/core/index.js';
import type { PileView, QueueView } from '../../src/forge/contract.js';
import * as app from '../../src/forge/index.js';
import { ingestRequest } from '../../src/forge/ingest.js';
import { pushJob } from '../../src/forge/jobs.js';
import { passHooks } from '../../src/forge/passes.js';
import { seed } from '../../src/forge/seed/seed.js';
import { SEED_PROPERTY } from '../../src/forge/seed/meta.js';
import { journalHooks } from '../../src/forge/state.js';
import { runSend, SEND_BATCH } from '../../src/forge/updates.js';
import { whyFacts, pileFacts, drafts } from '../../src/forge/words.js';
import { pushed } from './fakes/events.js';
import { site, userHttp } from './fakes/jira.js';
import { fakeLlm } from './fakes/llm.js';
import { fakeSql } from './fakes/sql.js';
import { agentContext, at, deliverEvents, drain, invoke, invokePortal, resetAll } from './harness.js';

// ---------------------------------------------------------------- scenario

/** A ticket whose summary carries its signature: {{carrier|country|error|symptom|flags}}, flags f=followup i=individual q=quote. */
const T = (id: string, hhmm: string, tag: string, org: string, extra: Partial<Ticket> = {}, day = '08'): Ticket => ({
  id,
  created: `2026-12-${day}T${hhmm}:00+01:00`,
  requester: { name: `${org} desk`, email: `desk@${org.toLowerCase().replace(/\s/g, '')}.example.org`, org },
  site: 'Quai Brumel',
  channel: 'portal',
  summary: `${id} {{${tag}}}`,
  description: `Request ${id}.`,
  ...extra,
});

function sigOf(user: string): Signature | null {
  const m = /\{\{([^}]*)\}\}/.exec(user);
  if (!m) return null;
  const [carrier, country, error, symptom, flags = ''] = m[1]!.split('|');
  return {
    lang: 'en',
    gist_en: 'labels fail',
    symptom: (symptom || 'other') as Signature['symptom'],
    carrier: (carrier || null) as Signature['carrier'],
    carrier_country: country || null,
    system: carrier ? 'tms' : null,
    error_signature: error || null,
    error_text: flags.includes('q') ? 'GLS API 503 Service Unavailable' : null,
    order_refs: [],
    sites: [],
    scope: 'several_orders',
    is_followup: flags.includes('f'),
    individual_cause_likely: flags.includes('i'),
  };
}

const BASE = [
  T('S-1', '08:00', 'GLS|DE|http_5xx|label_failure|q', 'Alpha'),
  T('S-2', '08:10', 'GLS|DE|http_5xx|label_failure|', 'Beta'),
  T('S-3', '08:20', 'GLS|DE|http_5xx|label_failure|', 'Gamma'),
  T('S-4', '08:30', 'DPD|IT|label_limit_exceeded|label_failure|', 'Delta'),
  T('S-5', '08:40', 'DPD|IT|label_limit_exceeded|label_failure|', 'Epsilon'),
  T('S-6', '08:50', '||||', 'Zeta'),
];

let reconcileAnswer: Proposal[] = [];
let sigScript: (req: LlmRequest) => unknown = (req) => sigOf(req.user);
let adjudication: 'yes' | 'no' = 'no';
let keyOf = new Map<string, string>();
const k = (id: string) => keyOf.get(id)!;
const idOf = (key: string) => [...keyOf].find(([, v]) => v === key)?.[0];
const clusterOf = (id: string) => String(fakeSql.rows('memberships').find((m) => m.issue_key === k(id))?.cluster_id ?? '');
const T0 = Date.parse('2026-12-08T09:00:00+01:00');

async function setup(tickets: Ticket[] = BASE) {
  resetAll();
  reconcileAnswer = [];
  adjudication = 'no';
  sigScript = (req) => sigOf(req.user);
  fakeLlm.scripted = (req: LlmRequest) => {
    if (req.tool.name === 'record_signature') return sigScript(req);
    if (req.tool.name === 'decide_same_cause') return { same_cause: adjudication, reason: adjudication === 'yes' ? 'same' : 'different' };
    if (req.tool.name === 'propose_changes') return { proposals: reconcileAnswer };
    return undefined;
  };
  site.currentUser = 'admin';
  await seed({ http: userHttp, projectKey: 'DEMO', tickets, dryRun: false, anchor: 'original' });
  keyOf = new Map();
  for (const is of site.issues.values()) {
    const id = (is.properties.get(SEED_PROPERTY) as { id?: string } | undefined)?.id;
    if (id) keyOf.set(id, is.key);
  }
  site.currentUser = 'agent-1';
  at(T0);
  await deliverEvents();
  await drain();
}

async function view(user = 'agent-1') {
  return invoke<QueueView>('getQueueView', {}, agentContext(), user);
}
async function pileOf(id: string, user = 'agent-1'): Promise<PileView> {
  const v = await view(user);
  return v.piles.find((p) => p.members.some((m) => m.id === k(id)))!;
}
const appComments = (id: string) => site.issues.get(k(id))!.comments.filter((c) => c.author === site.appAccount);
async function pass(nowMs: number) {
  const meta = fakeSql.rows('engine_meta')[0]!;
  await pushJob({ kind: 'reconcile', projectKey: 'DEMO', now: nowMs, after: Number(meta.pass_count) });
  await drain();
}
async function foldAndPlan(id: string, body = 'We know about the GLS label outage.') {
  const p = await pileOf(id);
  expect((await invoke('fold', { pileId: p.id })).ok).toBe(true);
  const r = await invoke('sendUpdate', { pileId: p.id, n: 1, bodies: { EN: body } });
  expect(r.ok).toBe(true);
  return { pile: p, sendId: r.sendId as string };
}

beforeEach(async () => {
  await setup();
  expect(clusterOf('S-2')).toBe(clusterOf('S-1'));
  expect(clusterOf('S-3')).toBe(clusterOf('S-1'));
  expect(clusterOf('S-5')).toBe(clusterOf('S-4'));
});
afterEach(() => {
  fakeSql.hook = null;
  site.hook = null;
  if (journalHooks) journalHooks.afterOpen = undefined;
  if (passHooks) passHooks.duringLlm = undefined;
});

// ---------------------------------------------------------------- P0

describe('#1 a caller must be a verified agent, and sees only what Jira lets them open', () => {
  it('a licensed user who is not an agent of the project gets nothing', async () => {
    site.notAgents.add('agent-2');
    await expect(view('agent-2')).rejects.toThrow(/Only agents of DEMO/);
    const p = await pileOf('S-1');
    expect(await invoke('fold', { pileId: p.id }, agentContext(), 'agent-2')).toEqual({ ok: false, error: 'Only agents of DEMO can use Pileup here.' });
    expect((await invoke('pullOut', { pileId: p.id, requestId: k('S-1') }, agentContext(), 'agent-2')).ok).toBe(false);
    expect(await invoke('listProposals', {}, agentContext(), 'agent-2').catch((e: Error) => e.message)).toMatch(/Only agents/);
  });
  it('a request the caller cannot open is dropped before counting, quoting or listing', async () => {
    site.hide('agent-1', k('S-1'));
    const v = await view();
    const p = v.piles.find((x) => x.members.some((m) => m.id === k('S-2')))!;
    expect(p.members.map((m) => m.id)).not.toContain(k('S-1'));
    expect(p.blast.requests).toBe(2);
    expect(JSON.stringify(v)).not.toContain(k('S-1'));
    expect(JSON.stringify(v)).not.toContain('GLS API 503'); // S-1's quote
    expect(await invoke('getRequest', { requestId: k('S-1') })).toMatchObject({ ok: false });
    expect(await invoke('getRequestPile', { issueKey: k('S-1') })).toEqual({ ok: true, pile: null, oneOff: null });
  });
  it('public comments and links are authorized per affected request, as the caller', async () => {
    site.deny('agent-1', 'ADD_COMMENTS', k('S-2'));
    site.deny('agent-1', 'LINK_ISSUES', k('S-3'));
    const { sendId } = await foldAndPlan('S-1');
    await drain();
    expect(appComments('S-1')).toHaveLength(1);
    expect(appComments('S-2')).toHaveLength(0);
    expect(appComments('S-3')).toHaveLength(1);
    const st = await invoke('getSendStatus', { sendId });
    expect(st).toMatchObject({ state: 'done', total: 2, posted: 2 });
    expect(site.links.map((l) => l.inward).sort()).toEqual([k('S-1'), k('S-2')].sort());
  });
});

describe('#2 Rovo and MCP disclose nothing the caller cannot open', () => {
  it('explain-request answers the same for a hidden request as for an unknown one, and quotes only visible members', async () => {
    site.hide('agent-1', k('S-2'));
    const hidden = await app.explainRequest({ requestKey: k('S-2') }, { principal: { accountId: 'agent-1' } });
    expect(hidden).toMatch(/can't find/);
    expect(await app.explainRequest({ requestKey: 'DEMO-999' }, { principal: { accountId: 'agent-1' } })).toMatch(/can't find/);
    site.hidden.clear();
    site.hide('agent-1', k('S-1')); // S-1 carries the quote
    const visible = (await app.explainRequest({ requestKey: k('S-2') }, { principal: { accountId: 'agent-1' } })) as { pileSize: number; sharedFacts: string[] };
    expect(visible.pileSize).toBe(2);
    expect(visible.sharedFacts.join(' ')).not.toContain('GLS API 503');
  });
  it('list-piles and draft-update count only visible requests; a non-agent gets nothing', async () => {
    site.hide('agent-1', k('S-4'));
    const list = (await app.listPiles({ projectKey: 'DEMO' }, { principal: { accountId: 'agent-1' } })) as { piles: { requests: number }[] };
    expect(list.piles.map((p) => p.requests)).toEqual([3]); // the DPD pile shows one visible request: no pile
    site.notAgents.add('agent-1');
    expect(await app.listPiles({ projectKey: 'DEMO' }, { principal: { accountId: 'agent-1' } })).toMatch(/don't have access/);
  });
});

describe('#3 two senders never post the same delivery twice', () => {
  it('a second consumer that runs while the first is mid-POST does not post that request again', async () => {
    const { pile, sendId } = await foldAndPlan('S-1');
    pushed.length = 0;
    let nested = false;
    site.hook = async (method, path) => {
      if (!nested && method === 'POST' && path.endsWith('/comment')) {
        nested = true;
        await runSend(sendId); // sender B, while A's POST is in flight
      }
    };
    await runSend(sendId);
    site.hook = null;
    await runSend(sendId);
    for (const m of pile.members) expect(site.issues.get(m.id)!.comments.filter((c) => c.author === site.appAccount)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- P1: engine state and passes

describe('#4 engine state is crash-safe', () => {
  it('a crash after the commit point is finished by the next lock holder; ids are never reused', async () => {
    const extra = [T('S-7', '09:30', 'GLS|DE|http_5xx|label_failure|', 'Eta'), T('S-8', '09:40', 'UPS|US|address_invalid|address_issue|', 'Theta')];
    await setup([...BASE, ...extra]);
    // Crash once right after the journal header of S-7's ingest: nothing of it has run yet.
    let crashed = false;
    journalHooks.afterOpen = () => {
      if (!crashed) {
        crashed = true;
        throw new Error('crash after commit point');
      }
    };
    at(Date.parse('2026-12-08T10:00:00+01:00'));
    // Redo the ingest of S-7 and S-8 as Forge would redeliver them.
    for (const id of ['S-7', 'S-8']) fakeSql.db.prepare('UPDATE tickets SET ingest_seq = NULL WHERE issue_key = ?').run(k(id));
    fakeSql.db.prepare('DELETE FROM memberships WHERE issue_key IN (?, ?)').run(k('S-7'), k('S-8'));
    await expect(ingestRequest(k('S-7'))).rejects.toThrow(/crash after commit point/);
    expect(await ingestRequest(k('S-8'))).toBe('ingested'); // replays S-7's entry first
    expect(await ingestRequest(k('S-7'))).toBe('duplicate');
    expect(clusterOf('S-7')).toBe(clusterOf('S-1'));
    const ids = fakeSql.rows('memberships').map((m) => String(m.cluster_id));
    const seq = Number(fakeSql.rows('engine_meta')[0]!.seq);
    expect(Math.max(...ids.map((x) => Number(x.slice(1))))).toBeLessThanOrEqual(seq);
    expect(clusterOf('S-8')).not.toBe(clusterOf('S-1'));
    expect(fakeSql.rows('journal').filter((j) => j.state === 'open')).toEqual([]);
  });
  it('a crash in the middle of applying a change is completed whole, not half', async () => {
    const p = await pileOf('S-1');
    fakeSql.failNext = { re: /^INSERT INTO decisions/, error: 'connection lost' };
    expect((await invoke('pullOut', { pileId: p.id, requestId: k('S-2') })).ok).toBe(false);
    // The membership changed before the crash; the next locked call finishes the entry.
    await invoke('getQueueView', {});
    expect((await invoke('pullOut', { pileId: p.id, requestId: k('S-3') })).ok).toBe(true);
    expect(clusterOf('S-2')).not.toBe(p.id);
    expect(fakeSql.rows('decisions').filter((d) => d.kind === 'pull_out').map((d) => d.issue_key).sort()).toEqual([k('S-2'), k('S-3')].sort());
  });
});

describe('#11 #24 a reconcile pass is durable, resumable and consumes only what it reviewed', () => {
  it('the proposals are stored before any change; a crash mid-commit resumes the same pass once', async () => {
    reconcileAnswer = [{ op: 'move', cluster_ids: [], ticket_ids: [k('S-6')], to_cluster: clusterOf('S-1'), reason: 'x', evidence_ids: [k('S-6')] }];
    let seen: unknown[] = [];
    journalHooks.afterOpen = () => {
      seen = fakeSql.rows('passes').map((r) => r.state);
      journalHooks.afterOpen = undefined;
      throw new Error('crash');
    };
    await pass(T0 + 3_600_000);
    expect(seen).toEqual(['proposed']); // the audit existed before the mutation
    expect(fakeSql.rows('passes')).toEqual([expect.objectContaining({ pass: 1, state: 'done' })]);
    expect(fakeSql.rows('proposals')).toHaveLength(1);
    expect(fakeSql.rows('engine_meta')[0]).toMatchObject({ pass_count: 1, pass_watermark: 6 });
    // A redelivered job for the same pass does nothing.
    await pushJob({ kind: 'reconcile', projectKey: 'DEMO', now: T0 + 3_600_000, after: 0 });
    await drain();
    expect(fakeSql.rows('passes')).toHaveLength(1);
  });
  it('a failed model call consumes nothing; a transient one is retried', async () => {
    fakeLlm.scripted = (req) => {
      if (req.tool.name === 'propose_changes') throw new Error('boom');
      return sigOf(req.user);
    };
    await pass(T0 + 3_600_000);
    expect(fakeSql.rows('engine_meta')[0]).toMatchObject({ pass_watermark: 0, ingest_seq: 6 });
    expect(fakeSql.rows('passes')[0]).toMatchObject({ state: 'failed' });
    let calls = 0;
    fakeLlm.scripted = (req) => {
      if (req.tool.name === 'propose_changes' && ++calls === 1) throw Object.assign(new Error('rate limited'), { status: 429 });
      return req.tool.name === 'propose_changes' ? { proposals: [] } : sigOf(req.user);
    };
    fakeSql.db.prepare('UPDATE engine_meta SET last_pass_failed_ms = NULL').run();
    await pass(T0 + 7_200_000);
    expect(calls).toBe(2);
    expect(fakeSql.rows('engine_meta')[0]).toMatchObject({ pass_watermark: 6, pass_count: 2 });
  });
});

describe('#12 #13 accept and decline are serialized and detect stale decisions', () => {
  async function heldMove() {
    reconcileAnswer = [{ op: 'move', cluster_ids: [], ticket_ids: [k('S-2')], to_cluster: clusterOf('S-4'), reason: 'x', evidence_ids: [k('S-2')] }];
    await pass(T0 + 3_600_000);
    const [p] = await invoke<{ id: string }[]>('listProposals', {});
    return p!.id;
  }
  it('accept and decline racing: exactly one wins', async () => {
    const id = await heldMove();
    let decline: Promise<unknown> | undefined;
    fakeSql.hook = (q) => {
      if (!decline && /^SELECT \* FROM proposals WHERE id/.test(q)) decline = invoke('declineProposal', { proposalId: id });
    };
    const accepted = await invoke('acceptProposal', { proposalId: id });
    fakeSql.hook = null;
    const declined = await decline;
    expect([accepted, declined].filter((r) => (r as { ok: boolean }).ok)).toHaveLength(1);
    expect(fakeSql.rows('proposals')[0]!.status).toBe('accepted');
  });
  it('a proposal whose request an agent moved since is stale, and changes nothing', async () => {
    const id = await heldMove();
    const p1 = clusterOf('S-1');
    expect((await invoke('pullOut', { pileId: p1, requestId: k('S-2') })).ok).toBe(true);
    const alone = clusterOf('S-2');
    expect(await invoke('acceptProposal', { proposalId: id })).toMatchObject({ ok: false, error: expect.stringMatching(/changed since/) });
    expect(clusterOf('S-2')).toBe(alone);
  });
  it('undoing a pull-out after the request moved again is refused', async () => {
    const p1 = clusterOf('S-1');
    const out = await invoke('pullOut', { pileId: p1, requestId: k('S-3') });
    const rovo = (await app.proposeFold({ requestKey: k('S-3'), pileId: clusterOf('S-4') }, { principal: { accountId: 'agent-1' } })) as { proposalId: string };
    expect((await invoke('acceptProposal', { proposalId: rovo.proposalId })).ok).toBe(true);
    expect(await invoke('undo', { decisionId: out.decisionId })).toMatchObject({ ok: false, error: expect.stringMatching(/moved again/) });
    expect(clusterOf('S-3')).toBe(clusterOf('S-4'));
  });
});

describe('#14 #15 folds are serialized with passes and sends, and survive merges', () => {
  it('a pile folded while the model thinks is not merged on the old snapshot', async () => {
    const p1 = clusterOf('S-1');
    reconcileAnswer = [{ op: 'merge', cluster_ids: [p1, clusterOf('S-4')], ticket_ids: [], to_cluster: null, reason: 'x', evidence_ids: [k('S-1')] }];
    passHooks.duringLlm = async () => {
      expect((await invoke('fold', { pileId: p1 })).ok).toBe(true);
    };
    await pass(T0 + 3_600_000);
    expect(fakeSql.rows('proposals')[0]).toMatchObject({ status: 'pending' });
    expect(clusterOf('S-4')).not.toBe(p1);
  });
  it('undo of a fold is refused once a send is planned, and a crash inside undo leaves it whole', async () => {
    const p = await pileOf('S-1');
    const f = await invoke('fold', { pileId: p.id });
    journalHooks.afterOpen = () => {
      journalHooks.afterOpen = undefined;
      throw new Error('crash');
    };
    expect((await invoke('undo', { decisionId: f.decisionId })).ok).toBe(false);
    expect((await view()).piles.find((x) => x.id === p.id)!.state).toBe('incident'); // all or nothing: nothing yet
    await app.sweep(); // finishes the committed entry
    const v = await view();
    expect(v.piles.find((x) => x.id === p.id)!.state).toBe('forming');
    expect(fakeSql.rows('decisions').find((d) => d.id === f.decisionId)!.undone_ms).not.toBeNull();
    const again = await invoke('fold', { pileId: p.id });
    expect((await invoke('sendUpdate', { pileId: p.id, n: 1, bodies: { EN: 'x' } })).ok).toBe(true);
    expect(await invoke('undo', { decisionId: again.decisionId })).toMatchObject({ ok: false, error: expect.stringMatching(/still being sent/) });
    await drain();
    expect(await invoke('unfold', { pileId: p.id })).toMatchObject({ ok: false, error: expect.stringMatching(/cannot be taken back/) });
  });
  it('a merge that would remove a folded incident is refused, and its history stays', async () => {
    const p2 = clusterOf('S-4');
    expect((await invoke('fold', { pileId: p2 })).ok).toBe(true);
    reconcileAnswer = [{ op: 'merge', cluster_ids: [clusterOf('S-1'), p2], ticket_ids: [], to_cluster: null, reason: 'x', evidence_ids: [k('S-1')] }];
    await pass(T0 + 3_600_000);
    const [prop] = await invoke<{ id: string }[]>('listProposals', {});
    expect(await invoke('acceptProposal', { proposalId: prop!.id })).toMatchObject({ ok: false, error: expect.stringMatching(/would remove/) });
    expect(fakeSql.rows('clusters').find((c) => c.cluster_id === p2)!.folded_ms).not.toBeNull();
  });
  it('unfold works for a fold made in an earlier session (by pile)', async () => {
    const p = await pileOf('S-1');
    await invoke('fold', { pileId: p.id });
    expect(await invoke('unfold', { pileId: p.id })).toEqual({ ok: true });
    expect((await pileOf('S-1')).state).toBe('forming');
  });
});

// ---------------------------------------------------------------- P1: sending

describe('#5 #6 #22 a send is a durable plan run in bounded batches', () => {
  it('the resolver returns a send id without posting; a crash while materializing the plan loses no recipient', async () => {
    const { pile, sendId } = await foldAndPlan('S-1');
    expect(site.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/comment'))).toHaveLength(0);
    let n = 0;
    fakeSql.hook = (q) => {
      if (/^INSERT INTO updates/.test(q) && ++n === 2) throw new Error('crash');
    };
    await drain();
    fakeSql.hook = null;
    for (const m of pile.members) expect(site.issues.get(m.id)!.comments.filter((c) => c.author === site.appAccount)).toHaveLength(1);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ state: 'done', total: 3, posted: 3 });
  });
  it('a second start of update 1 with other text is refused', async () => {
    const { pile } = await foldAndPlan('S-1', 'first text');
    expect(await invoke('sendUpdate', { pileId: pile.id, n: 1, bodies: { EN: 'second text' } })).toMatchObject({ ok: false, error: expect.stringMatching(/already started/) });
  });
  it('pulling a request out cancels its unsent delivery; the others still go out even if the pile shrinks to one', async () => {
    const { pile, sendId } = await foldAndPlan('S-1');
    expect((await invoke('pullOut', { pileId: pile.id, requestId: k('S-2') })).ok).toBe(true);
    await drain();
    expect(appComments('S-2')).toHaveLength(0);
    expect(appComments('S-1')).toHaveLength(1);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ state: 'done', posted: 2, cancelled: 1 });
  });
  it('a large pile is posted in batches of SEND_BATCH, one job at a time', async () => {
    const many = Array.from({ length: SEND_BATCH + 5 }, (_, i) => T(`B-${i}`, `08:${String(i + 10).padStart(2, '0')}`, 'GLS|DE|http_5xx|label_failure|', `Org${i}`));
    await setup([T('S-1', '08:00', 'GLS|DE|http_5xx|label_failure|', 'Alpha'), ...many]);
    const { sendId } = await foldAndPlan('S-1');
    const job = pushed.shift()!;
    await app.worker({ body: job.body, queueName: job.queue, jobId: job.jobId, eventId: 'e' } as never);
    expect((await invoke('getSendStatus', { sendId })).posted).toBe(SEND_BATCH);
    expect(pushed.filter((p) => (p.body as { kind: string }).kind === 'send')).toHaveLength(1); // the rest is queued
    await drain();
    expect((await invoke('getSendStatus', { sendId })).posted).toBe(SEND_BATCH + 6);
  });
});

describe('#7 recovery finds exactly our comment, and never posts on an incomplete search', () => {
  it('an identical older comment by someone else is not taken as delivery', async () => {
    const body = 'We know about the GLS label outage.';
    site.issues.get(k('S-1'))!.comments.push({ id: '1', body, public: true, author: site.issues.get(k('S-1'))!.reporter, authorType: 'customer', created: new Date().toISOString() });
    site.failures.push({ method: 'POST', re: new RegExp(`${k('S-1')}/comment$`), status: 503 });
    await foldAndPlan('S-1', body);
    await drain();
    expect(appComments('S-1')).toHaveLength(1);
  });
  it('a lost response is found by its reference; an incomplete search waits and never reposts', async () => {
    site.failures.push({ method: 'POST', re: new RegExp(`${k('S-1')}/comment$`), status: 502, afterEffect: true });
    for (let i = 0; i < 10; i++) site.failures.push({ method: 'GET', re: new RegExp(`${k('S-1')}/comment\\?`), status: 500 });
    const { sendId } = await foldAndPlan('S-1');
    await drain();
    expect(appComments('S-1')).toHaveLength(1);
    const st = await invoke('getSendStatus', { sendId });
    expect(st).toMatchObject({ posted: 2, failed: 1 });
    expect(st.error).toMatch(/Could not confirm/);
  });
});

describe('#8 #9 #10 the parent incident: validated, created once, naming no request', () => {
  it('a lost create response is found by its token even behind 120 newer issues', async () => {
    site.failures.push({ method: 'POST', re: /^\/rest\/api\/3\/issue$/, status: 502, afterEffect: true });
    const { sendId } = await foldAndPlan('S-1');
    const job = pushed.shift()!;
    await app.worker({ body: job.body, queueName: job.queue, jobId: job.jobId, eventId: 'e' } as never);
    for (let i = 0; i < 120; i++) site.addSoftwareIssue(`DEMO-${900 + i}`);
    fakeSql.db.prepare('UPDATE clusters SET incident_ambiguous_ms = 0').run(); // the index has caught up
    await drain();
    const incidents = [...site.issues.values()].filter((i) => i.properties.has('pileup.incident'));
    expect(incidents).toHaveLength(1);
    expect((await invoke('getSendStatus', { sendId })).incidentKey).toBe(incidents[0]!.key);
  });
  it('two concurrent creators make one incident', async () => {
    const { sendId } = await foldAndPlan('S-1');
    let nested = false;
    site.hook = async (method, path) => {
      if (!nested && method === 'POST' && path === '/rest/api/3/issue') {
        nested = true;
        await runSend(sendId);
      }
    };
    await drain();
    expect([...site.issues.values()].filter((i) => i.properties.has('pileup.incident'))).toHaveLength(1);
  });
  it('fold refuses an incident key that does not exist, is elsewhere, is hidden, is a request or a subtask', async () => {
    const p = await pileOf('S-1');
    site.issues.set('OPS-1', { ...site.issues.get(k('S-6'))!, key: 'OPS-1', id: '9001', projectKey: 'OPS', isRequest: false, issueTypeId: '12', comments: [] });
    site.issues.set('DEMO-500', { ...site.issues.get(k('S-6'))!, key: 'DEMO-500', id: '9002', isRequest: false, issueTypeId: '12', comments: [] });
    site.issues.set('DEMO-501', { ...site.issues.get(k('S-6'))!, key: 'DEMO-501', id: '9003', isRequest: false, issueTypeId: '13', comments: [] });
    site.hide('agent-1', 'DEMO-500');
    for (const [key, re] of [
      ['DEMO-999', /does not exist/],
      ['OPS-1', /must be in DEMO/],
      ['DEMO-500', /does not exist, or you cannot open it/],
      ['DEMO-501', /Sub-task/],
      [k('S-6'), /Service request|customer request/],
    ] as const) {
      expect(await invoke('fold', { pileId: p.id, incidentKey: key })).toMatchObject({ ok: false, error: expect.stringMatching(re) });
    }
    site.hidden.clear();
    expect((await invoke('fold', { pileId: p.id, incidentKey: 'DEMO-500' })).ok).toBe(true);
  });
  it('the incident Pileup creates names no request', async () => {
    await foldAndPlan('S-1');
    await drain();
    const inc = [...site.issues.values()].find((i) => i.properties.has('pileup.incident'))!;
    expect(inc.description).not.toMatch(/DEMO-\d+/);
  });
});

describe('#33 the incident link needs a configured type, checked before anything is posted', () => {
  it('a site without Problem/Incident or Relates fails the send before posting', async () => {
    site.linkTypes = [{ id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' }];
    const { sendId } = await foldAndPlan('S-1');
    await drain();
    expect(appComments('S-1')).toHaveLength(0);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ state: 'failed', error: expect.stringMatching(/link type/) });
  });
  it('an existing link of another type does not count', async () => {
    await foldAndPlan('S-1');
    const job = pushed.shift()!;
    // Before the consumer links: someone links S-1 to the incident with "Blocks".
    await app.worker({ body: job.body, queueName: job.queue, jobId: job.jobId, eventId: 'e' } as never);
    await drain();
    const inc = String(fakeSql.rows('clusters').find((c) => c.incident_key)!.incident_key);
    expect(site.links.filter((l) => l.inward === k('S-1') && l.outward === inc && l.type === 'Problem/Incident')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- P1: identity, reads, events

describe('#19 identity comes from Jira accounts and JSM organizations', () => {
  it('two shops on the same mail provider are not one organization', async () => {
    await setup([
      T('A-1', '08:00', 'GLS|||label_failure|', 'Shop A', { requester: { name: 'a', email: 'a@mail.example', org: 'Shop A' } }),
      T('A-2', '08:30', 'GLS|||label_failure|f', 'Shop B', { requester: { name: 'b', email: 'b@mail.example', org: 'Shop B' } }),
    ]);
    expect(clusterOf('A-2')).not.toBe(clusterOf('A-1'));
    const rows = fakeSql.rows('tickets');
    expect(rows.every((r) => r.requester_account && JSON.parse(String(r.requester_org_ids)).length === 1)).toBe(true);
  });
});

describe('#23 reads are bounded', () => {
  it('the queue view carries cut descriptions and no update bodies; one request loads in full on demand', async () => {
    const long = 'x'.repeat(3000);
    await setup([...BASE.slice(0, 2).map((t) => ({ ...t, description: long }))]);
    const from = fakeSql.log.length;
    const p = await pileOf('S-1');
    expect(p.members[0]!.description.length).toBeLessThanOrEqual(600);
    const reads = fakeSql.log.slice(from).map((l) => l.query);
    expect(reads.filter((q) => /^SELECT \* FROM (tickets|updates)/.test(q))).toEqual([]);
    expect(reads.some((q) => /\bbody\b/.test(q))).toBe(false);
    const full = await invoke('getRequest', { requestId: k('S-1') });
    expect(full.request.description).toHaveLength(3000);
  });
});

describe('#25 transient model errors are retried, never stored', () => {
  it('a rate-limited extraction is retried and stores the real signature', async () => {
    const t = T('R-1', '10:00', 'GLS|DE|http_5xx|label_failure|', 'Rho');
    let fails = 3;
    await setup(BASE);
    sigScript = (req) => {
      if (req.user.includes('R-1') && fails-- > 0) throw Object.assign(new Error('429'), { status: 429 });
      return sigOf(req.user);
    };
    site.currentUser = 'admin';
    await seed({ http: userHttp, projectKey: 'DEMO', tickets: [...BASE, t], dryRun: false, anchor: 'original' });
    for (const is of site.issues.values()) keyOf.set((is.properties.get(SEED_PROPERTY) as { id: string }).id, is.key);
    at(T0 + 3_600_000);
    await deliverEvents();
    await drain();
    const sig = fakeSql.rows('signatures').find((s) => s.issue_key === k('R-1'))!;
    expect(sig.needs_look).toBe(0);
    expect(clusterOf('R-1')).toBe(clusterOf('S-1'));
  });
});

describe('#26 a deleted request leaves Pileup', () => {
  it('its stored copy, membership and unsent deliveries go', async () => {
    const { sendId } = await foldAndPlan('S-1');
    const key = k('S-2');
    site.deleteIssue(key);
    await deliverEvents();
    await drain();
    expect(fakeSql.rows('tickets').some((t) => t.issue_key === key)).toBe(false);
    expect(fakeSql.rows('memberships').some((m) => m.issue_key === key)).toBe(false);
    expect(JSON.stringify(await view())).not.toContain(key);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ posted: 2 });
  });
});

describe('#27 the editable seed property is ignored outside demo mode, and validated in it', () => {
  it('outside demo mode the request keeps Jira time; a malformed marker is ignored in demo mode', async () => {
    process.env.PILEUP_DEMO = '0';
    try {
      await setup([T('D-1', '08:00', 'GLS|DE|http_5xx|label_failure|', 'Alpha')]);
      const row = fakeSql.rows('tickets')[0]!;
      expect(row.seed_id).toBeNull();
      expect(row.created).not.toBe('2026-12-08T08:00:00+01:00');
    } finally {
      process.env.PILEUP_DEMO = '1';
    }
    resetAll();
    fakeLlm.scripted = (req) => (req.tool.name === 'record_signature' ? sigOf(req.user) : undefined);
    site.currentUser = 'admin';
    await seed({ http: userHttp, projectKey: 'DEMO', tickets: [T('D-2', '08:00', 'GLS|DE|http_5xx|label_failure|', 'Alpha')], dryRun: false, anchor: 'original' });
    const is = [...site.issues.values()][0]!;
    is.properties.set(SEED_PROPERTY, { v: 1, id: 'D-2', created: 'not a date', site: 'x', channel: 'portal' });
    is.createdMs = Date.now() - 10 * 60_000; // old enough that a missing or bad marker is not waited for
    await deliverEvents();
    await drain();
    expect(fakeSql.rows('tickets')[0]!.seed_id).toBeNull();
  });
});

describe('#29 a pile shown in the queue can always be acted on', () => {
  it('pull-out works on a pile last active ten days ago', async () => {
    at(T0 + 10 * 86_400_000);
    const p = await pileOf('S-1');
    expect((await invoke('pullOut', { pileId: p.id, requestId: k('S-2') })).ok).toBe(true);
  });
});

describe('#30 verification is per incident and request', () => {
  it('a verified request that leaves and comes back, or moves to another incident, is not verified there', async () => {
    const p1 = clusterOf('S-1');
    const p2 = clusterOf('S-4');
    await invoke('fold', { pileId: p1 });
    await invoke('fold', { pileId: p2 });
    expect((await invoke('markVerified', { pileId: p1, requestId: k('S-2'), verified: true })).ok).toBe(true);
    const out = await invoke('pullOut', { pileId: p1, requestId: k('S-2') });
    await invoke('undo', { decisionId: out.decisionId });
    expect((await pileOf('S-1')).verified).toBe(0);
    expect((await invoke('markVerified', { pileId: p1, requestId: k('S-3'), verified: true })).ok).toBe(true);
    const rovo = (await app.proposeFold({ requestKey: k('S-3'), pileId: p2 }, { principal: { accountId: 'agent-1' } })) as { proposalId: string };
    expect((await invoke('acceptProposal', { proposalId: rovo.proposalId })).ok).toBe(true);
    const v = await view();
    expect(v.piles.find((x) => x.id === p2)!.members.find((m) => m.id === k('S-3'))!.state).toBe('waiting');
  });
});

// ---------------------------------------------------------------- P2 and the lead's additions

describe('#31 replies', () => {
  it('a reply before its request is kept, and an older reply never overwrites a newer one', async () => {
    const key = k('S-1');
    await pushJob({ kind: 'reply', issueKey: key, atMs: 2000 });
    await pushJob({ kind: 'reply', issueKey: key, atMs: 1000 });
    await drain();
    expect(fakeSql.rows('tickets').find((t) => t.issue_key === key)!.last_reply_ms).toBe(2000);
    await pushJob({ kind: 'reply', issueKey: 'DEMO-777', atMs: 3000 });
    await drain();
    expect(fakeSql.rows('replies').find((r) => r.issue_key === 'DEMO-777')!.last_ms).toBe(3000);
  });
});

describe('#32 #34 words', () => {
  const s = (p: Partial<Signature>): Signature => ({ ...sigOf('{{GLS|DE||label_failure|}}')!, ...p });
  it('an error class counts and quotes its members whatever their raw error', () => {
    const members = [
      { id: 'A', sig: s({ error_signature: 'timeout', error_text: 'timed out' }) },
      { id: 'B', sig: s({ error_signature: 'http_5xx' }) },
    ];
    const f = pileFacts(members.map((m) => m.sig));
    expect(f.error).toBe('unavailable');
    const why = whyFacts(members, f);
    expect(why.find((w) => w.kind === 'error')!.matches).toEqual(['A', 'B']);
    expect(why.find((w) => w.kind === 'quote')?.label).toBe('timed out');
  });
  it('a pile of one requester does not claim several customers, and no draft promises another message', () => {
    const f = pileFacts([s({})]);
    expect(drafts(f, { EN: 1 }, { requesters: 1 })[0]!.body).not.toMatch(/several customers/);
    expect(drafts(f, { EN: 2 }, { requesters: 2 })[0]!.body).toMatch(/several customers/);
    for (const d of drafts(f, { EN: 1, FR: 1, ES: 1 })) expect(d.body).not.toMatch(/write again|écrirons|escribiremos/);
  });
});

describe('lead: clearPile, getRequestPile, portal answer', () => {
  it('clearPile refuses until every request is verified, then clears', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    expect(await invoke('clearPile', { pileId: p })).toMatchObject({ ok: false, error: expect.stringMatching(/3 of 3 requests are not verified/) });
    for (const id of ['S-1', 'S-2', 'S-3']) await invoke('markVerified', { pileId: p, requestId: k(id), verified: true });
    expect(await invoke('clearPile', { pileId: p })).toEqual({ ok: true });
    expect((await pileOf('S-1')).state).toBe('cleared');
  });
  it('getRequestPile returns the pile of one request as the caller sees it', async () => {
    site.hide('agent-1', k('S-3'));
    const r = await invoke('getRequestPile', { issueKey: k('S-1') });
    expect(r.pile.members.map((m: { id: string }) => m.id).sort()).toEqual([k('S-1'), k('S-2')].sort());
    expect((await invoke('getRequestPile', { issueKey: k('S-6') })).oneOff.id).toBe(k('S-6'));
  });
  it('the portal answer is the requester’s own: recorded as verification evidence and posted as them', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    const reporter = site.issues.get(k('S-1'))!.reporter;
    const ctx = (acc: string) => ({ moduleKey: 'pileup-portal-status', accountType: 'customer', accountId: acc, extension: { request: { key: k('S-1') } } });
    expect(await invokePortal('answerRequestStatus', { answer: 'moving' }, ctx('someone-else'))).toMatchObject({ ok: false });
    expect(await invokePortal('answerRequestStatus', { answer: 'moving' }, ctx(reporter))).toEqual({ ok: true, recorded: true, posted: true });
    expect((await pileOf('S-1')).verified).toBe(1);
    expect(site.issues.get(k('S-1'))!.comments.some((c) => c.author === reporter && /moving again/.test(c.body))).toBe(true);
  });
  it('the portal counts the other people in the incident: never the caller, each person once, 0 when not grouped', async () => {
    const status = (id: string) =>
      invokePortal<{ grouped: boolean; others: number }>('getRequestStatus', {}, { moduleKey: 'pileup-portal-status', accountType: 'customer', accountId: 'customer-1', extension: { request: { key: k(id) } } });
    const set = (id: string, cols: Record<string, string | null>) =>
      fakeSql.db.prepare(`UPDATE tickets SET ${Object.keys(cols).map((c) => `${c} = ?`).join(', ')} WHERE issue_key = ?`).run(...Object.values(cols), k(id));
    // Not folded yet: not grouped, so no count.
    expect(await status('S-1')).toMatchObject({ grouped: false, others: 0 });
    await invoke('fold', { pileId: clusterOf('S-1') });
    set('S-1', { requester_key: null, requester_account: 'acc-a', requester_email: 'a@x.example' });
    set('S-2', { requester_key: null, requester_account: 'acc-b', requester_email: 'b@x.example' });
    set('S-3', { requester_key: null, requester_account: 'acc-c', requester_email: 'c@x.example' });
    const before = fakeSql.log.length;
    expect(await status('S-1')).toMatchObject({ grouped: true, others: 2 });
    // One query for the count, whatever the pile's size.
    expect(fakeSql.log.slice(before).filter((l) => /COUNT\(DISTINCT/.test(l.query))).toHaveLength(1);
    // The same person on two requests counts once (identity is case-insensitive, as for "told").
    set('S-3', { requester_account: 'ACC-B' });
    expect((await status('S-1')).others).toBe(1);
    // The caller's own second request is not another customer.
    set('S-2', { requester_account: 'acc-a' });
    expect((await status('S-1')).others).toBe(1);
    expect((await status('S-3')).others).toBe(1);
    // A demo request's requester is its requester_key, not the agent account that reported them all.
    for (const [id, key] of [['S-1', 'one@demo.example'], ['S-2', 'two@demo.example'], ['S-3', 'three@demo.example']] as const) set(id, { requester_key: key, requester_account: 'agent-1' });
    expect((await status('S-1')).others).toBe(2);
    // No account and no key: the email decides.
    for (const id of ['S-1', 'S-2', 'S-3']) set(id, { requester_key: null, requester_account: null });
    set('S-2', { requester_email: 'A@X.example' });
    expect((await status('S-1')).others).toBe(1);
    // A one-off is not grouped.
    expect(await status('S-6')).toMatchObject({ grouped: false, others: 0 });
  });
});

void idOf;

// ================================================================ round 2 (review/r2-codex.md)

describe('r2 #1 a pull-out and a POST never both win', () => {
  it('a pull-out before the POST step cancels the claimed delivery', async () => {
    const { sendId } = await foldAndPlan('S-1');
    let done = false;
    fakeSql.hook = async (q, params) => {
      if (!done && /^UPDATE updates SET post_started_ms/.test(q) && params.includes(k('S-2'))) {
        done = true;
        fakeSql.hook = null;
        expect((await invoke('pullOut', { pileId: clusterOf('S-1'), requestId: k('S-2') })).ok).toBe(true);
      }
    };
    await drain();
    expect(appComments('S-2')).toHaveLength(0);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ posted: 2, cancelled: 1 });
  });
  it('a pull-out while the POST is in flight says the update may still arrive', async () => {
    await foldAndPlan('S-1');
    let r: { updateInFlight?: boolean } | undefined;
    site.hook = async (method, path) => {
      if (!r && method === 'POST' && path.includes(`${k('S-2')}/comment`)) r = await invoke('pullOut', { pileId: clusterOf('S-1'), requestId: k('S-2') });
    };
    await drain();
    expect(r).toMatchObject({ ok: true, updateInFlight: true });
  });
});

describe('r2 #2 a request that changed since approval is not written to', () => {
  it('a new reporter or a new security level cancels the delivery for a fresh approval', async () => {
    const { sendId } = await foldAndPlan('S-1');
    site.issues.get(k('S-2'))!.reporter = 'someone-else';
    site.issues.get(k('S-3'))!.security = '10001';
    await drain();
    expect(appComments('S-2')).toHaveLength(0);
    expect(appComments('S-3')).toHaveLength(0);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ posted: 1, cancelled: 2 });
  });
});

describe('r2 #3 Rovo never returns stored explanations', () => {
  it('a stored why naming a restricted request is not disclosed', async () => {
    const d = fakeSql.rows('decisions').find((x) => x.id === `engine:${k('S-2')}`)!;
    const payload = { ...JSON.parse(String(d.payload)), why: `shared: same order ref as ${k('S-1')}; score 7; adjudicated: like ${k('S-1')}'s secret order` };
    fakeSql.db.prepare('UPDATE decisions SET payload = ? WHERE id = ?').run(JSON.stringify(payload), String(d.id));
    site.hide('agent-1', k('S-1'));
    const out = JSON.stringify(await app.explainRequest({ requestKey: k('S-2') }, { principal: { accountId: 'agent-1' } }));
    expect(out).not.toContain(k('S-1'));
    expect(out).not.toContain('secret');
  });
});

describe('r2 #4 a journal entry that no replay could apply is never committed', () => {
  it('a statement over the per-request limit is refused before the commit point', async () => {
    const { commit } = await import('../../src/forge/state.js');
    await expect(commit('DEMO', null, [{ q: 'UPDATE engine_meta SET pass_requested_ms = ? WHERE project_key = ?', p: ['x'.repeat(800_000), 'DEMO'] }], T0)).rejects.toThrow(/statement limit/);
    expect(fakeSql.rows('journal').filter((j) => j.state === 'open')).toEqual([]);
  });
});

describe('r2 #5 a claimed delivery of a request that left the pile still ends', () => {
  it('an expired posting row is reconciled and closed even after the request left', async () => {
    const { sendId } = await foldAndPlan('S-1');
    let crashed = false;
    fakeSql.hook = (q, params) => {
      if (!crashed && /^UPDATE updates SET state = 'posted'/.test(q) && params.includes(k('S-2'))) {
        crashed = true;
        throw new Error('worker died after the POST started');
      }
    };
    site.failures.push({ method: 'POST', re: new RegExp(`${k('S-2')}/comment$`), status: 503 }); // nothing was created
    await drain(200).catch(() => undefined);
    fakeSql.hook = null;
    expect((await invoke('pullOut', { pileId: clusterOf('S-1'), requestId: k('S-2') })).ok).toBe(true);
    fakeSql.db.prepare('UPDATE updates SET lease_until = 0').run();
    await pushJob({ kind: 'send', sendId });
    await drain(200);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ state: 'done' });
  });
});

describe('r2 #7 an unconfirmed delivery is final and counts as told', () => {
  it('update 2 does not write again to a requester whose update 1 may have arrived', async () => {
    site.failures.push({ method: 'POST', re: new RegExp(`${k('S-1')}/comment$`), status: 502, afterEffect: true });
    for (let i = 0; i < 10; i++) site.failures.push({ method: 'GET', re: new RegExp(`${k('S-1')}/comment\\?`), status: 500 });
    const { pile } = await foldAndPlan('S-1');
    await drain();
    expect(appComments('S-1')).toHaveLength(1);
    expect(await invoke('sendUpdate', { pileId: pile.id, n: 2, bodies: { EN: 'again' } })).toMatchObject({ ok: false, error: expect.stringMatching(/told already/) });
    expect(appComments('S-1')).toHaveLength(1);
  });
});

describe('r2 #8 #17 portal answers', () => {
  it('the same answer twice posts one comment; "still blocked" reopens a cleared incident', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    const reporter = site.issues.get(k('S-1'))!.reporter;
    const ctx = { moduleKey: 'pileup-portal-status', accountType: 'customer', accountId: reporter, extension: { request: { key: k('S-1') } } };
    await invokePortal('answerRequestStatus', { answer: 'moving' }, ctx);
    await invokePortal('answerRequestStatus', { answer: 'moving' }, ctx);
    expect(site.issues.get(k('S-1'))!.comments.filter((c) => c.author === reporter)).toHaveLength(1);
    for (const id of ['S-2', 'S-3']) await invoke('markVerified', { pileId: p, requestId: k(id), verified: true });
    expect(await invoke('clearPile', { pileId: p })).toEqual({ ok: true });
    await invokePortal('answerRequestStatus', { answer: 'blocked' }, ctx);
    expect((await pileOf('S-1')).state).not.toBe('cleared');
  });
});

describe('r2 #9 the update is public, explicitly, and confirmed', () => {
  it('the comment carries sd.public.comment internal:false and JSM shows it to the customer', async () => {
    await foldAndPlan('S-1');
    await drain();
    const c = appComments('S-1')[0]!;
    expect(c.public).toBe(true);
    expect(c.properties?.get('sd.public.comment')).toEqual({ internal: false });
  });
});

describe('r2 #10 a refused link is recorded and the send finishes', () => {
  it('a 403 on one link ends the send as done, with the failure reported', async () => {
    site.failures.push({ method: 'POST', re: /^\/rest\/api\/3\/issueLink$/, status: 403 });
    const { sendId } = await foldAndPlan('S-1');
    await drain();
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ state: 'done', posted: 3, error: expect.stringMatching(/could not be linked/) });
  });
});

describe('r2 #11 a forged token is not adopted as the incident', () => {
  it('only an issue the app created in the project counts', async () => {
    let forged = '';
    site.hook = async (method, path) => {
      if (!forged && method === 'POST' && path === '/rest/api/3/issue') {
        const token = String(fakeSql.rows('clusters').find((c) => c.incident_token)!.incident_token);
        forged = 'DEMO-777';
        site.issues.set(forged, { ...site.issues.get(k('S-6'))!, key: forged, id: '7777', isRequest: false, issueTypeId: '12', creator: 'mallory', reporter: 'mallory', properties: new Map([['pileup.incident', { token }]]), comments: [] });
        site.failures.push({ method: 'POST', re: /^\/rest\/api\/3\/issue$/, status: 503 });
      }
    };
    const { sendId } = await foldAndPlan('S-1');
    const job = pushed.shift()!;
    await app.worker({ body: job.body, queueName: job.queue, jobId: job.jobId, eventId: 'e' } as never);
    site.hook = null;
    fakeSql.db.prepare('UPDATE clusters SET incident_ambiguous_ms = 0').run();
    await drain();
    expect((await invoke('getSendStatus', { sendId })).incidentKey).not.toBe(forged);
    expect(site.links.some((l) => l.outward === forged)).toBe(false);
  });
});

describe('r2 #17 a cleared incident takes no new request automatically', () => {
  it('a matching request after clearing starts its own pile', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    for (const id of ['S-1', 'S-2', 'S-3']) await invoke('markVerified', { pileId: p, requestId: k(id), verified: true });
    expect((await invoke('clearPile', { pileId: p })).ok).toBe(true);
    await setupMore([T('S-9', '10:00', 'GLS|DE|http_5xx|label_failure|', 'Iota')]);
    expect(clusterOf('S-9')).not.toBe(p);
  });
});

/** Adds tickets to the running scenario (seeded, delivered, ingested) without a reset. */
async function setupMore(tickets: Ticket[]) {
  site.currentUser = 'admin';
  await seed({ http: userHttp, projectKey: 'DEMO', tickets: [...BASE, ...tickets], dryRun: false, anchor: 'original' });
  for (const is of site.issues.values()) {
    const id = (is.properties.get(SEED_PROPERTY) as { id?: string } | undefined)?.id;
    if (id) keyOf.set(id, is.key);
  }
  site.currentUser = 'agent-1';
  at(T0 + 3_600_000);
  await deliverEvents();
  await drain();
}

describe('r2 #18 #19 the stored copy follows Jira', () => {
  it.each(['rate limit', 'failed signature deletion'])('rebuilds the edited request’s signature after a %s', async (failure) => {
    const key = k('S-1');
    site.editIssue(key, { summary: 'S-1 {{DPD|IT|label_limit_exceeded|label_failure|}}' });
    if (failure === 'rate limit') {
      let fails = 2;
      sigScript = (req) => {
        if (fails-- > 0) throw Object.assign(new Error('429'), { status: 429 });
        return sigOf(req.user);
      };
    } else {
      fakeSql.failNext = { re: /^DELETE FROM signatures/, error: 'connection lost' };
    }
    await deliverEvents();
    expect((await drain()).retried).toBe(1);
    const sig = fakeSql.rows('signatures').find((s) => s.issue_key === key);
    expect(JSON.parse(String(sig?.sig ?? 'null'))).toMatchObject({ carrier: 'DPD', carrier_country: 'IT' });
  });
  it('an edited description is refreshed; a request moved before its ingest is not stored', async () => {
    site.editIssue(k('S-1'), { description: 'redacted' });
    await deliverEvents();
    await drain();
    expect((await invoke('getRequest', { requestId: k('S-1') })).request.description).toBe('redacted');
    await setupMore([]);
    const { ingestRequest: ingest } = await import('../../src/forge/ingest.js');
    site.issues.get(k('S-6'))!.movedTo = 'OPS-5';
    site.issues.set('OPS-5', { ...site.issues.get(k('S-6'))!, key: 'OPS-5', projectKey: 'OPS', movedTo: undefined });
    fakeSql.db.prepare('DELETE FROM tickets WHERE issue_key = ?').run(k('S-6'));
    expect(await ingest(k('S-6'), 'DEMO')).toBe('moved');
    expect(fakeSql.rows('tickets').some((t) => t.issue_key === k('S-6'))).toBe(false);
  });
  it('a request placed before ingest numbers existed gets one instead of staying stuck', async () => {
    fakeSql.db.prepare('UPDATE tickets SET ingest_seq = NULL WHERE issue_key = ?').run(k('S-2'));
    expect(await ingestRequest(k('S-2'))).toBe('duplicate');
    expect(fakeSql.rows('tickets').find((t) => t.issue_key === k('S-2'))!.ingest_seq).not.toBeNull();
  });
  it('verifications recorded before the per-incident table are carried over', async () => {
    const stmt = (await import('../../src/forge/schema.js')).MIGRATIONS.find(([n]) => n === 'v048_verifs_backfill')![1];
    fakeSql.db.prepare("INSERT INTO verifications (issue_key, project_key, cluster_id, verified, actor_id, at_ms) VALUES ('DEMO-1', 'DEMO', 'C1', 1, 'a', 1)").run();
    fakeSql.execute(stmt);
    expect(fakeSql.rows('verifs').find((v) => v.issue_key === 'DEMO-1')).toMatchObject({ cluster_id: 'C1', verified: 1 });
  });
});

describe('r2 #21 #22 who was told does not depend on who looks; send ids disclose nothing', () => {
  it('a requester told on a request another agent cannot see is not written to again', async () => {
    const same = { requester: { name: 'Kappa desk', email: 'desk@kappa.example.org', org: 'Kappa' } };
    await setup([...BASE, T('K-1', '08:15', 'GLS|DE|http_5xx|label_failure|', 'Kappa', same), T('K-2', '08:25', 'GLS|DE|http_5xx|label_failure|', 'Kappa', same)]);
    const p = clusterOf('S-1');
    expect(clusterOf('K-1')).toBe(p);
    site.hide('agent-1', k('K-2'));
    await invoke('fold', { pileId: p });
    await invoke('sendUpdate', { pileId: p, n: 1, bodies: { EN: 'one' } });
    await drain();
    expect(appComments('K-1')).toHaveLength(1);
    site.hidden.clear();
    site.hide('agent-2', k('K-1'));
    const r = await invoke('sendUpdate', { pileId: p, n: 2, bodies: { EN: 'two' } }, agentContext(), 'agent-2');
    expect(r).toMatchObject({ ok: false });
    expect(appComments('K-2')).toHaveLength(0);
  });
  it('an agent who can see none of a pile learns nothing from its send id', async () => {
    const { pile, sendId } = await foldAndPlan('S-1');
    for (const id of ['S-1', 'S-2', 'S-3']) site.hide('agent-2', k(id));
    expect(await invoke('sendUpdate', { pileId: pile.id, n: 1, bodies: {} }, agentContext(), 'agent-2')).toMatchObject({ ok: false });
    expect(await invoke('getSendStatus', { sendId }, agentContext(), 'agent-2')).toEqual({ ok: false, error: 'unknown send' });
  });
});

describe('r2 #23 #24 #25 #28 #29 #30', () => {
  it('#23 a proposal is described by Pileup, not by the model', async () => {
    reconcileAnswer = [{ op: 'move', cluster_ids: [], ticket_ids: [k('S-6')], to_cluster: clusterOf('S-1'), reason: 'like the secret Kappa order 4711', evidence_ids: [k('S-6')] }];
    await pass(T0 + 3_600_000);
    const [p] = await invoke<{ reason: string }[]>('listProposals', {});
    expect(p!.reason).not.toMatch(/secret/);
    expect(p!.reason).toMatch(/^Move /);
  });
  it('#24 a JSM request is refused as the incident even before Pileup has read it', async () => {
    site.issues.set('DEMO-600', { ...site.issues.get(k('S-6'))!, key: 'DEMO-600', id: '6000', isRequest: true, issueTypeId: '12', comments: [] });
    expect(await invoke('fold', { pileId: clusterOf('S-1'), incidentKey: 'DEMO-600' })).toMatchObject({ ok: false, error: expect.stringMatching(/customer request/) });
  });
  it('#25 a forgotten request leaves no reply row', async () => {
    await pushJob({ kind: 'reply', issueKey: k('S-6'), atMs: 5 });
    await drain();
    site.deleteIssue(k('S-6'));
    await deliverEvents();
    await drain();
    expect(fakeSql.rows('replies').some((r) => r.issue_key === k('S-6'))).toBe(false);
  });
  it('#28 schema readiness is checked per invocation, not cached for the process', async () => {
    const { ensureSchema } = await import('../../src/forge/schema.js');
    await ensureSchema();
    fakeSql.reset(); // another installation served by this warm runtime
    await ensureSchema();
    expect(() => fakeSql.rows('tickets')).not.toThrow();
  });
  it('#29 an unanswered permission check fails the send instead of narrowing its audience', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    site.failures.push({ method: 'POST', re: /permissions\/check/, status: 429 });
    expect(await invoke('sendUpdate', { pileId: p, n: 1, bodies: { EN: 'x' } })).toMatchObject({ ok: false, error: expect.stringMatching(/could not check permissions/) });
  });
  it('#30 clearing with partial visibility says only that verification is incomplete', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    site.hide('agent-1', k('S-3'));
    expect(await invoke('clearPile', { pileId: p })).toEqual({ ok: false, error: 'Not every request in this incident is verified yet.' });
  });
});

describe('r2 #20 #26 retries and bounds', () => {
  it('#20 an ingest keeps retrying past the ordinary retry cap', async () => {
    sigScript = () => {
      throw Object.assign(new Error('overloaded'), { status: 529 });
    };
    fakeSql.db.prepare('UPDATE tickets SET ingest_seq = NULL WHERE issue_key = ?').run(k('S-6'));
    fakeSql.db.prepare('DELETE FROM signatures WHERE issue_key = ?').run(k('S-6'));
    fakeSql.db.prepare('DELETE FROM memberships WHERE issue_key = ?').run(k('S-6'));
    const r = await app.worker({ body: { kind: 'ingest', issueKey: k('S-6') }, queueName: 'q', jobId: 'j', eventId: 'e', retryContext: { retryCount: 20, retryReason: 'x', retryData: {} } } as never);
    expect((r as unknown as { _retry?: boolean })._retry).toBe(true);
  });
  it('#26 the queue view is bounded in encoded bytes', async () => {
    const { boundView } = await import('../../src/forge/view.js');
    const v = await view();
    v.piles[0]!.members[0]!.description = 'é'.repeat(3000); // 2 bytes each
    const bounded = boundView(structuredClone(v), JSON.stringify(v).length);
    expect(new TextEncoder().encode(JSON.stringify(bounded)).length).toBeLessThanOrEqual(JSON.stringify(v).length);
  });
});

// ================================================================ round 3 (review/r3-backend-codex.md)

describe('r3 #2 a sender works from the row it claimed, not from its batch copy', () => {
  it('a second sender whose batch predates the first one’s ambiguous POST searches instead of posting again', async () => {
    const { sendHooks } = await import('../../src/forge/updates.js');
    const { sendId } = await foldAndPlan('S-1');
    let nested = false;
    sendHooks.beforeDelivery = async (key) => {
      if (!nested && key === k('S-1')) {
        nested = true;
        site.failures.push({ method: 'POST', re: new RegExp(`${k('S-1')}/comment$`), status: 502, afterEffect: true });
        await runSend(sendId); // sender A: posts S-1, loses the response, releases it
      }
    };
    try {
      await runSend(sendId); // sender B, holding its batch copy of S-1 from before A ran
    } finally {
      sendHooks.beforeDelivery = undefined;
    }
    await drain();
    expect(appComments('S-1')).toHaveLength(1);
  });
});

describe('r3 #3 approval never goes to someone the draft was not for', () => {
  it('a reporter changed in Jira before approval refuses the plan and refreshes the copy', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    site.issues.get(k('S-2'))!.reporter = 'bob';
    pushed.length = 0;
    expect(await invoke('sendUpdate', { pileId: p, n: 1, bodies: { EN: 'x' } })).toMatchObject({ ok: false, error: expect.stringMatching(/changed in Jira/) });
    expect(pushed.map((e) => e.body)).toContainEqual({ kind: 'refresh', issueKey: k('S-2') });
  });
  it('a plan without an approval snapshot fails closed', async () => {
    const { sendId } = await foldAndPlan('S-1');
    const plan = fakeSql.rows('send_plans')[0]!;
    const bare = (JSON.parse(String(plan.recipients)) as { issueKey: string; lang: string; requester: string }[]).map(({ issueKey, lang, requester }) => ({ issueKey, lang, requester }));
    fakeSql.db.prepare('UPDATE send_plans SET recipients = ?').run(JSON.stringify(bare));
    await drain();
    expect(appComments('S-1')).toHaveLength(0);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ posted: 0, cancelled: 3 });
  });
});

describe('r3 #5 only JSM’s yes counts as delivered', () => {
  it('an unanswered visibility check is retried without posting again; an internal note is never counted', async () => {
    site.forceInternal.add(k('S-1'));
    site.failures.push({ method: 'GET', re: new RegExp(`request/${k('S-1')}/comment/\\w+$`), status: 500 });
    const { sendId } = await foldAndPlan('S-1');
    await drain();
    expect(site.calls.filter((c) => c.method === 'POST' && c.path.endsWith(`${k('S-1')}/comment`))).toHaveLength(1);
    expect(await invoke('getSendStatus', { sendId })).toMatchObject({ posted: 2, failed: 1, error: expect.stringMatching(/internal note/) });
  });
});

describe('r3 #6 #21 links follow the approval and the membership', () => {
  it('a request cancelled for a security change is not linked', async () => {
    await foldAndPlan('S-1');
    site.issues.get(k('S-2'))!.security = '10001';
    await drain();
    expect(site.links.some((l) => l.inward === k('S-2'))).toBe(false);
    expect(site.links.some((l) => l.inward === k('S-1'))).toBe(true);
  });
  it('pulling a request out after the send removes the link Pileup made, and only that one', async () => {
    const { pile } = await foldAndPlan('S-1');
    await drain();
    const inc = String(fakeSql.rows('clusters').find((c) => c.incident_key)!.incident_key);
    site.links.push({ id: '999', type: 'Relates', inward: k('S-3'), outward: inc }); // someone else's link
    expect((await invoke('pullOut', { pileId: pile.id, requestId: k('S-2') })).ok).toBe(true);
    expect(site.links.some((l) => l.inward === k('S-2') && l.outward === inc)).toBe(false);
    expect((await invoke('pullOut', { pileId: pile.id, requestId: k('S-3') })).ok).toBe(true);
    expect(site.links.some((l) => l.id === '999')).toBe(true);
  });
});

describe('r3 #8 the send is bound to what the agent reviewed', () => {
  it('a recipient the agent did not review refuses the send; the incident title is the approved one', async () => {
    const p = await pileOf('S-1');
    await invoke('fold', { pileId: p.id });
    expect(await invoke('sendUpdate', { pileId: p.id, n: 1, bodies: { EN: 'x' }, audience: [k('S-1'), k('S-2')] })).toMatchObject({ ok: false, error: expect.stringMatching(/joined since/) });
    expect((await invoke('sendUpdate', { pileId: p.id, n: 1, bodies: { EN: 'x' }, audience: [k('S-1'), k('S-2'), k('S-3')] })).ok).toBe(true);
    await drain();
    const inc = [...site.issues.values()].find((i) => i.properties.has('pileup.incident'))!;
    expect(inc.summary).toBe(`Pileup: ${fakeSql.rows('send_plans')[0]!.title}`);
  });
});

describe('r3 #9 #10 portal answers', () => {
  const ctx = (acc: string, key: string) => ({ moduleKey: 'pileup-portal-status', accountType: 'customer', accountId: acc, extension: { request: { key } } });
  it('posts the portal answer with the note and keeps a second note on the same answer', async () => {
    const key = k('S-1');
    await invoke('fold', { pileId: clusterOf('S-1') });
    const issue = site.issues.get(key)!;
    const answer = (comment: string, submissionId: string) => invokePortal('answerRequestStatus', { answer: 'blocked', comment, submissionId }, ctx(issue.reporter, key));
    expect(await answer('Order 123', 'first')).toMatchObject({ recorded: true, posted: true });
    await answer('Order 123', 'first');
    await answer('Order 123', 'repeat');
    expect(await answer('Order 456 too', 'second')).toMatchObject({ recorded: true, posted: true });
    expect(issue.comments.map((c) => c.body)).toEqual(['My orders are still blocked.\n\nOrder 123', 'My orders are still blocked.\n\nOrder 456 too']);
  });
  it('a former reporter cannot answer, even before Pileup’s copy is refreshed', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    const old = site.issues.get(k('S-1'))!.reporter;
    site.issues.get(k('S-1'))!.reporter = 'new-reporter';
    expect(await invokePortal('answerRequestStatus', { answer: 'moving' }, ctx(old, k('S-1')))).toMatchObject({ ok: false });
    expect((await pileOf('S-1')).verified).toBe(0);
  });
  it('a failed comment is retried; an answer outside an incident is not posted twice', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    const rep1 = site.issues.get(k('S-1'))!.reporter;
    site.failures.push({ method: 'POST', re: new RegExp(`servicedeskapi/request/${k('S-1')}/comment$`), status: 500 });
    expect(await invokePortal('answerRequestStatus', { answer: 'moving' }, ctx(rep1, k('S-1')))).toMatchObject({ ok: true, posted: false });
    expect(await invokePortal('answerRequestStatus', { answer: 'moving' }, ctx(rep1, k('S-1')))).toMatchObject({ ok: true, posted: true });
    expect(site.issues.get(k('S-1'))!.comments.filter((c) => c.author === rep1)).toHaveLength(1);
    const rep6 = site.issues.get(k('S-6'))!.reporter;
    await invokePortal('answerRequestStatus', { answer: 'blocked' }, ctx(rep6, k('S-6')));
    await invokePortal('answerRequestStatus', { answer: 'blocked' }, ctx(rep6, k('S-6')));
    expect(site.issues.get(k('S-6'))!.comments.filter((c) => c.author === rep6)).toHaveLength(1);
  });
});

describe('r3 #11 #12 #18 the incident stays workable', () => {
  it('a first send that failed before posting does not lock the fold', async () => {
    const p = clusterOf('S-1');
    site.issues.set('DEMO-500', { ...site.issues.get(k('S-6'))!, key: 'DEMO-500', id: '9002', isRequest: false, issueTypeId: '14', comments: [] });
    expect((await invoke('fold', { pileId: p, incidentKey: 'DEMO-500' })).ok).toBe(true);
    site.issues.get('DEMO-500')!.isRequest = true; // it became a customer request
    const r = await invoke('sendUpdate', { pileId: p, n: 1, bodies: { EN: 'x' } });
    await drain();
    expect(await invoke('getSendStatus', { sendId: r.sendId })).toMatchObject({ state: 'failed' });
    expect(await invoke('unfold', { pileId: p })).toEqual({ ok: true });
  });
  it('a folded incident left with one request stays a pile', async () => {
    await setup([T('S-1', '08:00', 'GLS|DE|http_5xx|label_failure|', 'Alpha'), T('S-2', '08:10', 'GLS|DE|http_5xx|label_failure|', 'Beta')]);
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    expect((await invoke('pullOut', { pileId: p, requestId: k('S-2') })).ok).toBe(true);
    const v = await view();
    expect(v.piles.map((x) => x.id)).toContain(p);
    expect((await invoke('sendUpdate', { pileId: p, n: 1, bodies: { EN: 'x' } })).ok).toBe(true);
  });
  it('withdrawing a verification reopens a cleared incident', async () => {
    const p = clusterOf('S-1');
    await invoke('fold', { pileId: p });
    for (const id of ['S-1', 'S-2', 'S-3']) await invoke('markVerified', { pileId: p, requestId: k(id), verified: true });
    expect((await invoke('clearPile', { pileId: p })).ok).toBe(true);
    await invoke('markVerified', { pileId: p, requestId: k('S-2'), verified: false });
    expect((await pileOf('S-1')).state).toBe('verifying');
  });
});

describe('r3 #16 #17 #19 nothing hidden leaks through warnings or status', () => {
  it('a stored warning naming a request the caller cannot open hides the proposal', async () => {
    await repoInsert({ warnings: JSON.stringify([`${k('S-3')} was not read (needs a look); an agent places it`]) });
    expect(await invoke('listProposals', {})).toHaveLength(1);
    site.hide('agent-1', k('S-3'));
    expect(await invoke('listProposals', {})).toHaveLength(0);
  });
  it('send status never names an incident the caller cannot open', async () => {
    site.failures.push({ method: 'POST', re: /^\/rest\/api\/3\/issueLink$/, status: 403 });
    const { sendId } = await foldAndPlan('S-1');
    await drain();
    const inc = String(fakeSql.rows('clusters').find((c) => c.incident_key)!.incident_key);
    site.hide('agent-2', inc);
    const st = await invoke('getSendStatus', { sendId }, agentContext(), 'agent-2');
    expect(st.incidentKey).toBeNull();
    expect(JSON.stringify(st)).not.toContain(inc);
  });
  it('a Rovo proposal carries the core warnings, and new ones need a fresh review', async () => {
    const r = (await app.proposeFold({ requestKey: k('S-4'), pileId: clusterOf('S-1') }, { principal: { accountId: 'agent-1' } })) as { proposalId: string };
    const [p] = await invoke<{ id: string; warnings: string[] }[]>('listProposals', {});
    expect(p!.warnings.join(' ')).toMatch(/carriers differ/);
    fakeSql.db.prepare("UPDATE proposals SET warnings = '[]' WHERE id = ?").run(r.proposalId);
    expect(await invoke('acceptProposal', { proposalId: r.proposalId })).toMatchObject({ ok: false, error: expect.stringMatching(/new warnings/) });
    expect((await invoke('acceptProposal', { proposalId: r.proposalId })).ok).toBe(true);
  });
});

async function repoInsert(over: Record<string, unknown>) {
  const repo = await import('../../src/forge/repo.js');
  await repo.insertProposal({
    id: 'DEMO:test:1',
    project_key: 'DEMO',
    pass: 1,
    source: 'reconcile',
    op: 'move',
    payload: JSON.stringify({ op: 'move', cluster_ids: [], ticket_ids: [k('S-6')], to_cluster: clusterOf('S-4'), reason: 'r', evidence_ids: [k('S-6')] }),
    status: 'pending',
    warnings: '[]',
    detail: null,
    created_ms: T0,
    decided_ms: null,
    decided_by: null,
    expect: null,
    ...over,
  } as never);
}

describe('r3 #4 #14 #23 derived data follows the source; Rovo gets structured facts; the view stays bounded', () => {
  it('editing the text re-reads the signature; a new reporter brings their organizations', async () => {
    // As extracted from the original text: an order number the agent later removes in Jira.
    const row = fakeSql.rows('signatures').find((x) => x.issue_key === k('S-1'))!;
    fakeSql.db.prepare('UPDATE signatures SET sig = ? WHERE issue_key = ?').run(JSON.stringify({ ...JSON.parse(String(row.sig)), order_refs: ['SECRET-1234'] }), k('S-1'));
    expect(JSON.stringify(fakeSql.rows('signatures').find((x) => x.issue_key === k('S-1'))!.sig)).toContain('SECRET-1234');
    site.editIssue(k('S-1'), { summary: 'redacted {{GLS|DE|http_5xx|label_failure|}}', description: 'redacted' });
    await deliverEvents();
    await drain();
    expect(JSON.stringify(fakeSql.rows('signatures').find((x) => x.issue_key === k('S-1'))!.sig)).not.toContain('SECRET-1234');
    const other = site.issues.get(k('S-4'))!.reporter;
    site.editIssue(k('S-1'), { reporter: other });
    await deliverEvents();
    await drain();
    const t = fakeSql.rows('tickets').find((x) => x.issue_key === k('S-1'))!;
    expect(t.requester_org).toBe('Delta');
  });
  it('Rovo answers carry no customer-written text', async () => {
    const list = JSON.stringify(await app.listPiles({ projectKey: 'DEMO' }, { principal: { accountId: 'agent-1' } }));
    expect(list).not.toContain('GLS API 503');
    const ex = (await app.explainRequest({ requestKey: k('S-1') }, { principal: { accountId: 'agent-1' } })) as { read: Record<string, unknown> };
    expect(ex.read.gist).toBeUndefined();
  });
  it('a view dominated by unread requests is still bounded', async () => {
    const { boundView } = await import('../../src/forge/view.js');
    const v = await view();
    v.unreadDemo = Array.from({ length: 2000 }, (_, i) => ({ id: `DEMO-${i}`, at: v.now, summary: 'x'.repeat(200), org: 'o', lang: 'EN' as const }));
    const max = 50_000;
    expect(new TextEncoder().encode(JSON.stringify(boundView(v, max))).length).toBeLessThanOrEqual(max);
  });
});

describe('parent incident type (Dec 20, live: a customer service project without Incident, Problem or Task)', () => {
  const CUSTOMER_SERVICE = { '10': { name: 'Service request', subtask: false }, '13': { name: 'Sub-task', subtask: true }, '20': { name: 'New Feature', subtask: false }, '21': { name: 'Bug', subtask: false }, '22': { name: 'Support', subtask: false }, '23': { name: 'Developer escalation', subtask: false } };
  async function sendFirst() {
    const { sendId } = await foldAndPlan('S-1');
    await drain();
    return invoke('getSendStatus', { sendId });
  }

  it('creates the parent as Support, and the parent is never read as a request', async () => {
    site.issueTypeNames = CUSTOMER_SERVICE;
    const st = await sendFirst();
    expect(st).toMatchObject({ ok: true, state: 'done', posted: 3, failed: 0 });
    const parent = site.issues.get(st.incidentKey)!;
    expect(parent.issueTypeId).toBe('22');
    // Even if the app's own create event came through (ignoreSelf failing), the parent is not ingested.
    const tickets = fakeSql.rows('tickets').length;
    await app.onIssueEvent({ eventType: 'avi:jira:created:issue', issue: { key: parent.key, fields: { project: { key: 'DEMO', projectTypeKey: 'service_desk' } } } });
    await drain();
    expect(fakeSql.rows('tickets')).toHaveLength(tickets);
    expect(fakeSql.rows('memberships').some((m) => m.issue_key === parent.key)).toBe(false);
  });

  it('skips a type with a required field Pileup does not fill, and never picks New Feature', async () => {
    site.issueTypeNames = CUSTOMER_SERVICE;
    site.createRequires = { '22': [{ fieldId: 'customfield_10050', required: true, hasDefaultValue: false }], '21': [{ fieldId: 'customfield_10051', required: true, hasDefaultValue: false }] };
    const st = await sendFirst();
    expect(st).toMatchObject({ ok: true, state: 'done', posted: 3 });
    expect(site.issues.get(st.incidentKey)!.issueTypeId).toBe('23');
  });

  it('says why when no type can be used', async () => {
    site.issueTypeNames = { '10': { name: 'Service request', subtask: false }, '20': { name: 'New Feature', subtask: false }, '24': { name: 'Epic', subtask: false } };
    const st = await sendFirst();
    expect(st).toMatchObject({ ok: true, state: 'failed', error: expect.stringMatching(/no issue type Pileup can create the parent incident with/) });
  });
});
