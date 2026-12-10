import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Button from '@atlaskit/button/new';
import ButtonGroup from '@atlaskit/button/button-group';
import Flag, { AutoDismissFlag, FlagGroup } from '@atlaskit/flag';
import Heading from '@atlaskit/heading';
import ClockIcon from '@atlaskit/icon/core/clock';
import ErrorIcon from '@atlaskit/icon/core/status-error';
import StatusSuccessIcon from '@atlaskit/icon/core/status-success';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Pressable, Text, media, xcss } from '@atlaskit/primitives';
import { token } from '@atlaskit/tokens';
import Tooltip from '@atlaskit/tooltip';
import VisuallyHidden from '@atlaskit/visually-hidden';

import { ArrivalsStrip, windowBounds, type WindowId } from './components/ArrivalsStrip';
import { EmptyPiles } from './components/EmptyPiles';
import { Kbd } from './components/Kbd';
import { PileDetail } from './components/PileDetail';
import { UnreadBanner } from './components/UnreadBanner';
import { draftKey } from './components/UpdatePanel';
import { openRequest } from './lib/openRequest';
import type { PendingProposalView, QueueSource } from './data/source';
import { sendActive, type SendStatus } from './data/send';
import type { Lang, PileView, QueueView } from './data/types';
import { langCounts, makeFormat, plural, sumCounts } from './lib/format';
import { INK } from './lib/tone';
import { useWide } from './lib/useWide';

const pageStyles = xcss({
	paddingInline: 'space.300',
	paddingBlockStart: 'space.200',
	paddingBlockEnd: 'space.300',
	minWidth: '0',
	maxWidth: '1600px',
});
const titleRow = xcss({ display: 'flex', alignItems: 'baseline', gap: 'space.200', minHeight: '32px' });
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
	tone?: 'success' | 'error';
	undo?: () => void;
	/** Extra actions; a flag with actions of its own stays until acted on or dismissed. */
	actions?: { content: string; onClick: () => void }[];
};

/** Customer messages wait this long with an Undo before they go out. */
const SEND_DELAY_MS = 10_000;

export interface QueuePageProps {
	queue: QueueView;
	source: QueueSource;
	/** Fetch the queue again (after a server action in Jira). The page re-renders from the new view. */
	reload?: () => Promise<void>;
	/** Requests the reader failed on. Listed, not grouped. */
	unread?: QueueView['unreadDemo'];
}

export function QueuePage({ queue, source, reload, unread = [] }: QueuePageProps) {
	const fmt = useMemo(() => makeFormat(queue.timeZone), [queue.timeZone]);
	const [piles, setPiles] = useState<PileView[]>(queue.piles);
	const [oneOffAts, setOneOffAts] = useState<string[]>(() => queue.oneOffs.map((o) => o.at));
	const [selectedId, setSelectedId] = useState<string | null>(queue.selectedPileId ?? queue.piles[0]?.id ?? null);
	// A new view from the server replaces the page's copy; the selection stays if the pile still exists.
	useEffect(() => {
		setPiles(queue.piles);
		setOneOffAts(queue.oneOffs.map((o) => o.at));
		setSelectedId((id) => (id && queue.piles.some((p) => p.id === id) ? id : (queue.selectedPileId ?? queue.piles[0]?.id ?? null)));
	}, [queue]);
	const [win, setWin] = useState<WindowId>('7d');
	const [expanded, setExpanded] = useState(false);
	const [flags, setFlags] = useState<FlagItem[]>([]);
	const flagId = useRef(0);
	const [proposals, setProposals] = useState<PendingProposalView[]>([]);
	const loadProposals = useCallback(() => {
		source
			.listProposals()
			.then(setProposals)
			.catch(() => setProposals([]));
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
	const refresh = useCallback(async () => {
		if (source.kind === 'forge' && reload) await reload();
	}, [source.kind, reload]);
	const [keysOn, setKeysOn] = useState(true);
	const wide = useWide();
	// Drafts live here, keyed by pile and update number, so switching piles never loses typing.
	const [drafts, setDrafts] = useState<Record<string, Partial<Record<Lang, string>>>>({});
	const saveDraft = useCallback((key: string, bodies: Partial<Record<Lang, string>>) => setDrafts((d) => ({ ...d, [key]: bodies })), []);
	const expand = useCallback(() => setExpanded(true), []);
	const [pending, setPending] = useState<{ pileId: string; timer: number } | null>(null);
	useEffect(() => () => pending ? window.clearTimeout(pending.timer) : undefined, [pending]);
	const update = useCallback((id: string, fn: (p: PileView) => PileView) => setPiles((ps) => ps.map((p) => (p.id === id ? fn(p) : p))), []);
	const restore = useCallback((p: PileView) => update(p.id, () => p), [update]);

	const select = useCallback((id: string) => {
		setSelectedId(id);
		setExpanded(false);
	}, []);

	// Every action changes the page at once, then asks the server. A refusal puts the page back and says why.
	const fold = useCallback(() => {
		if (!selected || selected.state !== 'forming') return;
		const before = selected;
		update(before.id, (p) => ({
			...p,
			state: 'incident',
			foldedAt: queue.now,
			members: p.members.map((m) => ({ ...m, state: 'waiting' })),
			waiting: p.members.length,
			untold: countLangs(p.members),
		}));
		void source.fold(before.id).then(async (r) => {
			if (!r.ok) return restore(before), failed('fold this pile', r.error);
			flag({
				title: 'Folded into one incident',
				description: `${plural(before.blast.requests, 'request')} now share one incident.`,
				undo: () => void undoFold(before, r.decisionId),
			});
			await refresh();
		});
	}, [selected, update, flag, failed, restore, refresh, source, queue.now]); // eslint-disable-line react-hooks/exhaustive-deps

	const undoFold = useCallback(
		async (before: PileView, decisionId: string) => {
			const folded = piles.find((p) => p.id === before.id);
			restore(before);
			const r = await source.undo(decisionId);
			if (!r.ok) {
				if (folded) restore(folded);
				return failed('unfold', r.error);
			}
			await refresh();
		},
		[piles, restore, source, failed, refresh],
	);

	const unfold = useCallback(() => {
		if (!selected || selected.state !== 'incident') return;
		const folded = selected;
		restore({ ...selected, state: 'forming', foldedAt: null, members: selected.members.map((m) => ({ ...m, state: 'proposed' })), waiting: 0, untold: {} });
		void source.unfold(folded.id).then(async (r) => {
			if (!r.ok) return restore(folded), failed('unfold', r.error);
			flag({ title: 'Unfolded', description: 'The requests are a proposed pile again. Nobody was told anything.' });
			await refresh();
		});
	}, [selected, restore, source, failed, flag, refresh]);

	// Background sends, by pile: the server posts each requester's comment and reports progress.
	const [sends, setSends] = useState<Record<string, { n: number; sendId: string; requesters: number; status: SendStatus }>>({});
	const commitSend = useCallback(
		async (pileId: string, by: Partial<Record<Lang, number>>, n: number, num: number, bodies: Partial<Record<Lang, string>>) => {
			const before = piles.find((p) => p.id === pileId);
			update(pileId, (p) => ({
				...p,
				state: p.state === 'incident' ? 'update_sent' : p.state,
				// The preview runs on the demo's clock; Jira on the real one (the reload brings the server's time).
				updates: [...p.updates, { n: num, sentAt: source.kind === 'fixture' ? queue.now : new Date().toISOString(), requesters: n, byLang: by }],
				members: p.members.map((m) => ({ ...m, told: true })),
				untold: {},
			}));
			const r = await source.sendUpdate(pileId, num, bodies);
			if (!r.ok) {
				if (before) restore(before);
				return failed('send the update', `${r.error} Nothing was posted.`);
			}
			setSends((s) => ({ ...s, [pileId]: { n: num, sendId: r.sendId, requesters: n, status: { state: 'queued', total: n, posted: 0, failed: 0, cancelled: 0 } } }));
		},
		[piles, update, restore, source, failed, queue.now],
	);

	// Follow active sends every 2 s until they finish; then say how it went and reload the view.
	const activeSends = Object.entries(sends).filter(([, v]) => sendActive(v.status));
	const activeKey = activeSends.map(([k, v]) => `${k}:${v.sendId}`).join(',');
	useEffect(() => {
		if (!activeKey) return;
		let live = true;
		const tick = async () => {
			for (const [pileId, v] of Object.entries(sends)) {
				if (!sendActive(v.status)) continue;
				const st = await source.getSendStatus(v.sendId);
				if (!live) return;
				setSends((s) => ({ ...s, [pileId]: { ...v, status: st } }));
				if (st.state === 'done' && st.failed > 0) {
					failed(`send update ${v.n} to everyone`, `${st.posted} of ${st.total} posted, ${st.failed} could not be posted. ${st.error ? `${st.error} ` : ''}Requesters it missed show as not told.`);
					void refresh();
				} else if (st.state === 'done') {
					flag({
						title: `Update ${v.n} sent to ${plural(st.posted, 'requester')}`,
						description: `Each in their own language, as a public comment on their request.${st.cancelled ? ` ${st.cancelled} left the pile before it went out and ${st.cancelled === 1 ? 'was' : 'were'} not sent.` : ''}`,
					});
					void refresh();
				} else if (st.state === 'failed') {
					failed(`send update ${v.n} to everyone`, `${st.posted} of ${st.total} posted, ${st.failed} failed. ${st.error ? `${st.error} ` : ''}Requesters it missed show as not told.`);
					void refresh();
				}
			}
		};
		const t = window.setInterval(() => void tick(), 2000);
		void tick();
		return () => {
			live = false;
			window.clearInterval(t);
		};
	}, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

	/** Sending waits out an undo window first: a message to customers can't be taken back. */
	const send = useCallback(
		(bodies: Partial<Record<Lang, string>>) => {
			if (!selected || pending) return;
			const pileId = selected.id;
			const by = selected.untold;
			const n = sumCounts(by);
			const num = selected.updates.length + 1;
			const fid = ++flagId.current;
			const stop = () => {
				window.clearTimeout(timer);
				setPending(null);
				dismiss(fid);
			};
			const go = () => {
				stop();
				void commitSend(pileId, by, n, num, bodies);
			};
			const timer = window.setTimeout(go, SEND_DELAY_MS);
			setPending({ pileId, timer });
			setFlags((fs) => [
				{
					id: fid,
					title: `Sending update ${num} to ${plural(n, 'requester')}`,
					description: `It goes out in ${SEND_DELAY_MS / 1000} seconds, each in their own language: ${langCounts(by)}.`,
					actions: [
						{ content: 'Undo', onClick: stop },
						{ content: 'Send now', onClick: go },
					],
				},
				...fs,
			]);
		},
		[selected, pending, dismiss, commitSend],
	);

	const open = useCallback(
		(key: string) => {
			void openRequest(key).then((ok) => {
				if (!ok) flag({ title: `In Jira, this opens ${key}`, description: 'The local preview has no Jira host to open requests in.' });
			});
		},
		[flag],
	);

	/** The full text of a request whose description the queue view cut. */
	const loadRequest = useCallback(async (id: string) => {
		const r = await source.getRequest(id);
		return r.ok ? r.request.description : null;
	}, [source]);

	const startVerifying = useCallback(() => {
		if (!selected) return;
		update(selected.id, (p) => ({ ...p, state: 'verifying' }));
	}, [selected, update]);

	// The server's refusal to clear (e.g. "3 of 25 requests are not verified yet") is shown on the panel itself.
	const [clearRefusals, setClearRefusals] = useState<Record<string, string>>({});
	const clear = useCallback(() => {
		if (!selected || selected.waiting > 0) return;
		const before = selected;
		update(before.id, (p) => ({ ...p, state: 'cleared' }));
		setClearRefusals(({ [before.id]: _, ...rest }) => rest);
		void source.clearPile(before.id).then(async (r) => {
			if (!r.ok) {
				restore(before);
				setClearRefusals((c) => ({ ...c, [before.id]: r.error }));
				return;
			}
			flag({ title: 'Pile cleared', description: `${plural(before.blast.requests, 'request')} closed. Every order is moving.` });
			await refresh();
		});
	}, [selected, update, restore, source, flag, refresh]);

	const toggleVerified = useCallback(
		(memberId: string) => {
			if (!selected) return;
			const before = selected;
			const verified = before.members.find((m) => m.id === memberId)?.state !== 'verified';
			update(before.id, (p) => {
				const members = p.members.map((m) => (m.id === memberId ? { ...m, state: verified ? ('verified' as const) : ('waiting' as const) } : m));
				const v = members.filter((m) => m.state === 'verified').length;
				return { ...p, members, verified: v, waiting: members.length - v };
			});
			void source.markVerified(before.id, memberId, verified).then((r) => {
				if (!r.ok) restore(before), failed(`mark ${memberId}`, r.error);
			});
		},
		[selected, update, restore, source, failed],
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
			update(before.id, (p) => withoutMember(p, memberId));
			setOneOffAts((a) => [...a, m.at]);
			void source.pullOut(before.id, memberId).then(async (r) => {
				if (!r.ok) return putBack(), failed(`pull ${m.id} out`, r.error);
				flag({
					title: `${m.id} pulled out of the pile`,
					description: 'It is a one-off now and stays out of this pile.',
					undo: () => {
						putBack();
						void source.undo(r.decisionId).then(async (u) => {
							if (!u.ok) return failed(`put ${m.id} back`, u.error);
							await refresh();
						});
					},
				});
				await refresh();
			});
		},
		[selected, update, restore, source, failed, flag, refresh],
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
			flag(
				accept
					? {
							title: 'Proposal accepted',
							description: source.kind === 'forge' ? `${who} moved. The piles are up to date.` : `In Jira, Pileup applies it and refreshes the piles. ${who} would move.`,
						}
					: { title: 'Proposal declined', description: `${who} stays where it is.` },
			);
			await refresh();
		},
		[source, failed, flag, refresh, loadProposals],
	);

	// Keyboard: j/k between piles, f to fold, x to pull the focused request out.
	// Single-key shortcuts can be turned off (WCAG 2.1.4), like Jira's own.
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
				fold();
			} else if (e.key === 'x') {
				// The focused row, or else the row under the pointer.
				const row = t?.closest<HTMLElement>('[data-member-id]') ?? document.querySelector<HTMLElement>('[data-member-id]:hover');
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

	const winLabel = win === '72h' ? 'last 72 hours' : win === '7d' ? 'last 7 days' : `since ${fmt.day(queue.readSince)}`;
	const cap = 10;

	return (
		<Box xcss={pageStyles}>
			<Box xcss={titleRow}>
				<Heading size="large" as="h1">
					Pileup
				</Heading>
				<Text color="color.text.subtle" as="span">
					<Box as="span" xcss={nowrap}>{plural(queue.readCount, 'request')} since {fmt.day(queue.readSince)} · {plural(piles.length, 'pile')} · {plural(oneOffAts.length, 'one-off')}</Box>
				</Text>
				{proposals.length > 0 && (
					<Pressable
						xcss={reviewLink}
						onClick={() => {
							const target = piles.find((p) => touches(proposals[0], p));
							if (target) select(target.id);
						}}
					>
						{plural(proposals.length, 'proposal')} to review
					</Pressable>
				)}
				{queue.source.kind === 'labels' && (
					<Tooltip content={queue.source.note}>
						{(tp) => (
							<span {...tp} tabIndex={0}>
								<Lozenge appearance="neutral">Demo data</Lozenge>
							</span>
						)}
					</Tooltip>
				)}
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
			</Box>
			<VisuallyHidden>
				<span role="status" aria-live="polite">
					{selected ? `${selected.headline}, ${selected.state.replace('_', ' ')}, ${plural(selected.blast.requests, 'request')}` : ''}
				</span>
			</VisuallyHidden>

			{unread.length > 0 && (
				<Box paddingBlockStart="space.200">
					<UnreadBanner unread={unread} fmt={fmt} />
				</Box>
			)}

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
						<Legend swatch={<rect x="0" y="3" width="12" height="8" rx="1" fill={INK.forming} />} text="forming" />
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

			<Box xcss={divider}>
				{selected ? (
					<PileDetail
						pile={selected}
						fmt={fmt}
						cap={cap}
						expanded={expanded}
						onExpand={expand}
						onFold={fold}
						onUnfold={unfold}
						onSend={send}
						sending={pending?.pileId === selected.id}
						progress={sends[selected.id] ? { n: sends[selected.id].n, ...sends[selected.id].status } : undefined}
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
					<EmptyPiles queue={queue} fmt={fmt} />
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
						f.tone === 'error' ? <ErrorIcon label="" color={token('color.icon.danger')} /> : <StatusSuccessIcon label="" color={token('color.icon.success')} />;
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

function countLangs(members: PileView['members']): Partial<Record<Lang, number>> {
	const latest = new Map<string, Lang>();
	for (const m of [...members].reverse()) latest.set(m.requester.name, m.lang);
	const out: Partial<Record<Lang, number>> = {};
	for (const l of latest.values()) out[l] = (out[l] ?? 0) + 1;
	return out;
}

function withoutMember(p: PileView, id: string): PileView {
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
		untold: p.state === 'forming' ? {} : countLangs(untoldMembers),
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
