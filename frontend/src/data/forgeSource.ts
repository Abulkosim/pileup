/**
 * Every resolver name and payload the frontend uses, in one place, so a backend change lands here only.
 * Names and payloads follow src/forge/contract.ts (PileupDefs, PortalDefs).
 *
 * sendUpdate is moving to a durable background send: it returns { ok, sendId }, and getSendStatus({ sendId })
 * reports queued / sending / done / failed with per-request counts. Both the current shape ({ posted, ... })
 * and the new one are accepted; normalizeSendStatus is the only place that reads the status fields.
 */
import type { ActionResult, PileupDefs, PortalDefs } from '../../../src/forge/contract';
import type { QueueSource, RequestStatus, SendStatus } from './source';

export const RESOLVERS = {
	getQueueView: 'getQueueView',
	fold: 'fold',
	pullOut: 'pullOut',
	undo: 'undo',
	sendUpdate: 'sendUpdate',
	getSendStatus: 'getSendStatus',
	markVerified: 'markVerified',
	listProposals: 'listProposals',
	acceptProposal: 'acceptProposal',
	declineProposal: 'declineProposal',
	// portal-resolver function
	getRequestStatus: 'getRequestStatus',
} as const;

/** A failed call never throws into the page: it comes back as { ok: false } with words a person can act on. */
async function safe<T extends object>(f: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
	try {
		return await f();
	} catch (e) {
		return { ok: false, error: (e as Error)?.message || 'Pileup could not reach Jira.' };
	}
}

/** Read whatever getSendStatus returns into the page's shape. Unknown fields fall back to safe values. */
export function normalizeSendStatus(raw: unknown): SendStatus {
	const r = (raw ?? {}) as Record<string, unknown>;
	if (r.ok === false) return { state: 'failed', total: 0, posted: 0, failed: 0, error: String(r.error ?? 'The send failed.') };
	const num = (...keys: string[]) => {
		for (const k of keys) if (typeof r[k] === 'number') return r[k] as number;
		return 0;
	};
	const raw_state = String(r.state ?? r.status ?? 'queued');
	const state: SendStatus['state'] = raw_state === 'done' || raw_state === 'failed' || raw_state === 'sending' ? raw_state : 'queued';
	return { state, total: num('total', 'requests'), posted: num('posted', 'done'), failed: num('failed', 'errors'), ...(r.error ? { error: String(r.error) } : {}) };
}

/** The Forge resolvers. @forge/bridge is imported lazily: it throws when loaded outside Jira. */
export async function forgeSource(): Promise<QueueSource> {
	const { invoke, makeInvoke } = await import('@forge/bridge');
	const call = makeInvoke<PileupDefs>();
	return {
		kind: 'forge',
		canClear: false,
		load: (timeZone) => call(RESOLVERS.getQueueView, { timeZone }),
		fold: (pileId) => safe(() => call(RESOLVERS.fold, { pileId })),
		pullOut: (pileId, requestId) => safe(() => call(RESOLVERS.pullOut, { pileId, requestId })),
		undo: (decisionId) => safe(() => call(RESOLVERS.undo, { decisionId })),
		sendUpdate: (pileId, n, bodies) =>
			safe<{ sendId: string }>(async (): Promise<ActionResult<{ sendId: string }>> => {
				const r = (await invoke(RESOLVERS.sendUpdate, { pileId, n, bodies })) as Record<string, unknown>;
				if (r?.ok === false) return { ok: false, error: String(r.error ?? 'The send was refused.') };
				// New backend: a durable send id. Current backend: the send already ran, so wrap its counts.
				if (typeof r?.sendId === 'string') return { ok: true, sendId: r.sendId };
				return { ok: true, sendId: `done:${JSON.stringify({ state: 'done', total: Number(r.posted ?? 0) + Number(r.skipped ?? 0), posted: Number(r.posted ?? 0), failed: 0 })}` };
			}),
		getSendStatus: async (sendId) => {
			if (sendId.startsWith('done:')) return normalizeSendStatus(JSON.parse(sendId.slice(5)));
			try {
				return normalizeSendStatus(await invoke(RESOLVERS.getSendStatus, { sendId }));
			} catch (e) {
				return { state: 'failed', total: 0, posted: 0, failed: 0, error: (e as Error)?.message || 'Pileup could not read the send.' };
			}
		},
		markVerified: (pileId, requestId, verified) => safe(() => call(RESOLVERS.markVerified, { pileId, requestId, verified })),
		listProposals: () => call(RESOLVERS.listProposals, {}),
		acceptProposal: (proposalId) => safe(() => call(RESOLVERS.acceptProposal, { proposalId })),
		declineProposal: (proposalId) => safe(() => call(RESOLVERS.declineProposal, { proposalId })),
	};
}

/** Customer portal status through the portal-resolver function (customers can call only this). */
export async function forgeRequestStatus(): Promise<RequestStatus> {
	const { makeInvoke } = await import('@forge/bridge');
	return makeInvoke<PortalDefs>()(RESOLVERS.getRequestStatus, {});
}

/**
 * The customer's answer ("my orders are moving" / "still blocked"), posted as their own public comment
 * through the JSM REST API, as them. UNVERIFIED: no portal resolver for this exists yet, and posting from a
 * portal Custom UI with requestJira is untested on a real site.
 */
export async function forgePostCustomerAnswer(requestKey: string, body: string): Promise<boolean> {
	const { requestJira } = await import('@forge/bridge');
	const res = await requestJira(`/rest/servicedeskapi/request/${encodeURIComponent(requestKey)}/comment`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: JSON.stringify({ body, public: true }),
	});
	return res.ok;
}
