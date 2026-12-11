// Rovo action handlers (also served over rovo:mcp). They read stored state only. The one exception is propose-fold,
// which records a pending proposal and changes nothing else: an agent accepts or declines it in Pileup.
// Inputs can be invented by the model, so every id is checked against a pattern and against stored state.
//
// The app reads SQL as itself, so each action first asks Jira, as the calling user, whether they are an agent of the
// project, then builds every answer (lists, counts, quotes, drafts, proposals) only from requests that user may
// open. A request they cannot open gets the same answer as one that does not exist.
import { callerVisibility, Denied, permittedKeys, requireAgent } from './auth';
import { now } from './clock';
import { isMissingTable } from './db';
import { schemaReady, SchemaPending } from './schema';
import * as repo from './repo';
import { expectOf, warningsFor } from './passes';
import { factsOf, isPile, loadSnapshot, pileDetail } from './view';
import { drafts, toLang } from './words';
import type { Lang } from './contract';
import { fingerprint, loadEngine } from './state';

interface ActionPayload {
  projectKey?: string;
  requestKey?: string;
  pileId?: string;
  context?: { jira?: { projectKey?: string; issueKey?: string } };
}
interface ActionContext {
  principal?: { accountId?: string };
  accountId?: string;
}

const KEY = /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/;
const PROJECT = /^[A-Z][A-Z0-9_]{0,30}$/;
const CLUSTER = /^C\d{1,9}$/;

function projectOf(p: ActionPayload): string | null {
  const fromKey = (k?: string) => (k && KEY.test(k) ? k.replace(/-\d+$/, '') : undefined);
  const k = (p.projectKey || p.context?.jira?.projectKey || fromKey(p.requestKey) || fromKey(p.context?.jira?.issueKey) || '').toUpperCase();
  return PROJECT.test(k) ? k : null;
}

const NO_ACCESS = (p: string) => `You don't have access to ${p}, so I can't show its requests.`;
const NOT_FOUND = (k: string) => `I can't find ${k} among the requests Pileup has read that you can open. Requests are read a few minutes after they arrive.`;
const NOT_READY = 'Pileup is still setting up on this site. Try again in a few minutes.';

const accountOf = (c?: ActionContext) => c?.principal?.accountId ?? c?.accountId ?? 'rovo-user';

/** Runs a handler: the caller must be an agent of the project; storage not created yet is a plain answer. */
async function answer<T>(projectKey: string | null, context: ActionContext | undefined, f: () => Promise<T>): Promise<T | string> {
  try {
    if (projectKey) await requireAgent(projectKey, accountOf(context));
    await schemaReady();
    return await f();
  } catch (e) {
    if (e instanceof Denied) return NO_ACCESS(projectKey ?? 'that project');
    if (isMissingTable(e) || e instanceof SchemaPending) return NOT_READY;
    throw e;
  }
}

/** The stored request `key`, if the caller may open it. */
async function visibleRequest(key: string): Promise<repo.TicketRow | null> {
  const row = await repo.getTicket(key);
  if (!row) return null;
  return (await permittedKeys([row])).has(key) ? row : null;
}

/**
 * Structured facts only. Rovo's agent can record proposals, so its tool results carry no customer-written text (no
 * quotes, no gists): only validated fields (carrier, country, error class, symptom, counts).
 */
const whyLines = (p: ReturnType<typeof pileDetail>['view']) =>
  p.why.filter((w) => w.kind !== 'quote').map((w) => `${w.title}: ${w.label} in ${w.matches.length} of ${p.blast.requests}`);

export const listPiles = (payload: ActionPayload, context?: ActionContext) => {
  const projectKey = projectOf(payload);
  if (!projectKey) return Promise.resolve('Tell me the service project key, for example SUP.');
  return answer(projectKey, context, async () => {
    const s = await loadSnapshot(projectKey, now(), callerVisibility);
    const piles = [...s.members.keys()]
      .filter((id) => isPile(s, id))
      .map((id) => pileDetail(s, id).view)
      .sort((a, b) => b.blast.requests - a.blast.requests);
    if (!piles.length) return `No piles in ${projectKey} right now that you can see.`;
    return {
      projectKey,
      piles: piles.map((p) => ({
        pileId: p.id,
        headline: p.headline,
        state: p.state,
        requests: p.blast.requests,
        requesters: p.blast.requesters,
        clients: p.blast.clients,
        sites: p.blast.sites,
        first: p.first,
        last: p.last,
        why: whyLines(p),
      })),
    };
  });
};

export const explainRequest = (payload: ActionPayload, context?: ActionContext) => {
  const key = payload.requestKey ?? payload.context?.jira?.issueKey;
  if (!key || !KEY.test(key)) return Promise.resolve('Give me a request key like SUP-123.');
  return answer(key.replace(/-\d+$/, ''), context, async () => {
    // Existence is disclosed only to someone who may open the request.
    const row = await visibleRequest(key);
    const m = row ? await repo.membershipOf(key) : undefined;
    if (!row || !m || m.project_key !== row.project_key) return NOT_FOUND(key);
    const s = await loadSnapshot(m.project_key, now(), callerVisibility, { clusters: [m.cluster_id] });
    const sig = s.sigs.get(key);
    const [d] = await repo.engineDecisions([key]);
    const decision = d ? (JSON.parse(d.payload) as { reconciled?: { op: string; pass: number }[] }) : null;
    const read = sig
      ? { symptom: sig.symptom, carrier: sig.carrier, country: sig.carrier_country, system: sig.system, error: sig.error_signature, orders: sig.order_refs }
      : 'Pileup could not read this request; it is listed for a person to look at and is never grouped silently.';
    if (!isPile(s, m.cluster_id)) {
      return { requestKey: key, inPile: false, read, note: 'No other request you can see shares its cause so far.' };
    }
    const p = pileDetail(s, m.cluster_id).view;
    // Built now, from the code's facts over the requests the caller can open. Stored explanations (the instant
    // tier's "why", an adjudicator's or a pass's reason) are never returned: they can name or describe requests that
    // are restricted, or that were in the pile when they were written.
    const mine = p.why.filter((w) => w.matches.includes(key) && (w.kind !== 'quote' || w.quote?.requestId === key));
    return {
      requestKey: key,
      inPile: true,
      pileId: p.id,
      headline: p.headline,
      state: p.state,
      pileSize: p.blast.requests,
      read,
      whyThisRequest: mine.length ? `It shares ${mine.filter((w) => w.kind !== 'quote').map((w) => `${w.title.toLowerCase()} ${w.label}`).join(', ')} with other requests in the pile.` : 'It shares the pile’s pattern; Pileup or an agent placed it there.',
      laterChanges: decision?.reconciled?.map((r) => (r.pass === 0 ? `${r.op} by an agent` : `${r.op} by review pass ${r.pass}`)) ?? [],
      sharedFacts: whyLines(p),
    };
  });
};

export const draftUpdate = (payload: ActionPayload, context?: ActionContext) => {
  const projectKey = projectOf(payload);
  const pileId = payload.pileId;
  if (!projectKey || !pileId || !CLUSTER.test(pileId)) return Promise.resolve('Give me a pile id from list-piles, for example C12, and the project key.');
  return answer(projectKey, context, async () => {
    const s = await loadSnapshot(projectKey, now(), callerVisibility, { clusters: [pileId] });
    if (!isPile(s, pileId)) return `There is no pile ${pileId} in ${projectKey} that you can see.`;
    const d = pileDetail(s, pileId);
    let byLang = d.view.untold;
    if (!Object.keys(byLang).length) {
      // Nobody is waiting for a first update (forming, or all told): draft for every requester's language.
      byLang = {};
      for (const k of s.members.get(pileId) ?? []) {
        const l: Lang = toLang(s.sigs.get(k)?.lang);
        byLang[l] = (byLang[l] ?? 0) + 1;
      }
    }
    return {
      pileId,
      headline: d.view.headline,
      posted: false,
      note: 'Drafts only. Nothing was sent. An agent sends updates from the Pileup queue page.',
      drafts: drafts(factsOf(s, pileId), byLang, { requesters: d.view.blast.requesters }),
    };
  });
};

export const proposeFold = (payload: ActionPayload, context: ActionContext) => {
  const key = payload.requestKey ?? payload.context?.jira?.issueKey;
  const pileId = payload.pileId;
  if (!key || !KEY.test(key) || !pileId || !CLUSTER.test(pileId)) return Promise.resolve('Give me a request key like SUP-123 and a pile id from list-piles.');
  return answer(key.replace(/-\d+$/, ''), context, async () => {
    const row = await visibleRequest(key);
    const m = row ? await repo.membershipOf(key) : undefined;
    if (!row || !m) return NOT_FOUND(key);
    if (m.cluster_id === pileId) return `${key} is already in pile ${pileId}.`;
    const s = await loadSnapshot(m.project_key, now(), callerVisibility, { clusters: [pileId, m.cluster_id] });
    if (!isPile(s, pileId)) return `There is no pile ${pileId} in ${m.project_key} that you can see.`;
    const t = now();
    const actor = accountOf(context);
    const id = `${m.project_key}:rovo:${t}:${key}`;
    const proposal = { op: 'move' as const, cluster_ids: [], ticket_ids: [key], to_cluster: pileId, reason: `Proposed in Rovo by ${actor}`, evidence_ids: [key] };
    // What the piles look like now: accepting it later fails as stale if either pile changed meanwhile.
    const all = await loadSnapshot(m.project_key, t, null, { clusters: [pileId, m.cluster_id] });
    const exp = {
      tickets: { [key]: m.cluster_id },
      clusters: Object.fromEntries([pileId, m.cluster_id].map((c) => [c, fingerprint(all.members.get(c) ?? [])])),
    } satisfies ReturnType<typeof expectOf>;
    await repo.insertProposal({
      id,
      project_key: m.project_key,
      pass: 0,
      source: 'rovo',
      op: 'move',
      payload: JSON.stringify(proposal),
      status: 'pending',
      // The core's warnings now, so the agent sees them before accepting (acceptance re-checks them).
      warnings: JSON.stringify(warningsFor(proposal, (await loadEngine(m.project_key, t, { clusters: [pileId], tickets: [key] })).state)),
      detail: null,
      created_ms: t,
      decided_ms: null,
      decided_by: null,
      expect: JSON.stringify(exp),
    });
    return { proposalId: id, recorded: true, applied: false, note: `Recorded. ${key} moves into ${pileId} only after an agent accepts the proposal in Pileup.` };
  });
};
