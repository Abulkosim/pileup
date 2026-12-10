import { HEADLINE_MAX, type QueueView } from './types';

/**
 * Preview-only variants of the queue, one per state the page must survive.
 * None of these ship as data; they reshape the fixture so each state renders on its own.
 */

/** No piles: every request read is a one-off. */
export function emptyQueue(q: QueueView): QueueView {
	return {
		...q,
		piles: [],
		selectedPileId: null,
		readCount: q.oneOffs.length,
		arrivals: q.arrivals.filter((a) => a.pileId === null),
	};
}

/** The reader failed on some requests: they leave the one-offs and get listed in the banner. */
export function errorQueue(q: QueueView): QueueView {
	const unread = new Set(q.unreadDemo.map((u) => u.id));
	return {
		...q,
		readCount: q.readCount - unread.size,
		oneOffs: q.oneOffs.filter((o) => !unread.has(o.id)),
		arrivals: q.arrivals.filter((a) => !unread.has(a.requestId)),
	};
}

/**
 * Stress test for long copy: every headline at the longest length the contract allows
 * (HEADLINE_MAX), and every client name with a long legal suffix. Test strings, not data.
 */
// Wide, realistic headlines at the contract's limit, so the lanes are tested at their worst.
const LONGEST = [
	'Mondial Relay labels missing',
	'Colis Privé returns rejected',
	'Correos Express API timeouts',
	'Chronopost Relais pickups lost',
	'DHL Express customs on hold',
].map((h) => (h.length > HEADLINE_MAX ? h.slice(0, h.lastIndexOf(' ', HEADLINE_MAX)) : h));

export function longQueue(q: QueueView): QueueView {
	const longOrg = (o: string) => `${o} Logistique Europe SAS`;
	return {
		...q,
		piles: q.piles.map((p, i) => ({
			...p,
			headline: LONGEST[i % LONGEST.length],
			members: p.members.map((m) => ({ ...m, requester: { ...m.requester, org: longOrg(m.requester.org) } })),
			blast: { ...p.blast, clients: p.blast.clients.map(longOrg) },
		})),
		oneOffs: q.oneOffs.map((o) => ({ ...o, org: longOrg(o.org) })),
	};
}
