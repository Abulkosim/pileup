import type { ActionResult, PendingProposalView, PortalDefs } from '../../../src/forge/contract';
import fixture from './fixture.json';
import fixtureProposals from './fixture-proposals.json';
import type { Lang, QueueView } from './types';

export type { ActionResult, PendingProposalView };
export type RequestStatus = ReturnType<PortalDefs['getRequestStatus']>;

/**
 * Where the page gets its data and sends its actions.
 * - forge: the resolvers in src/forge/resolvers.ts, typed by PileupDefs (src/forge/contract.ts).
 * - fixture: the local preview. Built from the dev set's labels, not from the core; actions change only the page.
 */
export interface QueueSource {
	kind: 'forge' | 'fixture';
	load(timeZone?: string): Promise<QueueView>;
	fold(pileId: string): Promise<ActionResult<{ decisionId: string }>>;
	pullOut(pileId: string, requestId: string): Promise<ActionResult<{ decisionId: string }>>;
	undo(decisionId: string): Promise<ActionResult>;
	/** Starts a send. Posting runs in the background; follow it with getSendStatus. */
	sendUpdate(pileId: string, n: number, bodies: Partial<Record<Lang, string>>): Promise<ActionResult<{ sendId: string }>>;
	getSendStatus(sendId: string): Promise<SendStatus>;
	markVerified(pileId: string, requestId: string, verified: boolean): Promise<ActionResult>;
	listProposals(): Promise<PendingProposalView[]>;
	acceptProposal(id: string): Promise<ActionResult<{ status: string }>>;
	declineProposal(id: string): Promise<ActionResult>;
	/** The backend has no "clear" resolver yet: clearing a verified pile is local to the preview. */
	canClear: boolean;
}

import type { SendStatus } from './send';
export type { SendStatus };

export const FIXTURE = fixture as QueueView;
const PROPOSALS = fixtureProposals as PendingProposalView[];

/** The local preview: the fixture, with actions that always succeed and change only the page. */
export function fixtureSource(): QueueSource {
	let n = 0;
	let pending = [...PROPOSALS];
	const sends = new Map<string, { started: number; total: number }>();
	const decision = async () => ({ ok: true as const, decisionId: `local-${++n}` });
	return {
		kind: 'fixture',
		canClear: true,
		load: async () => FIXTURE,
		fold: decision,
		pullOut: decision,
		undo: async () => ({ ok: true }),
		// A send that posts one requester every 600 ms, so the preview shows real progress.
		sendUpdate: async (pileId) => {
			const id = `local-send-${++n}`;
			sends.set(id, { started: Date.now(), total: FIXTURE.piles.find((p) => p.id === pileId)?.blast.requesters ?? 1 });
			return { ok: true, sendId: id };
		},
		getSendStatus: async (sendId) => {
			const sendRun = sends.get(sendId);
			if (!sendRun) return { state: 'failed', total: 0, posted: 0, failed: 0, error: 'Unknown send.' };
			const posted = Math.min(sendRun.total, Math.floor((Date.now() - sendRun.started) / 600));
			return { state: posted >= sendRun.total ? 'done' : posted === 0 ? 'queued' : 'sending', total: sendRun.total, posted, failed: 0 };
		},
		markVerified: async () => ({ ok: true }),
		listProposals: async () => pending,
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

export function fixtureRequestStatus(key: string): RequestStatus {
	const pile = FIXTURE.piles.find((p) => p.members.some((m) => m.id === key));
	const member = pile?.members.find((m) => m.id === key);
	if (!pile || !member || pile.state === 'forming') return { grouped: false, updates: 0, lastUpdateAt: null };
	// Updates the requester received: those sent after their request arrived, or all of them if they were told.
	const got = pile.updates.filter((u) => Date.parse(u.sentAt) >= Date.parse(member.at));
	const updates = got.length || (member.told ? pile.updates.length : 0);
	return { grouped: true, updates, lastUpdateAt: updates ? (pile.updates.at(-1)?.sentAt ?? null) : null };
}
