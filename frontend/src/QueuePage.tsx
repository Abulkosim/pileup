import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Button from '@atlaskit/button/new';
import ButtonGroup from '@atlaskit/button/button-group';
import Flag, { AutoDismissFlag, FlagGroup } from '@atlaskit/flag';
import Heading from '@atlaskit/heading';
import ClockIcon from '@atlaskit/icon/core/clock';
import ErrorIcon from '@atlaskit/icon/core/status-error';
import StatusSuccessIcon from '@atlaskit/icon/core/status-success';
import WarningIcon from '@atlaskit/icon/core/status-warning';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Pressable, Stack, Text, media, xcss } from '@atlaskit/primitives';
import { token } from '@atlaskit/tokens';
import Tooltip from '@atlaskit/tooltip';
import VisuallyHidden from '@atlaskit/visually-hidden';

import { ArrivalsStrip, windowBounds, type WindowId } from './components/ArrivalsStrip';
import { DemoError, DemoProgress } from './components/DemoProgress';
import { EmptyPiles } from './components/EmptyPiles';
import { Kbd } from './components/Kbd';
import { PileDetail } from './components/PileDetail';
import { ProposalNote } from './components/ProposalNote';
import { UnreadBanner } from './components/UnreadBanner';
import { draftKey } from './components/UpdatePanel';
import { openRequest } from './lib/openRequest';
import { CORE_NOTE, isUnknown, type DemoStatusView, type PendingProposalView, type QueueSource } from './data/source';
import { sendActive, type SendStatus } from './data/send';
import type { Lang, PileView, QueueView } from './data/types';
import { duration, langCounts, makeFormat, plural, sumCounts, untoldPeople } from './lib/format';
import { FORMING_FILL, INK } from './lib/tone';
import { useDemoLoad } from './lib/useDemoLoad';
import { useWide } from './lib/useWide';

const pageStyles = xcss({
	paddingInline: 'space.300',
	paddingBlockStart: 'space.200',
	paddingBlockEnd: 'space.300',
	minWidth: '0',
	maxWidth: '1600px',
});
const titleRow = xcss({ display: 'flex', alignItems: 'center', gap: 'space.200', minHeight: '32px' });
const peopleRow = xcss({ marginBlockStart: 'space.050' });
const metaRow = xcss({ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 'space.200', rowGap: 'space.050', marginBlockStart: 'space.050' });
const reviewLink = xcss({
	font: 'font.body',
	fontWeight: 'font.weight.medium',
	color: 'color.link',
	backgroundColor: 'color.background.neutral.subtle',
	padding: 'space.0',
	whiteSpace: 'nowrap',
	':hover': { textDecoration: 'underline', color: 'color.link.pressed' },
});
const nowrap = xcss({ whiteSpace: 'nowrap' });
const looseStyles = xcss({ paddingBlockStart: 'space.200', outline: 'none' });
const keysStyles = xcss({ marginInlineStart: 'auto', flexShrink: 0, alignSelf: 'center' });
const stripHead = xcss({ display: 'flex', alignItems: 'center', gap: 'space.150', minHeight: '32px', marginBlockEnd: 'space.050' });
const legendStyles = xcss({
	display: 'flex',
	flexWrap: 'wrap',
	alignItems: 'center',
	columnGap: 'space.150',
	rowGap: 'space.025',
	listStyle: 'none',
	margin: 'space.0',
	padding: 'space.0',
});
const legendItem = xcss({ display: 'inline-flex', alignItems: 'center', gap: 'space.050', whiteSpace: 'nowrap' });
const emptyTop = xcss({ paddingBlockStart: 'space.300' });
const divider = xcss({
	borderBlockStartWidth: 'border.width',
	borderBlockStartStyle: 'solid',
	borderBlockStartColor: 'color.border',
	marginBlockStart: 'space.150',
	paddingBlockStart: 'space.150',
	[media.above.lg]: { marginBlockStart: 'space.200', paddingBlockStart: 'space.200' },
});

type FlagItem = {
	id: number;
	title: string;
	description?: string;
	tone?: 'success' | 'warning' | 'error';
	undo?: () => void;
	/** Extra actions; a flag with actions of its own stays until acted on or dismissed. */
	actions?: { content: string; onClick: () => void }[];
};

/** Customer messages wait this long with an Undo before they go out. */
const SEND_DELAY_MS = 10_000;

export interface QueuePageProps {
	queue: QueueView;
	source: QueueSource;
	/** Fetch the queue again. Resolves true only when a newer view arrived (stale or failed reads resolve false). */
	reload?: () => Promise<boolean>;
	/** The last refresh failed: the page says so and offers Retry until a refresh succeeds. */
	refreshError?: string | null;
	/** Requests the reader failed on. Listed, not grouped. */
	unread?: QueueView['unreadDemo'];
}

/** A send the agent approved, waiting out its undo window. Its text and audience are frozen. */
interface PendingSend {
	pileId: string;
	n: number;
	bodies: Partial<Record<Lang, string>>;
	/** The audience the agent reviewed, per language. */
	by: Partial<Record<Lang, number>>;
	/** The request ids shown as recipients when the agent pressed Send; the server refuses if others joined since. */
	audience: string[];
	deadline: number;
	timer: number;
}

/** A send handed to the server, followed by getSendStatus. `lost` means Pileup could not confirm it was planned. */
interface ActiveSend {
	n: number;
	sendId: string | null;
	bodies: Partial<Record<Lang, string>>;
	audience?: string[];
	status: SendStatus;
	lost?: string;
}

const SENDS_KEY = 'pileup.activeSends';
function readStoredSends(): Record<string, { n: number; sendId: string }> {
	try {
		return JSON.parse(window.sessionStorage.getItem(SENDS_KEY) ?? '{}') as Record<string, { n: number; sendId: string }>;
	} catch {
		return {};
	}
}
function storeSends(s: Record<string, ActiveSend>) {
	try {
		const keep = Object.fromEntries(
			Object.entries(s)
				.filter(([, v]) => v.sendId && sendActive(v.status))
				.map(([k, v]) => [k, { n: v.n, sendId: v.sendId }]),
		);
		window.sessionStorage.setItem(SENDS_KEY, JSON.stringify(keep));
	} catch {
		// Storage can be blocked; polling still works for this page view.
	}
}

const sameCounts = (a: Partial<Record<Lang, number>>, b: Partial<Record<Lang, number>>) =>
	(['FR', 'EN', 'ES'] as Lang[]).every((l) => (a[l] ?? 0) === (b[l] ?? 0));

export function QueuePage({ queue, source, reload, refreshError, unread = [] }: QueuePageProps) {
	const fmt = useMemo(() => makeFormat(queue.timeZone), [queue.timeZone]);
	// In Jira the server is the truth: after every action the page reloads the view. In the preview the page's own
	// copy is the truth, so actions apply locally.
	const live = source.kind === 'forge';
	const [piles, setPiles] = useState<PileView[]>(queue.piles);
	const [oneOffAts, setOneOffAts] = useState<string[]>(() => queue.oneOffs.map((o) => o.at));
	const [selectedId, setSelectedId] = useState<string | null>(queue.selectedPileId ?? queue.piles[0]?.id ?? null);
	// Piles whose recipient counts changed locally and wait for the server's count before anything can be sent.
	const [recounting, setRecounting] = useState<Set<string>>(new Set());
	// A new view from the server replaces the page's copy; the selection stays if the pile still exists.
	useEffect(() => {
		setPiles(queue.piles);
		setOneOffAts(queue.oneOffs.map((o) => o.at));
		setRecounting(new Set());
		setSelectedId((id) => (id && queue.piles.some((p) => p.id === id) ? id : (queue.selectedPileId ?? queue.piles[0]?.id ?? null)));
	}, [queue]);
	const [win, setWin] = useState<WindowId>('7d');
	const [expanded, setExpanded] = useState(false);
	const [flags, setFlags] = useState<FlagItem[]>([]);
	const flagId = useRef(0);
	const [proposals, setProposals] = useState<PendingProposalView[]>([]);
	const [proposalsError, setProposalsError] = useState<string | null>(null);
	const loadProposals = useCallback(() => {
		source
			.listProposals()
			.then((ps) => {
				setProposals(ps);
				setProposalsError(null);
			})
			.catch((e) => setProposalsError((e as Error)?.message || 'Pileup could not load its proposals.'));
	}, [source]);
	useEffect(loadProposals, [loadProposals, queue]);

	const selected = piles.find((p) => p.id === selectedId) ?? null;
	// Short labels for proposals that name requests or piles outside the selected one.
	const nameOf = useCallback(
		(id: string) => {
			const s = queue.oneOffs.find((o) => o.id === id)?.summary ?? piles.flatMap((p) => p.members).find((m) => m.id === id)?.summary;
			return s ? `${id} “${s}”` : id;
		},
		[queue.oneOffs, piles],
	);
	const pileNameOf = useCallback((id: string) => piles.find((p) => p.id === id)?.headline ?? id, [piles]);
	const { clamped } = windowBounds(queue, win, fmt);

	const flag = useCallback((f: Omit<FlagItem, 'id'>) => setFlags((fs) => [{ ...f, id: ++flagId.current }, ...fs]), []);
	const dismiss = useCallback((id: number) => setFlags((fs) => fs.filter((f) => f.id !== id)), []);
	const failed = useCallback((what: string, error: string) => flag({ tone: 'error', title: `Couldn’t ${what}`, description: error }), [flag]);
	const refresh = useCallback(async (): Promise<boolean> => (live && reload ? reload() : true), [live, reload]);
	const [keysOn, setKeysOn] = useState(true);
	const wide = useWide();
	// Drafts live here, keyed by pile and update number, so switching piles never loses typing.
	const [drafts, setDrafts] = useState<Record<string, Partial<Record<Lang, string>>>>({});
	const saveDraft = useCallback((key: string, bodies: Partial<Record<Lang, string>>) => setDrafts((d) => ({ ...d, [key]: bodies })), []);
	const expand = useCallback(() => setExpanded(true), []);
	const update = useCallback((id: string, fn: (p: PileView) => PileView) => setPiles((ps) => ps.map((p) => (p.id === id ? fn(p) : p))), []);
	const restore = useCallback((p: PileView) => update(p.id, () => p), [update]);
	/** After a refusal: in Jira, reload what is true; in the preview, put the page back. */
	const rollback = useCallback((local: () => void) => (live ? void refresh() : local()), [live, refresh]);
	const recount = useCallback((id: string) => {
		if (live) setRecounting((s) => new Set(s).add(id));
	}, [live]);

	const select = useCallback((id: string) => {
		setSelectedId(id);
		setExpanded(false);
	}, []);

	// Folding changes the page at once, then asks the server. A refusal reloads (or puts the page back) and says why.
	const fold = useCallback(() => {
		if (!selected || selected.state !== 'forming') return;
		const before = selected;
		update(before.id, (p) => ({
			...p,
			state: 'incident',
			foldedAt: queue.now,
			members: p.members.map((m) => ({ ...m, state: 'waiting' })),
			waiting: p.members.length,
			// The preview counts recipients itself; in Jira the server's count arrives with the reload.
			untold: live ? {} : countLangs(p.members),
		}));
		recount(before.id);
		void source.fold(before.id).then(async (r) => {
			if (!r.ok) return rollback(() => restore(before)), failed('fold this pile', r.error);
			flag({
				title: 'Folded into one incident',
				description: `${plural(before.blast.requests, 'request')} now share one incident.`,
				// Undo happens only once the server agrees; a refusal changes nothing on screen.
				undo: () =>
					void source.undo(r.decisionId).then(async (u) => {
						if (!u.ok) return failed('undo the fold', u.error);
						if (live) await refresh();
						else restore(before);
					}),
			});
			await refresh();
		});
	}, [selected, update, flag, failed, restore, refresh, rollback, recount, source, queue.now, live]);

	const unfold = useCallback(() => {
		if (!selected || selected.state !== 'incident') return;
		const folded = selected;
		void source.unfold(folded.id).then(async (r) => {
			if (!r.ok) return failed('unfold', r.error);
			if (live) await refresh();
			else restore({ ...folded, state: 'forming', foldedAt: null, members: folded.members.map((m) => ({ ...m, state: 'proposed' })), waiting: 0, untold: {} });
			flag({ title: 'Unfolded', description: 'The requests are a proposed pile again. Nobody was told anything.' });
		});
	}, [selected, restore, source, failed, flag, refresh, live]);

	// ---------------------------------------------------------------- sending
	const [pending, setPending] = useState<PendingSend | null>(null);
	// In Jira, sends survive a reload of the page: their ids are kept for this browser tab and polled again.
	const [sends, setSends] = useState<Record<string, ActiveSend>>(() =>
		Object.fromEntries(
			Object.entries(live ? readStoredSends() : {}).map(([pileId, v]) => [pileId, { ...v, bodies: {}, status: { state: 'queued', total: 0, posted: 0, failed: 0, cancelled: 0 } }]),
		),
	);
	useEffect(() => {
		if (live) storeSends(sends);
	}, [sends, live]);
	useEffect(() => () => pending ? window.clearTimeout(pending.timer) : undefined, [pending]);

	/** Hand an approved send to the server. A lost response is asked again (the send is idempotent per pile and number). */
	// A send the server refused because the recipients changed: shown on the draft, in the server's words.
	const [sendRefusals, setSendRefusals] = useState<Record<string, string>>({});
	const startSend = useCallback(
		async (pileId: string, n: number, bodies: Partial<Record<Lang, string>>, audience?: string[]) => {
			const queued: SendStatus = { state: 'queued', total: 0, posted: 0, failed: 0, cancelled: 0 };
			setSendRefusals(({ [pileId]: _, ...rest }) => rest);
			setSends((s) => ({ ...s, [pileId]: { n, sendId: null, bodies, audience, status: queued } }));
			let r = await source.sendUpdate(pileId, n, bodies, audience);
			for (let i = 0; i < 2 && isUnknown(r); i++) r = await source.sendUpdate(pileId, n, bodies, audience);
			if (r.ok) {
				setSends((s) => ({ ...s, [pileId]: { n, sendId: r.sendId, bodies, audience, status: queued } }));
				return;
			}
			if (isUnknown(r)) {
				// Maybe planned, maybe not. Say so, and let the agent ask again: asking again never sends twice.
				setSends((s) => ({ ...s, [pileId]: { n, sendId: null, bodies, audience, lost: r.error, status: queued } }));
				return;
			}
			setSends(({ [pileId]: _, ...rest }) => rest);
			if (/joined since/i.test(r.error)) {
				// The recipients changed: say so where the agent is looking, and reload who they are now.
				setSendRefusals((x) => ({ ...x, [pileId]: r.error }));
				await refresh();
				return;
			}
			failed('send the update', `${r.error} Nothing was posted.`);
		},
		[source, failed, refresh],
	);

	const retrySend = useCallback(
		(pileId: string) => {
			const s = sends[pileId];
			if (s) void startSend(pileId, s.n, s.bodies, s.audience);
		},
		[sends, startSend],
	);

	/** At the end of the undo window: re-read who would receive it. If that changed, the agent approves again. */
	const commitSend = useCallback(
		async (p: PendingSend) => {
			let current: Partial<Record<Lang, number>> | null = null;
			try {
				const fresh = await source.load(queue.timeZone);
				current = fresh.piles.find((x) => x.id === p.pileId)?.untold ?? {};
			} catch {
				current = null;
			}
			if (current && !sameCounts(current, p.by)) {
				update(p.pileId, (x) => ({ ...x, untold: current! }));
				flag({
					tone: 'warning',
					title: 'Not sent: the recipients changed',
					description: `You reviewed ${langCounts(p.by) || 'nobody'}; it would now go to ${langCounts(current) || 'nobody'}. Check the draft and send again.`,
				});
				return;
			}
			await startSend(p.pileId, p.n, p.bodies, p.audience);
		},
		[source, queue.timeZone, update, flag, startSend],
	);

	/** Sending waits out an undo window first: a message to customers can't be taken back. */
	const send = useCallback(
		(bodies: Partial<Record<Lang, string>>) => {
			if (!selected || pending) return;
			const p: Omit<PendingSend, 'timer'> = {
				pileId: selected.id,
				n: selected.updates.length + 1,
				bodies,
				by: selected.untold,
				audience: selected.members.filter((m) => m.state !== 'proposed' && !m.told).map((m) => m.id),
				deadline: Date.now() + SEND_DELAY_MS,
			};
			const timer = window.setTimeout(() => {
				setPending(null);
				void commitSend({ ...p, timer });
			}, SEND_DELAY_MS);
			setPending({ ...p, timer });
		},
		[selected, pending, commitSend],
	);
	const cancelSend = useCallback(() => {
		if (!pending) return;
		window.clearTimeout(pending.timer);
		setPending(null);
		flag({ title: 'Not sent', description: 'The update was cancelled before it went out. Your draft is kept.' });
	}, [pending, flag]);
	const sendNow = useCallback(() => {
		if (!pending) return;
		window.clearTimeout(pending.timer);
		setPending(null);
		void commitSend(pending);
	}, [pending, commitSend]);

	/** In the preview, a finished send becomes history locally; in Jira the reload brings it. */
	const applySent = useCallback(
		(pileId: string, n: number, st: SendStatus) => {
			if (live) return;
			update(pileId, (p) => ({
				...p,
				state: p.state === 'incident' ? 'update_sent' : p.state,
				updates: [...p.updates, { n, sentAt: queue.now, requesters: sumCounts(p.untold), byLang: p.untold }],
				members: p.members.map((m) => ({ ...m, told: true })),
				untold: {},
			}));
			void st;
		},
		[live, update, queue.now],
	);

	// Follow each active send: read, then schedule the next read after this one settles. Back off on lost reads.
	const activeKey = Object.entries(sends)
		.filter(([, v]) => v.sendId && sendActive(v.status))
		.map(([k, v]) => `${k}:${v.sendId}`)
		.join(',');
	useEffect(() => {
		if (!activeKey) return;
		let alive = true;
		let timer = 0;
		let delay = 2000;
		const tick = async () => {
			const entries = Object.entries(sendsRef.current).filter(([, v]) => v.sendId && sendActive(v.status));
			for (const [pileId, v] of entries) {
				const st = await source.getSendStatus(v.sendId!);
				if (!alive) return;
				if (st.unreadable) {
					delay = Math.min(delay * 2, 16000);
					continue;
				}
				delay = 2000;
				setSends((s) => ({ ...s, [pileId]: { ...v, status: st } }));
				if (sendActive(st)) continue;
				const tail = `${st.cancelled ? ` ${st.cancelled} left the pile first and ${st.cancelled === 1 ? 'was' : 'were'} not sent.` : ''}${st.error ? ` ${st.error}` : ''}`;
				if (st.state === 'failed' || st.failed > 0) {
					failed(`post update ${v.n} on every request`, `Posted on ${st.posted} of ${plural(st.total, 'request')}, ${st.failed} could not be posted.${tail} Requests it missed show as not told.`);
				} else {
					flag({
						tone: st.error ? 'warning' : 'success',
						title: `Update ${v.n} posted on ${plural(st.posted, 'request')}`,
						description: `Each in its requester’s language, as a public comment.${tail}`,
					});
					applySent(pileId, v.n, st);
				}
				void refresh();
			}
			if (alive) timer = window.setTimeout(() => void tick(), delay);
		};
		void tick();
		return () => {
			alive = false;
			window.clearTimeout(timer);
		};
	}, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps
	const sendsRef = useRef(sends);
	sendsRef.current = sends;

	const open = useCallback(
		(key: string) => {
			if (pending) {
				flag({ tone: 'warning', title: 'Send or cancel the update first', description: 'Leaving the page now would drop the update waiting to go out.' });
				return;
			}
			void openRequest(key).then((ok) => {
				if (!ok) flag({ title: `In Jira, this opens ${key}`, description: 'The local preview has no Jira host to open requests in.' });
			});
		},
		[flag, pending],
	);

	/** The full text of a request whose description the queue view cut. */
	const loadRequest = useCallback(
		async (id: string) => {
			const r = await source.getRequest(id);
			return r.ok ? r.request.description : null;
		},
		[source],
	);

	// "Start verifying" opens the checklist on this page only. The pile becomes Verifying for everyone when the
	// first order is ticked, which the server records.
	const [checking, setChecking] = useState<Set<string>>(new Set());
	const startVerifying = useCallback(() => {
		if (!selected) return;
		setChecking((s) => new Set(s).add(selected.id));
	}, [selected]);

	// The server's refusal to clear (e.g. "3 of 25 requests are not verified yet") is shown on the panel itself.
	const [clearRefusals, setClearRefusals] = useState<Record<string, string>>({});
	const clear = useCallback(() => {
		if (!selected || selected.waiting > 0) return;
		const before = selected;
		setClearRefusals(({ [before.id]: _, ...rest }) => rest);
		void source.clearPile(before.id).then(async (r) => {
			if (!r.ok) {
				setClearRefusals((c) => ({ ...c, [before.id]: r.error }));
				return;
			}
			if (live) await refresh();
			else update(before.id, (p) => ({ ...p, state: 'cleared' }));
			flag({ title: 'Incident cleared', description: `Every one of its ${plural(before.blast.requests, 'request')} has a moving order.` });
		});
	}, [selected, update, source, flag, refresh, live]);

	// Each tick changes only its own request, by one, and a refusal undoes only that tick.
	const reconcileTimer = useRef(0);
	const toggleVerified = useCallback(
		(memberId: string) => {
			if (!selected) return;
			const pileId = selected.id;
			const verified = selected.members.find((m) => m.id === memberId)?.state !== 'verified';
			const setOne = (v: boolean) =>
				update(pileId, (p) => {
					const m = p.members.find((x) => x.id === memberId);
					if (!m || (m.state === 'verified') === v) return p;
					const d = v ? 1 : -1;
					return {
						...p,
						members: p.members.map((x) => (x.id === memberId ? { ...x, state: v ? ('verified' as const) : ('waiting' as const) } : x)),
						verified: p.verified + d,
						waiting: p.waiting - d,
					};
				});
			setOne(verified);
			void source.markVerified(pileId, memberId, verified).then((r) => {
				if (!r.ok) {
					setOne(!verified);
					failed(`mark ${memberId}`, r.error);
				} else if (!live) {
					update(pileId, (p) => (p.state === 'update_sent' && p.verified > 0 ? { ...p, state: 'verifying' } : p));
				}
				// In Jira, reconcile the counts with the server once the ticking stops.
				if (live) {
					window.clearTimeout(reconcileTimer.current);
					reconcileTimer.current = window.setTimeout(() => void refresh(), 1200);
				}
			});
		},
		[selected, update, source, failed, refresh, live],
	);

	const pullOut = useCallback(
		(memberId: string) => {
			if (!selected) return;
			const before = selected;
			const m = before.members.find((x) => x.id === memberId);
			if (!m) return;
			const putBack = () => {
				restore(before);
				setOneOffAts((a) => {
					const i = a.lastIndexOf(m.at);
					return i < 0 ? a : [...a.slice(0, i), ...a.slice(i + 1)];
				});
			};
			update(before.id, (p) => withoutMember(p, memberId, live));
			recount(before.id);
			setOneOffAts((a) => [...a, m.at]);
			void source.pullOut(before.id, memberId).then(async (r) => {
				if (!r.ok) return rollback(putBack), failed(`pull ${m.id} out`, r.error);
				flag({
					tone: r.updateInFlight ? 'warning' : 'success',
					title: `${m.id} pulled out of the pile`,
					description: r.updateInFlight
						? 'An update was already being posted on it, so its requester may still get this incident’s message. Nothing else will go to it.'
						: 'It is a one-off now and stays out of this pile.',
					// Put back only once the server agrees; a refusal leaves the page as it is.
					undo: () =>
						void source.undo(r.decisionId).then(async (u) => {
							if (!u.ok) return failed(`put ${m.id} back`, u.error);
							if (live) await refresh();
							else putBack();
						}),
				});
				await refresh();
			});
		},
		[selected, update, restore, source, failed, flag, refresh, rollback, recount, live],
	);

	const decide = useCallback(
		async (p: PendingProposalView, accept: boolean) => {
			setProposals((ps) => ps.filter((x) => x.id !== p.id));
			const r = accept ? await source.acceptProposal(p.id) : await source.declineProposal(p.id);
			if (!r.ok) {
				loadProposals();
				return failed(accept ? 'apply the proposal' : 'decline the proposal', r.error);
			}
			const who = p.ticketIds.join(', ');
			if (!accept) return flag({ title: 'Proposal declined', description: `${who} stays where it is.` });
			if (!live) return flag({ title: 'Proposal accepted', description: `In Jira, Pileup applies it and refreshes the piles. ${who} would move.` });
			const fresh = await refresh();
			flag({ title: 'Proposal accepted', description: fresh ? `${who} moved. The piles are up to date.` : `${who} moved. The page could not reload; see the notice at the top.` });
		},
		[source, failed, flag, refresh, loadProposals, live],
	);

	// Keyboard: j/k between piles, f to fold, x to pull the focused request out.
	// Single-key shortcuts can be turned off (WCAG 2.1.4), like Jira's own. Changes (f, x) ignore key repeat, and
	// x acts only on the row that has keyboard focus.
	useEffect(() => {
		if (!keysOn) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			const t = e.target as HTMLElement | null;
			if (t && (t.closest('textarea, input, [contenteditable="true"]') || t.isContentEditable)) return;
			const i = piles.findIndex((p) => p.id === selectedId);
			const focusLane = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-pile-id="${id}"]`)?.focus());
			if (e.key === 'j' && piles.length) {
				const id = piles[Math.min(piles.length - 1, i + 1)].id;
				select(id);
				focusLane(id);
			} else if (e.key === 'k' && piles.length) {
				const id = piles[Math.max(0, i - 1)].id;
				select(id);
				focusLane(id);
			} else if (e.key === 'f') {
				if (!e.repeat) fold();
			} else if (e.key === 'x') {
				if (e.repeat) return e.preventDefault();
				const row = t?.closest<HTMLElement>('[data-member-id]');
				if (!row?.dataset.memberId) return;
				// Keep the keyboard in the list: focus moves to the next row (or the previous one at the end).
				const next = (row.nextElementSibling ?? row.previousElementSibling) as HTMLElement | null;
				const nextId = next?.dataset.memberId;
				pullOut(row.dataset.memberId);
				requestAnimationFrame(() => (nextId ? document.querySelector<HTMLElement>(`[data-member-id="${nextId}"]`)?.focus() : undefined));
			} else return;
			e.preventDefault();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [keysOn, piles, selectedId, select, fold, pullOut]);

	/** "Refresh queue" on the unread banner: reload and say whether the unread requests changed. */
	const retryUnread = useCallback(async () => {
		const ok = await refresh();
		if (ok)
			flag({
				title: 'Queue refreshed',
				description: live ? 'The banner now lists only the requests Pileup still couldn’t read.' : `Preview: the same ${plural(unread.length, 'request')} stay unread here.`,
			});
		else failed('refresh the queue', 'Jira did not answer. The view above is from before.');
	}, [refresh, unread.length, flag, failed, live]);

	// Proposals that touch no pile on screen (e.g. a new pile from one-offs) get their own list.
	const loose = proposals.filter((x) => !piles.some((p) => touches(x, p)));
	const reviewRef = useRef<HTMLDivElement>(null);
	const goToProposals = () => {
		const target = proposals.length ? piles.find((p) => touches(proposals[0], p)) : null;
		if (target && !loose.includes(proposals[0])) return select(target.id);
		reviewRef.current?.focus();
		reviewRef.current?.scrollIntoView({ block: 'nearest' });
	};

	// The demo load: offered on an empty project, followed here while it runs (see useDemoLoad).
	const reloadView = useCallback(async () => (reload ? reload() : true), [reload]);
	const demoDone = useCallback(
		(d: DemoStatusView) =>
			flag({ title: 'Demo requests created', description: `All ${d.total} are in this project. Pileup reads them over the next few minutes, and piles keep forming here.` }),
		[flag],
	);
	const demo = useDemoLoad(source, reloadView, demoDone);
	const demoOn = !!demo.status && demo.status.state !== 'none';
	const nothingRead = queue.readCount === 0 && piles.length === 0 && oneOffAts.length === 0;
	const inPiles = piles.reduce((a, p) => a + p.blast.requests, 0);
	const headline = statement(inPiles, Math.max(queue.readCount, inPiles + oneOffAts.length), piles.length);
	const waiting = piles.length ? peopleStatement(untoldPeople(piles), Date.parse(queue.now)) : null;

	const winLabel = win === '72h' ? 'last 72 hours' : win === '7d' ? 'last 7 days' : `since ${fmt.day(queue.readSince)}`;
	const cap = 10;

	return (
		<Box xcss={pageStyles}>
			{/* Jira shows the module title ("Pileup") above the frame, so the page opens on what it found instead. */}
			<Box xcss={titleRow}>
				<Heading size="large" as="h1" id="pileup-headline">
					{headline}
				</Heading>
				{piles.length > 0 && (
					<Box xcss={keysStyles}>
						<Inline space="space.075" alignBlock="center">
							{keysOn && (
								<Inline space="space.075" alignBlock="center" aria-label="Keyboard shortcuts: j and k move, f folds, x pulls out">
									<Kbd>j</Kbd>
									<Kbd>k</Kbd>
									{wide && (
										<Text size="small" color="color.text.subtlest">
											move
										</Text>
									)}
									<Box paddingInlineStart="space.100">
										<Kbd>f</Kbd>
									</Box>
									{wide && (
										<Text size="small" color="color.text.subtlest">
											fold
										</Text>
									)}
									<Box paddingInlineStart="space.100">
										<Kbd>x</Kbd>
									</Box>
									{wide && (
										<Text size="small" color="color.text.subtlest">
											pull out
										</Text>
									)}
								</Inline>
							)}
							<Button
								appearance="subtle"
								spacing="compact"
								aria-pressed={keysOn}
								aria-label={keysOn ? 'Turn off keyboard shortcuts' : 'Turn on keyboard shortcuts'}
								onClick={() => setKeysOn((v) => !v)}
							>
								{keysOn ? 'Turn off' : 'Shortcuts off. Turn on'}
							</Button>
						</Inline>
					</Box>
				)}
			</Box>
			{waiting && (
				<Box xcss={peopleRow} data-people-waiting>
					<Text as="p" size="large">
						{waiting}
					</Text>
				</Box>
			)}
			{!nothingRead && (
				<Box xcss={metaRow}>
					<Text color="color.text.subtle" as="span">
						<Box as="span" xcss={nowrap}>{plural(queue.readCount, 'request')} since {fmt.day(queue.readSince)} · {plural(piles.length, 'pile')} · {plural(oneOffAts.length, 'one-off')}</Box>
					</Text>
					{proposals.length > 0 && (
						<Pressable xcss={reviewLink} onClick={goToProposals}>
							{plural(proposals.length, 'proposal')} to review
						</Pressable>
					)}
					{proposalsError && (
						<Inline space="space.050" alignBlock="baseline">
							<Text size="small" color="color.text.warning">
								Couldn’t load proposals.
							</Text>
							<Pressable xcss={reviewLink} onClick={loadProposals}>
								Retry
							</Pressable>
						</Inline>
					)}
					{queue.source.kind === 'labels' ? (
						<Tooltip content={queue.source.note}>
							{(tp) => (
								<span {...tp} tabIndex={0}>
									<Lozenge appearance="neutral">Demo data</Lozenge>
								</span>
							)}
						</Tooltip>
					) : demoOn ? (
						<Tooltip content={`Invented requests, created in this project by the demo load (${demo.status!.loaded} of ${demo.status!.total}).`}>
							{(tp) => (
								<span {...tp} tabIndex={0}>
									<Lozenge appearance="neutral">Demo requests</Lozenge>
								</span>
							)}
						</Tooltip>
					) : null}
				</Box>
			)}
			{piles.length > 0 && demo.working && !demo.error && (
				<Box paddingBlockStart="space.100">
					<DemoProgress demo={demo} slim />
				</Box>
			)}
			{piles.length > 0 && demo.error && (
				<Box paddingBlockStart="space.200">
					<DemoError demo={demo} />
				</Box>
			)}
			<VisuallyHidden>
				<span role="status" aria-live="polite">
					{selected ? `${selected.headline}, ${selected.state.replace('_', ' ')}, ${plural(selected.blast.requests, 'request')}` : ''}
				</span>
			</VisuallyHidden>

			{refreshError && (
				<Box paddingBlockStart="space.200">
					<SectionMessage
						appearance="warning"
						title="This view may be out of date"
						actions={[<SectionMessageAction key="r" onClick={() => void refresh()}>Retry</SectionMessageAction>]}
					>
						<Text as="p">Pileup couldn’t reload the piles: {refreshError}</Text>
					</SectionMessage>
				</Box>
			)}
			{queue.source.kind === 'core' && queue.source.note !== CORE_NOTE && (
				<Box paddingBlockStart="space.200">
					<SectionMessage appearance="information">
						<Text as="p">{queue.source.note}</Text>
					</SectionMessage>
				</Box>
			)}

			{queue.budgetReached && (
				<Box paddingBlockStart="space.200" data-state="budget-reached">
					<SectionMessage appearance="information">
						<Text as="p">Today’s AI budget for this site is used. New requests wait unread until tomorrow (UTC).</Text>
					</SectionMessage>
				</Box>
			)}

			{unread.length > 0 && (
				<Box paddingBlockStart="space.200">
					<UnreadBanner unread={unread} fmt={fmt} onRetry={() => void retryUnread()} />
				</Box>
			)}

			{!nothingRead && (
			<Box as="section" aria-labelledby="arrivals-title" paddingBlockStart="space.200">
				<Box xcss={stripHead}>
					<Heading size="small" as="h2" id="arrivals-title">
						Arrivals, {winLabel}
					</Heading>
					<Box as="ul" xcss={legendStyles} aria-label="How to read the strip">
						<Box as="li" xcss={legendItem}>
							<Text size="small" color="color.text.subtlest">
								Thickness is requests so far
							</Text>
						</Box>
						<Legend swatch={<rect x="0" y="3" width="12" height="8" rx="1" fill={INK.open} />} text="orders stuck" />
						<Legend swatch={<rect x="0" y="3" width="12" height="8" rx="1" fill={INK.verified} />} text="moving" />
						<Legend swatch={<rect x="0.75" y="3.75" width="10.5" height="6.5" rx="1" fill={FORMING_FILL} stroke={INK.forming} strokeWidth="1.5" />} text="forming" />
						<Legend
							swatch={
								<>
									<line x1="6" x2="6" y1="6" y2="14" stroke={token('color.text.subtle')} strokeDasharray="2 2" />
									<circle cx="6" cy="4" r="3" fill={token('elevation.surface')} stroke={token('color.text.subtle')} strokeWidth="1.5" />
								</>
							}
							text="update sent"
						/>
						{clamped && (
							<Legend
								swatch={
									<>
										<rect x="0" y="2" width="12" height="10" fill="url(#pileup-unread-legend)" />
										<defs>
											<pattern id="pileup-unread-legend" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
												<line x1="0" y1="0" x2="0" y2="4" stroke={token('color.border.bold')} strokeWidth="1" />
											</pattern>
										</defs>
									</>
								}
								text="not read yet"
							/>
						)}
					</Box>
					<Box xcss={xcss({ marginInlineStart: 'auto' })}>
						<ButtonGroup label="Time window">
							{(
								[
									['72h', '72 h'],
									['7d', '7 days'],
									['all', 'All'],
								] as const
							).map(([id, label]) => (
								<Button key={id} isSelected={win === id} aria-pressed={win === id} onClick={() => setWin(id)}>
									{label}
								</Button>
							))}
						</ButtonGroup>
					</Box>
				</Box>
				<ArrivalsStrip queue={queue} piles={piles} oneOffAts={oneOffAts} selectedId={selectedId} onSelect={select} win={win} fmt={fmt} />
			</Box>
			)}

			{loose.length > 0 && (
				<Box ref={reviewRef} tabIndex={-1} xcss={looseStyles} as="section" aria-label="Proposals that touch no pile on screen">
					<Stack space="space.100">
						{loose.map((x) => (
							<ProposalNote key={x.id} p={x} pile={null} name={nameOf} pileName={pileNameOf} onDecide={decide} />
						))}
					</Stack>
				</Box>
			)}

			<Box xcss={nothingRead ? emptyTop : divider}>
				{selected ? (
					<PileDetail
						pile={selected}
						fmt={fmt}
						now={queue.now}
						cap={cap}
						expanded={expanded}
						onExpand={expand}
						onFold={fold}
						onUnfold={unfold}
						onSend={send}
						sending={pending?.pileId === selected.id}
						pendingDeadline={pending?.pileId === selected.id ? pending.deadline : undefined}
						onCancelSend={cancelSend}
						onSendNow={sendNow}
						progress={
							sends[selected.id]
								? { n: sends[selected.id].n, ...sends[selected.id].status, lost: sends[selected.id].lost, confirmed: !!sends[selected.id].sendId }
								: undefined
						}
						onRetrySend={() => retrySend(selected.id)}
						sendRefusal={sendRefusals[selected.id]}
						recounting={recounting.has(selected.id)}
						checking={checking.has(selected.id)}
						onStartVerifying={startVerifying}
						onClear={clear}
						onToggleVerified={toggleVerified}
						onPullOut={pullOut}
						onOpen={open}
						proposals={proposals.filter((x) => touches(x, selected))}
						onDecide={decide}
						name={nameOf}
						pileName={pileNameOf}
						clearRefusal={clearRefusals[selected.id]}
						loadRequest={loadRequest}
						draft={drafts[draftKey(selected)]}
						onDraft={saveDraft}
					/>
				) : (
					<EmptyPiles queue={queue} fmt={fmt} demo={demo} />
				)}
			</Box>

			<FlagGroup onDismissed={(id) => dismiss(Number(id))}>
				{flags.slice(0, 1).map((f) => {
					const actions = [
						...(f.undo
							? [
									{
										content: 'Undo',
										onClick: () => {
											f.undo?.();
											dismiss(f.id);
										},
									},
								]
							: []),
						...(f.actions ?? []),
					];
					const icon =
						f.tone === 'error' ? (
							<ErrorIcon label="" color={token('color.icon.danger')} />
						) : f.tone === 'warning' ? (
							<WarningIcon label="" color={token('color.icon.warning')} />
						) : (
							<StatusSuccessIcon label="" color={token('color.icon.success')} />
						);
					return f.actions || f.undo ? (
						<Flag key={f.id} id={f.id} title={f.title} description={f.description} icon={f.actions ? <ClockIcon label="" color={token('color.icon.subtle')} /> : icon} actions={actions} />
					) : (
						<AutoDismissFlag key={f.id} id={f.id} title={f.title} description={f.description} icon={icon} actions={actions.length ? actions : undefined} />
					);
				})}
			</FlagGroup>
		</Box>
	);
}

/**
 * The page's opening line, from the view only: how many of the requests read share a cause, and how many causes.
 * "75 of 149 requests come from 11 causes".
 */
function statement(inPiles: number, total: number, piles: number): string {
	if (total === 0) return 'Pileup sees the one cause behind many requests';
	if (piles === 0) return `${plural(total, 'request')}, no shared cause yet`;
	const causes = piles === 1 ? 'one cause' : `${piles} causes`;
	if (inPiles >= total) return `All ${plural(total, 'request')} come from ${causes}`;
	return `${inPiles} of ${plural(total, 'request')} come from ${causes}`;
}

/**
 * The page's second statement: the people in piles who have heard nothing yet, and how long the longest of them has
 * waited since their request. "21 people haven’t heard from us yet. The longest has waited 3 days."
 */
function peopleStatement({ people, oldest }: { people: number; oldest: string | null }, now: number): string {
	if (people === 0 || !oldest) return 'Everyone in a pile has heard from us.';
	const waited = duration(now - Date.parse(oldest), true);
	if (people === 1) return `1 person hasn’t heard from us yet. They have waited ${waited}.`;
	return `${people} people haven’t heard from us yet. The longest has waited ${waited}.`;
}

function countLangs(members: PileView['members']): Partial<Record<Lang, number>> {
	const latest = new Map<string, Lang>();
	for (const m of [...members].reverse()) latest.set(`${m.requester.name}\u0000${m.requester.org}`, m.lang);
	const out: Partial<Record<Lang, number>> = {};
	for (const l of latest.values()) out[l] = (out[l] ?? 0) + 1;
	return out;
}

/** Preview only: the fixture's requester names are unique. In Jira the server counts recipients (by account). */
function withoutMember(p: PileView, id: string, live: boolean): PileView {
	const members = p.members.filter((m) => m.id !== id);
	const verified = members.filter((m) => m.state === 'verified').length;
	const clients = [...new Set(members.map((m) => m.requester.org))].sort();
	const sites = [...new Set(members.map((m) => m.site))].sort();
	const orders = [...new Set(members.flatMap((m) => m.orders))].sort();
	const requesters = new Set(members.map((m) => m.requester.name)).size;
	const untoldMembers = members.filter((m) => !m.told);
	return {
		...p,
		members,
		verified,
		waiting: p.state === 'forming' ? 0 : members.length - verified,
		blast: { requests: members.length, requesters, clients, sites, orders },
		untold: p.state === 'forming' || live ? {} : countLangs(untoldMembers),
	};
}

function Legend({ swatch, text }: { swatch: React.ReactNode; text: string }) {
	return (
		<Box as="li" xcss={legendItem}>
			<svg width="12" height="14" aria-hidden="true">
				{swatch}
			</svg>
			<Text size="small" color="color.text.subtlest">
				{text}
			</Text>
		</Box>
	);
}

/** A proposal belongs on every pile it would change: its target, its source piles, or a pile holding its requests. */
function touches(p: PendingProposalView, pile: PileView): boolean {
	return p.toCluster === pile.id || p.clusterIds.includes(pile.id) || p.ticketIds.some((t) => pile.members.some((m) => m.id === t));
}
