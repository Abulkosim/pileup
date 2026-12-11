import type { ActionResult, PendingProposalView, PortalDefs, RequestDetailView } from '../../../src/forge/contract';
import { DeniedError } from './denied';
import fixture from './fixture.json';
import fixtureProposals from './fixture-proposals.json';
import type { Lang, OneOffView, PileView, QueueView } from './types';

export type { ActionResult, PendingProposalView, RequestDetailView };

/**
 * An action's outcome as the page sees it. `unknown: true` means the call threw or its response was lost:
 * the server may or may not have done it. Never report that as "nothing happened".
 */
export type Outcome<T extends object = object> = ActionResult<T> | { ok: false; error: string; unknown: true };
export const isUnknown = (r: { ok: boolean }): r is { ok: false; error: string; unknown: true } => !r.ok && 'unknown' in r;
export type RequestStatus = ReturnType<PortalDefs['getRequestStatus']>;

/**
 * Where the page gets its data and sends its actions.
 * - forge: the resolvers in src/forge/resolvers.ts, typed by PileupDefs (src/forge/contract.ts).
 * - fixture: the local preview. Built from the dev set's labels, not from the core; actions change only the page.
 */
export interface QueueSource {
	kind: 'forge' | 'fixture';
	/** The clock the data runs on: the demo's "now" in the preview, the real time in Jira. */
	now(): number;
	load(timeZone?: string): Promise<QueueView>;
	fold(pileId: string): Promise<Outcome<{ decisionId: string }>>;
	/** Undo the pile's current fold, whoever folded it and whenever. */
	unfold(pileId: string): Promise<Outcome>;
	/** `updateInFlight`: an update was already being posted to it and may still arrive. */
	pullOut(pileId: string, requestId: string): Promise<Outcome<{ decisionId: string; updateInFlight?: boolean }>>;
	undo(decisionId: string): Promise<Outcome>;
	/** Starts a send. Posting runs in the background; follow it with getSendStatus. */
	/** `audience`: the request ids the agent reviewed as recipients. A request that joined since makes the server refuse. */
	sendUpdate(pileId: string, n: number, bodies: Partial<Record<Lang, string>>, audience?: string[]): Promise<Outcome<{ sendId: string }>>;
	getSendStatus(sendId: string): Promise<SendStatus>;
	markVerified(pileId: string, requestId: string, verified: boolean): Promise<Outcome>;
	/** Close a verifying incident once every request in it is verified. The refusal says why not. */
	clearPile(pileId: string): Promise<Outcome>;
	/** One request in full (the queue view cuts long descriptions). */
	getRequest(requestId: string): Promise<Outcome<{ request: RequestDetailView }>>;
	/** The request panel: the pile of one request, or the request as a one-off. */
	getRequestPile(issueKey: string): Promise<Outcome<{ pile: PileView | null; oneOff: OneOffView | null }>>;
	listProposals(): Promise<PendingProposalView[]>;
	acceptProposal(id: string): Promise<Outcome<{ status: string }>>;
	declineProposal(id: string): Promise<Outcome>;
}

export type PortalAnswer = 'moving' | 'blocked';
/** The customer portal action: its own resolver function, which sees only these two calls. */
export interface PortalSource {
	status(): Promise<RequestStatus>;
	/** `submissionId` is one per answer, reused when the same answer is retried, so a retry is never posted twice. */
	answer(answer: PortalAnswer, comment: string | undefined, submissionId: string): Promise<Outcome<{ recorded: boolean; posted: boolean }>>;
}

import type { SendStatus } from './send';
export type { SendStatus };

export const FIXTURE = fixture as QueueView;
const PROPOSALS = fixtureProposals as PendingProposalView[];

const DENIED = 'Only agents of SUP can use Pileup here.';

/**
 * The local preview: the fixture, with actions that succeed and change only the page.
 * `denied` makes every agent read refuse the way the backend refuses a non-agent.
 */
/**
 * Preview switches that reproduce what a live backend can do, so each behaviour can be seen and tested offline.
 * - lostSend: the first sendUpdate response is lost (the send was still planned); asking again returns the same send.
 * - audienceChanged: a new requester joins the selected pile during the undo window.
 * - refuseUndo: undo is refused.
 * - slowRefuseVerify: marking T-058 is refused after a delay (to test concurrent ticks).
 * - inFlight: a pull-out reports an update already being posted to that request.
 * - proposals: 'new' adds a proposal for a new pile from one-offs; 'fail' makes listProposals fail.
 */
export interface FixtureOptions {
	denied?: boolean;
	refuseClear?: boolean;
	lostSend?: boolean;
	audienceChanged?: boolean;
	refuseUndo?: boolean;
	slowRefuseVerify?: boolean;
	inFlight?: boolean;
	proposals?: 'new' | 'fail' | null;
	/** The backend refuses the send: a request joined since the agent opened the update. */
	audienceJoined?: boolean;
	/** Right after install: storage is still being set up. */
	setup?: boolean;
}

export const SETUP_NOTE = 'Pileup is setting up its storage. Requests appear here a few minutes after they arrive.';
const SETUP_ERROR = 'Pileup is still setting up its storage (2 steps left). Try again in a minute.';

const NEW_PILE_PROPOSAL: PendingProposalView = {
	id: 'demo-p2',
	pass: 3,
	source: 'reconcile',
	op: 'new_cluster',
	reason: 'Both name the same warehouse handover step.',
	ticketIds: ['T-091', 'T-082'],
	clusterIds: [],
	toCluster: null,
	warnings: ['the clients differ (Loom Vetchlet vs Fenoufle)'],
	createdAt: '2026-12-06T13:44:00.000Z',
};

export function fixtureSource(opts: FixtureOptions = {}): QueueSource {
	const { denied = false, refuseClear = false } = opts;
	let n = 0;
	let pending = opts.proposals === 'new' ? [...PROPOSALS, NEW_PILE_PROPOSAL] : [...PROPOSALS];
	let loads = 0;
	let lost = !!opts.lostSend;
	const sends = new Map<string, { started: number; total: number }>();
	const decision = async () => ({ ok: true as const, decisionId: `local-${++n}` });
	const findMember = (id: string) => {
		for (const p of FIXTURE.piles) {
			const m = p.members.find((x) => x.id === id);
			if (m) return { m, p };
		}
		return null;
	};
	return {
		kind: 'fixture',
		now: () => Date.parse(FIXTURE.now),
		load: async () => {
			if (denied) throw new DeniedError(DENIED);
			if (opts.setup)
				return { source: { kind: 'core', note: SETUP_NOTE }, now: FIXTURE.now, timeZone: FIXTURE.timeZone, readSince: FIXTURE.now, readCount: 0, arrivals: [], piles: [], oneOffs: [], selectedPileId: null, unreadDemo: [] };
			loads += 1;
			// From the second read on, one more Spanish requester has joined the selected pile.
			if (opts.audienceChanged && loads > 1) {
				return {
					...FIXTURE,
					piles: FIXTURE.piles.map((p) => (p.id === FIXTURE.selectedPileId ? { ...p, untold: { ...p.untold, ES: (p.untold.ES ?? 0) + 1 } } : p)),
				};
			}
			return FIXTURE;
		},
		fold: decision,
		unfold: async () => ({ ok: true }),
		pullOut: async () => ({ ok: true, decisionId: `local-${++n}`, ...(opts.inFlight ? { updateInFlight: true } : {}) }),
		undo: async () => (opts.refuseUndo ? { ok: false, error: 'An update already went to this request, so it cannot go back.' } : { ok: true }),
		// A send that posts one requester every 600 ms, so the preview shows real progress.
		// Idempotent per (pile, n), like the backend: asking again returns the same send.
		sendUpdate: async (pileId, num, _bodies, audience) => {
			if (opts.audienceJoined && audience) return { ok: false, error: '1 more request joined since you opened this update. Review it again before sending.' };
			const id = `local-send-${pileId}#${num}`;
			if (!sends.has(id)) sends.set(id, { started: Date.now(), total: FIXTURE.piles.find((p) => p.id === pileId)?.blast.requests ?? 1 });
			if (lost) {
				lost = false;
				return { ok: false, error: 'The response from Jira was lost.', unknown: true };
			}
			return { ok: true, sendId: id };
		},
		getSendStatus: async (sendId) => {
			const run = sends.get(sendId);
			if (!run) return { state: 'failed', total: 0, posted: 0, failed: 0, cancelled: 0, error: 'Unknown send.' };
			const posted = Math.min(run.total, Math.floor((Date.now() - run.started) / 600));
			return { state: posted >= run.total ? 'done' : posted === 0 ? 'queued' : 'sending', total: run.total, posted, failed: 0, cancelled: 0 };
		},
		markVerified: async (_pile, requestId) =>
			opts.slowRefuseVerify && requestId === 'T-058'
				? new Promise((ok) => setTimeout(() => ok({ ok: false, error: 'T-058 changed while you ticked it.' }), 600))
				: { ok: true },
		// ?clear=refuse shows how a refusal reads (the server also refuses while an update is still sending).
		clearPile: async () => (refuseClear ? { ok: false, error: 'Update 2 is still being sent.' } : { ok: true }),
		getRequest: async (requestId) => {
			const f = findMember(requestId);
			const o = FIXTURE.oneOffs.find((x) => x.id === requestId);
			if (f)
				return {
					ok: true,
					request: { id: f.m.id, at: f.m.at, summary: f.m.summary, description: f.m.description, requester: f.m.requester, site: f.m.site, pileId: f.p.id },
				};
			if (o) return { ok: true, request: { id: o.id, at: o.at, summary: o.summary, description: '', requester: { name: '', org: o.org }, site: '', pileId: null } };
			return { ok: false, error: `${requestId} is not a request Pileup has read here.` };
		},
		getRequestPile: async (issueKey) => {
			if (denied) return { ok: false, error: DENIED };
			if (opts.setup) return { ok: false, error: SETUP_ERROR };
			const f = findMember(issueKey);
			if (f) return { ok: true, pile: f.p, oneOff: null };
			return { ok: true, pile: null, oneOff: FIXTURE.oneOffs.find((o) => o.id === issueKey) ?? null };
		},
		listProposals: async () => {
			if (opts.proposals === 'fail') throw new Error('Jira did not answer.');
			return denied ? [] : pending;
		},
		acceptProposal: async (id) => {
			pending = pending.filter((p) => p.id !== id);
			return { ok: true, status: 'accepted' };
		},
		declineProposal: async (id) => {
			pending = pending.filter((p) => p.id !== id);
			return { ok: true };
		},
	};
}

/** The portal in the preview: status from the fixture, answers "recorded" after a short wait (or fail). */
export function fixturePortalSource(
	requestKey: string,
	{
		fail = false,
		denied = false,
		unposted = false,
		lost = false,
		setup = false,
	}: { fail?: boolean; denied?: boolean; unposted?: boolean; lost?: boolean; setup?: boolean } = {},
): PortalSource {
	return {
		status: async () => {
			if (denied) throw new DeniedError('This status is only for the person who raised the request.');
			return fixtureRequestStatus(requestKey);
		},
		answer: (_answer, _comment, submissionId) =>
			new Promise((ok) => {
				// Preview only: remember each submission id so the drive checks can see retries reuse it.
				const w = window as unknown as { __pileupSubmissions?: string[] };
				(w.__pileupSubmissions ??= []).push(submissionId);
				setTimeout(
					() =>
						ok(
							setup
								? { ok: false, error: SETUP_ERROR }
								: lost
								? { ok: false, error: 'No response.', unknown: true }
								: fail
									? { ok: false, error: 'Jira did not accept the answer.' }
									: { ok: true, recorded: true, posted: !unposted },
						),
					400,
				);
			}),
	};
}

export function fixtureRequestStatus(key: string): RequestStatus {
	const pile = FIXTURE.piles.find((p) => p.members.some((m) => m.id === key));
	const member = pile?.members.find((m) => m.id === key);
	if (!pile || !member || pile.state === 'forming') return { grouped: false, updates: 0, lastUpdateAt: null };
	// Updates the requester received: those sent after their request arrived, or all of them if they were told.
	const got = pile.updates.filter((u) => Date.parse(u.sentAt) >= Date.parse(member.at));
	const updates = got.length || (member.told ? pile.updates.length : 0);
	return { grouped: true, updates, lastUpdateAt: updates ? (pile.updates.at(-1)?.sentAt ?? null) : null };
}
