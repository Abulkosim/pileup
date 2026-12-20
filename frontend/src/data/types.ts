/**
 * View contract for the Pileup queue page.
 *
 * The page renders only this shape. Today it is filled by
 * scripts/make-fixture.mjs from the dev set's ground-truth labels
 * ("from labels, not from the core"). Later the core's real output
 * fills the same shape and the page does not change.
 *
 * Every number in here is computed, never typed by hand.
 */

/** Lifecycle of a pile: proposed, folded, told, checking orders, done. */
export type PileState = 'forming' | 'incident' | 'update_sent' | 'verifying' | 'cleared';

export type Lang = 'FR' | 'EN' | 'ES';

/** One request landing on the timeline. pileId is null for a one-off. */
export interface ArrivalView {
	requestId: string;
	at: string; // ISO 8601 with offset
	pileId: string | null;
}

/**
 * A request inside a pile.
 * - proposed: the pile is still forming; nobody folded it yet.
 * - waiting: in an incident, its order is not confirmed moving.
 * - verified: its order is confirmed moving; the request may be cleared.
 */
export type MemberState = 'proposed' | 'waiting' | 'verified';

export interface MemberView {
	id: string;
	at: string;
	summary: string;
	description: string;
	requester: { name: string; org: string };
	site: string;
	channel: 'email' | 'portal';
	lang: Lang;
	orders: string[];
	state: MemberState;
	/** The requester has received at least one update about this pile. */
	told: boolean;
}

/**
 * One reason the requests belong together, in logistics words.
 * Rendered as "<title> <label> in <matches still in the pile> of <pile size>",
 * so the counts stay true when a request is pulled out.
 * A quote cites one request verbatim instead.
 */
export interface WhyFact {
	kind: 'carrier' | 'country' | 'error' | 'symptom' | 'quote';
	/** Short heading, e.g. "Carrier", "Destination", "Quoted". */
	title: string;
	/** Short value, e.g. "Colissimo". For a quote, the quoted text. */
	label: string;
	/** Ids of the requests whose own text supports this fact. */
	matches: string[];
	quote?: { requestId: string; text: string };
}

export interface BlastRadius {
	requests: number;
	requesters: number;
	clients: string[];
	sites: string[];
	/** Order references named in the requests' own text. */
	orders: string[];
}

export interface UpdateDraft {
	lang: Lang;
	/** Requesters who would receive this language version. */
	requesters: number;
	body: string;
	words: number;
}

export interface SentUpdate {
	n: number;
	sentAt: string;
	requesters: number;
	byLang: Partial<Record<Lang, number>>;
}

/** Longest headline a lane shows whole at 1024 px. The core must respect it. */
export const HEADLINE_MAX = 28;

export interface PileView {
	id: string;
	/** Plain words, at most HEADLINE_MAX (28) characters so a lane shows it whole at 1024 px. */
	headline: string;
	state: PileState;
	first: string;
	last: string;
	members: MemberView[]; // newest first
	why: WhyFact[];
	blast: BlastRadius;
	verified: number;
	waiting: number;
	foldedAt: string | null;
	updates: SentUpdate[];
	/** Requesters not told yet, per language. */
	untold: Partial<Record<Lang, number>>;
	/** Drafts for the next update, one per language. Null when no draft exists. */
	drafts: UpdateDraft[] | null;
}

export interface OneOffView {
	id: string;
	at: string;
	summary: string;
	org: string;
	lang: Lang;
}

export interface QueueView {
	/** Where the grouping came from. */
	source: { kind: 'labels' | 'core'; note: string };
	now: string;
	timeZone: string;
	/** First request Pileup read. Nothing exists before it. */
	readSince: string;
	readCount: number;
	arrivals: ArrivalView[];
	piles: PileView[];
	oneOffs: OneOffView[]; // newest first
	selectedPileId: string | null;
	/**
	 * Requests the reader failed on. In the error demo they are listed,
	 * not grouped. Empty in a normal read.
	 */
	unreadDemo: OneOffView[];
	/**
	 * Optional (Dec 20): the site's daily AI budget is used up. New requests wait, unread, until the next day
	 * (UTC). Absent or false in a normal read.
	 */
	budgetReached?: boolean;
}

/**
 * Optional demo load (Dec 20): replays Pileup's invented logistics requests into this service project as real
 * requests raised by the calling agent, so a judge on an empty site sees piles form. `none`: never started;
 * `loading`: some created, more to come; `done`: every request created.
 */
export interface DemoStatusView {
	state: 'none' | 'loading' | 'done';
	/** Requests created so far. */
	loaded: number;
	/** Requests in the demo set. */
	total: number;
	/** The project already holds requests that are not demo requests: the demo is not offered. */
	blocked: boolean;
}
