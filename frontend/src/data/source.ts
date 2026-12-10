import type { ActionResult, PendingProposalView, PortalDefs, RequestDetailView } from '../../../src/forge/contract';
import { DeniedError } from './denied';
import fixture from './fixture.json';
import fixtureProposals from './fixture-proposals.json';
import type { Lang, OneOffView, PileView, QueueView } from './types';

export type { ActionResult, PendingProposalView, RequestDetailView };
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
	fold(pileId: string): Promise<ActionResult<{ decisionId: string }>>;
	/** Undo the pile's current fold, whoever folded it and whenever. */
	unfold(pileId: string): Promise<ActionResult>;
	pullOut(pileId: string, requestId: string): Promise<ActionResult<{ decisionId: string }>>;
	undo(decisionId: string): Promise<ActionResult>;
	/** Starts a send. Posting runs in the background; follow it with getSendStatus. */
	sendUpdate(pileId: string, n: number, bodies: Partial<Record<Lang, string>>): Promise<ActionResult<{ sendId: string }>>;
	getSendStatus(sendId: string): Promise<SendStatus>;
	markVerified(pileId: string, requestId: string, verified: boolean): Promise<ActionResult>;
	/** Close a verifying incident once every request in it is verified. The refusal says why not. */
	clearPile(pileId: string): Promise<ActionResult>;
	/** One request in full (the queue view cuts long descriptions). */
	getRequest(requestId: string): Promise<ActionResult<{ request: RequestDetailView }>>;
	/** The request panel: the pile of one request, or the request as a one-off. */
	getRequestPile(issueKey: string): Promise<ActionResult<{ pile: PileView | null; oneOff: OneOffView | null }>>;
	listProposals(): Promise<PendingProposalView[]>;
	acceptProposal(id: string): Promise<ActionResult<{ status: string }>>;
	declineProposal(id: string): Promise<ActionResult>;
}

export type PortalAnswer = 'moving' | 'blocked';
/** The customer portal action: its own resolver function, which sees only these two calls. */
export interface PortalSource {
	status(): Promise<RequestStatus>;
	answer(answer: PortalAnswer, comment?: string): Promise<ActionResult<{ recorded: boolean; posted: boolean }>>;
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
export function fixtureSource({ denied = false, refuseClear = false }: { denied?: boolean; refuseClear?: boolean } = {}): QueueSource {
	let n = 0;
	let pending = [...PROPOSALS];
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
			return FIXTURE;
		},
		fold: decision,
		unfold: async () => ({ ok: true }),
		pullOut: decision,
		undo: async () => ({ ok: true }),
		// A send that posts one requester every 600 ms, so the preview shows real progress.
		sendUpdate: async (pileId) => {
			const id = `local-send-${++n}`;
			sends.set(id, { started: Date.now(), total: FIXTURE.piles.find((p) => p.id === pileId)?.blast.requesters ?? 1 });
			return { ok: true, sendId: id };
		},
		getSendStatus: async (sendId) => {
			const run = sends.get(sendId);
			if (!run) return { state: 'failed', total: 0, posted: 0, failed: 0, cancelled: 0, error: 'Unknown send.' };
			const posted = Math.min(run.total, Math.floor((Date.now() - run.started) / 600));
			return { state: posted >= run.total ? 'done' : posted === 0 ? 'queued' : 'sending', total: run.total, posted, failed: 0, cancelled: 0 };
		},
		markVerified: async () => ({ ok: true }),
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
			const f = findMember(issueKey);
			if (f) return { ok: true, pile: f.p, oneOff: null };
			return { ok: true, pile: null, oneOff: FIXTURE.oneOffs.find((o) => o.id === issueKey) ?? null };
		},
		listProposals: async () => (denied ? [] : pending),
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
export function fixturePortalSource(requestKey: string, { fail = false, denied = false } = {}): PortalSource {
	return {
		status: async () => {
			if (denied) throw new DeniedError('This status is only for the person who raised the request.');
			return fixtureRequestStatus(requestKey);
		},
		answer: () =>
			new Promise((ok) =>
				setTimeout(() => ok(fail ? { ok: false, error: 'Jira did not accept the answer.' } : { ok: true, recorded: true, posted: true }), 400),
			),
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
