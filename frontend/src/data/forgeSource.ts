/**
 * Every resolver name and payload the frontend uses, in one place, so a backend change lands here only.
 * Names, payloads and results follow src/forge/contract.ts (PileupDefs for agents, PortalDefs for the portal).
 */
import type { PileupDefs, PortalDefs, SendStatusView } from '../../../src/forge/contract';
import { DeniedError, isDenied } from './denied';
import type { SendStatus } from './send';
import type { PortalSource, QueueSource } from './source';

export const RESOLVERS = {
	getQueueView: 'getQueueView',
	fold: 'fold',
	unfold: 'unfold',
	pullOut: 'pullOut',
	undo: 'undo',
	sendUpdate: 'sendUpdate',
	getSendStatus: 'getSendStatus',
	markVerified: 'markVerified',
	clearPile: 'clearPile',
	getRequest: 'getRequest',
	getRequestPile: 'getRequestPile',
	listProposals: 'listProposals',
	acceptProposal: 'acceptProposal',
	declineProposal: 'declineProposal',
	getDemoStatus: 'getDemoStatus',
	loadDemoBatch: 'loadDemoBatch',
	// portal-resolver function
	getRequestStatus: 'getRequestStatus',
	answerRequestStatus: 'answerRequestStatus',
} as const;

const message = (e: unknown) => (e as Error)?.message || String(e ?? '') || 'Pileup could not reach Jira.';

/**
 * A failed call never throws into the page. A thrown call (network, timeout, lost response) comes back as
 * `unknown: true`: the server may have done it, so the page must not say it did not.
 */
async function safe<R extends { ok: boolean }>(f: () => Promise<R>): Promise<R | { ok: false; error: string; unknown: true }> {
	try {
		return await f();
	} catch (e) {
		return { ok: false, error: message(e), unknown: true };
	}
}

/** A read that may be refused because the caller is not an agent: the refusal becomes a DeniedError. */
async function read<T>(f: () => Promise<T>): Promise<T> {
	try {
		return await f();
	} catch (e) {
		const m = message(e);
		throw isDenied(m) ? new DeniedError(m) : new Error(m);
	}
}

/** The only place that reads getSendStatus fields. */
export function toSendStatus(r: SendStatusView | { ok: false; error: string }): SendStatus {
	if (!r.ok) return { state: 'failed', total: 0, posted: 0, failed: 0, cancelled: 0, error: r.error };
	// cancelled is per request; delivery counts are of requests, not requesters.
	return { state: r.state, total: r.total, posted: r.posted, failed: r.failed, cancelled: r.cancelled, ...(r.error ? { error: r.error } : {}) };
}

/** The Forge resolvers. @forge/bridge is imported lazily: it throws when loaded outside Jira. */
export async function forgeSource(): Promise<QueueSource> {
	const { makeInvoke } = await import('@forge/bridge');
	const call = makeInvoke<PileupDefs>();
	return {
		kind: 'forge',
		now: () => Date.now(),
		load: (timeZone) => read(() => call(RESOLVERS.getQueueView, { timeZone })),
		fold: (pileId) => safe(() => call(RESOLVERS.fold, { pileId })),
		unfold: (pileId) => safe(() => call(RESOLVERS.unfold, { pileId })),
		pullOut: (pileId, requestId) => safe(() => call(RESOLVERS.pullOut, { pileId, requestId })),
		undo: (decisionId) => safe(() => call(RESOLVERS.undo, { decisionId })),
		sendUpdate: (pileId, n, bodies, audience) => safe(() => call(RESOLVERS.sendUpdate, { pileId, n, bodies, ...(audience ? { audience } : {}) })),
		getSendStatus: async (sendId) => {
			try {
				return toSendStatus(await call(RESOLVERS.getSendStatus, { sendId }));
			} catch (e) {
				// A lost read says nothing about the send: keep it, read again later.
				return { state: 'queued', total: 0, posted: 0, failed: 0, cancelled: 0, error: message(e), unreadable: true };
			}
		},
		markVerified: (pileId, requestId, verified) => safe(() => call(RESOLVERS.markVerified, { pileId, requestId, verified })),
		clearPile: (pileId) => safe(() => call(RESOLVERS.clearPile, { pileId })),
		getRequest: (requestId) => safe(() => call(RESOLVERS.getRequest, { requestId })),
		getRequestPile: (issueKey) => safe(() => call(RESOLVERS.getRequestPile, { issueKey })),
		listProposals: () => read(() => call(RESOLVERS.listProposals, {})),
		acceptProposal: (proposalId) => safe(() => call(RESOLVERS.acceptProposal, { proposalId })),
		declineProposal: (proposalId) => safe(() => call(RESOLVERS.declineProposal, { proposalId })),
		getDemoStatus: () => safe(() => call(RESOLVERS.getDemoStatus, {})),
		loadDemoBatch: () => safe(() => call(RESOLVERS.loadDemoBatch, {})),
		// The contract asks for about 20 s between batches; the next call starts only after the last one settled.
		demoBatchMs: 20_000,
	};
}

/** The customer portal action: the portal-resolver function, which exposes only these two calls. */
export async function forgePortalSource(): Promise<PortalSource> {
	const { makeInvoke } = await import('@forge/bridge');
	const call = makeInvoke<PortalDefs>();
	return {
		status: () => read(() => call(RESOLVERS.getRequestStatus, {})),
		answer: (answer, comment, submissionId) =>
			safe(() => call(RESOLVERS.answerRequestStatus, { answer, submissionId, ...(comment?.trim() ? { comment: comment.trim() } : {}) })),
	};
}
