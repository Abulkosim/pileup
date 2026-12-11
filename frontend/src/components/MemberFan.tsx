import { memo, useLayoutEffect, useRef, useState } from 'react';

import { IconButton } from '@atlaskit/button/new';
import Checkbox from '@atlaskit/checkbox';
import CrossIcon from '@atlaskit/icon/core/cross';
import Lozenge from '@atlaskit/lozenge';
import { Box, Pressable, Text, media, xcss } from '@atlaskit/primitives';
import { token } from '@atlaskit/tokens';

import type { MemberView, PileView } from '../data/types';
import { jitter, plural, type Format } from '../lib/format';
import { memberInk } from '../lib/tone';
import { useWide } from '../lib/useWide';

export const ROW_H = 32;
const HEAD_H = 28;
const STACK_W = 56;
const FAN_W = 88;
const FAN_W_WIDE = 136;

const wrapStyles = xcss({
	display: 'grid',
	gridTemplateColumns: `${FAN_W}px minmax(0, 1fr)`,
	minWidth: '0',
	[media.above.lg]: { gridTemplateColumns: `${FAN_W_WIDE}px minmax(0, 1fr)` },
});

// Below 1440px the Filed column goes: the strip above already shows when each request landed.
const COLS = '52px minmax(0, 1fr) 112px 32px 0px 88px 32px';
const COLS_WIDE = '56px minmax(0, 1fr) 128px 32px 104px 96px 32px';

const headStyles = xcss({
	display: 'grid',
	gridTemplateColumns: COLS,
	columnGap: 'space.100',
	alignItems: 'end',
	height: `${HEAD_H}px`,
	paddingInline: 'space.100',
	paddingBlockEnd: 'space.050',
	borderBlockEndWidth: 'border.width.selected',
	borderBlockEndStyle: 'solid',
	borderBlockEndColor: 'color.border',
	[media.above.lg]: { gridTemplateColumns: COLS_WIDE },
});

// Rows grow to fit their text: nothing on this page ends in "…". The fan measures each row's centre.
const rowStyles = xcss({
	display: 'grid',
	gridTemplateColumns: COLS,
	columnGap: 'space.100',
	alignItems: 'center',
	minHeight: `${ROW_H}px`,
	paddingInline: 'space.100',
	paddingBlock: 'space.050',
	borderBlockEndWidth: 'border.width',
	borderBlockEndStyle: 'solid',
	borderBlockEndColor: 'color.border',
	outline: 'none',
	':hover': { backgroundColor: 'color.background.neutral.subtle.hovered' },
	':focus-visible': {
		outlineWidth: 'border.width.focused',
		outlineStyle: 'solid',
		outlineColor: 'color.border.focused',
		outlineOffset: 'space.negative.025',
	},
	[media.above.lg]: { gridTemplateColumns: COLS_WIDE },
});

const filedCell = xcss({
	fontVariantNumeric: 'tabular-nums',
	whiteSpace: 'nowrap',
	overflow: 'hidden',
	visibility: 'hidden',
	[media.above.lg]: { visibility: 'visible' },
});
const cell = xcss({ minWidth: '0', overflowWrap: 'anywhere' });
const summaryButton = xcss({
	font: 'font.body',
	color: 'color.text',
	backgroundColor: 'color.background.neutral.subtle',
	padding: 'space.0',
	textAlign: 'start',
	':hover': { textDecoration: 'underline' },
});
const descStyles = xcss({ paddingBlockStart: 'space.050', whiteSpace: 'pre-line', textWrap: 'pretty' });

/** The queue view cuts descriptions at 600 characters (or empties them on a very large queue). */
const isCut = (d: string) => d.length === 0 || d.length >= 600 || d.endsWith('…');
const keyLink = xcss({
	font: 'font.body.small',
	color: 'color.link',
	backgroundColor: 'color.background.neutral.subtle',
	padding: 'space.0',
	textAlign: 'start',
	':hover': { textDecoration: 'underline', color: 'color.link.pressed' },
});
const listStyles = xcss({ listStyle: 'none', margin: 'space.0', padding: 'space.0', position: 'relative' });
const moreStyles = xcss({
	display: 'flex',
	alignItems: 'center',
	gap: 'space.150',
	height: `${ROW_H}px`,
	paddingInline: 'space.100',
});
const linkButton = xcss({
	color: 'color.link',
	font: 'font.body',
	fontWeight: 'font.weight.medium',
	backgroundColor: 'color.background.neutral.subtle',
	padding: 'space.0',
	':hover': { textDecoration: 'underline', color: 'color.link' },
});

interface Props {
	pile: PileView;
	cap: number;
	fmt: Format;
	expanded: boolean;
	onExpand: () => void;
	onToggleVerified: (memberId: string) => void;
	onPullOut: (memberId: string) => void;
	onOpen: (key: string) => void;
	loadRequest: (id: string) => Promise<string | null>;
	/** The order checklist is open on this page. */
	checking: boolean;
}

function MemberFanImpl({ pile, cap, fmt, expanded, onExpand, onToggleVerified, onPullOut, onOpen, loadRequest, checking }: Props) {
	// One request's description shown in full under its summary; loaded from getRequest when the view cut it.
	const [open, setOpen] = useState<string | null>(null);
	const [full, setFull] = useState<Record<string, string | null | 'loading'>>({});
	const toggle = (m: MemberView) => {
		const next = open === m.id ? null : m.id;
		setOpen(next);
		if (next && full[m.id] === undefined && isCut(m.description)) {
			setFull((f) => ({ ...f, [m.id]: 'loading' }));
			void loadRequest(m.id).then((text) => setFull((f) => ({ ...f, [m.id]: text })));
		}
	};
	const [hot, setHot] = useState<string | null>(null);
	const wide = useWide();
	const items = pile.members;
	const n = items.length;
	const limit = expanded ? n : n <= cap ? n : cap - 1;
	const shown = items.slice(0, limit);
	const rest = items.slice(limit);
	const rows = shown.length + (rest.length ? 1 : 0);

	// Row centres, measured so curves meet rows that wrapped onto two lines. Measured before paint.
	const listRef = useRef<HTMLUListElement>(null);
	const [geo, setGeo] = useState<{ centers: number[]; height: number }>({ centers: [], height: rows * ROW_H });
	useLayoutEffect(() => {
		const ul = listRef.current;
		if (!ul) return;
		const measure = () => {
			const lis = Array.from(ul.children) as HTMLElement[];
			setGeo({ centers: lis.map((li) => li.offsetTop + li.offsetHeight / 2), height: ul.offsetHeight });
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(ul);
		return () => ro.disconnect();
	}, [rows, pile]);

	const restWaiting = rest.filter((m) => m.state !== 'verified').length;
	const restVerified = rest.length - restWaiting;

	return (
		<Box xcss={wrapStyles}>
			<Box style={{ paddingBlockStart: HEAD_H }}>
				<Fan items={items} shownCount={shown.length} rows={rows} height={geo.height} centers={geo.centers} width={wide ? FAN_W_WIDE : FAN_W} />
			</Box>
			<Box xcss={xcss({ minWidth: '0' })}>
				<Box xcss={headStyles} aria-hidden="true">
					<Text size="small" weight="semibold" color="color.text.subtle">Key</Text>
					<Text size="small" weight="semibold" color="color.text.subtle">Summary</Text>
					<Text size="small" weight="semibold" color="color.text.subtle">Client</Text>
					<Text size="small" weight="semibold" color="color.text.subtle">Lang</Text>
					<Box xcss={filedCell}>
						<Text size="small" weight="semibold" color="color.text.subtle">Filed</Text>
					</Box>
					<Text size="small" weight="semibold" color="color.text.subtle">State</Text>
					<span />
				</Box>
				<Box as="ul" ref={listRef} aria-label={`${plural(n, 'request')} in this pile, newest first`} xcss={listStyles}>
					{shown.map((m) => (
						<Row
							key={m.id}
							m={m}
							pile={pile}
							fmt={fmt}
							hot={hot === m.id}
							onHot={setHot}
							onToggleVerified={onToggleVerified}
							onPullOut={onPullOut}
							onOpen={onOpen}
							checking={checking}
							isOpen={open === m.id}
							onToggle={toggle}
							text={full[m.id]}
						/>
					))}
					{rest.length > 0 && (
						<Box as="li" xcss={moreStyles}>
							<Pressable xcss={linkButton} onClick={onExpand}>
								Show {rest.length} more
							</Pressable>
							<Text color="color.text.subtlest">
								{[restWaiting ? `${restWaiting} waiting` : '', restVerified ? `${restVerified} verified` : ''].filter(Boolean).join(', ')}
							</Text>
						</Box>
					)}
				</Box>
			</Box>
		</Box>
	);
}

function stateText(m: MemberView, pile: PileView): string {
	if (m.state === 'proposed') return 'proposed';
	if (m.state === 'verified') return 'order moving';
	if (pile.state === 'verifying') return 'order waiting';
	return m.told ? 'received an update, waiting' : 'not told';
}

function stateCell(m: MemberView, pile: PileView, onToggle: (id: string) => void, checking: boolean) {
	if (m.state === 'proposed') return <Text color="color.text.subtlest">Proposed</Text>;
	if (pile.state === 'verifying' || (checking && pile.state === 'update_sent')) {
		return (
			<Checkbox
				isChecked={m.state === 'verified'}
				onChange={() => onToggle(m.id)}
				label={m.state === 'verified' ? 'Moving' : 'Waiting'}
				aria-label={`${m.id}: order moving`}
			/>
		);
	}
	if (m.state === 'verified') return <Lozenge appearance="success">Verified</Lozenge>;
	return <Text color="color.text.subtle">{m.told ? 'Updated, waiting' : 'Not told'}</Text>;
}

const Row = memo(function Row({
	m,
	pile,
	fmt,
	hot,
	onHot,
	onToggleVerified,
	onPullOut,
	onOpen,
	isOpen,
	onToggle,
	text,
	checking,
}: {
	m: MemberView;
	pile: PileView;
	fmt: Format;
	hot: boolean;
	onHot: (id: string | null) => void;
	onToggleVerified: (id: string) => void;
	onPullOut: (id: string) => void;
	onOpen: (key: string) => void;
	isOpen: boolean;
	checking: boolean;
	onToggle: (m: MemberView) => void;
	text: string | null | 'loading' | undefined;
}) {
	const body = text === 'loading' ? null : (text ?? m.description);
	return (
		<Box
			as="li"
			xcss={rowStyles}
			tabIndex={0}
			data-member-id={m.id}
			aria-label={`${m.id}, ${m.summary}, ${m.requester.org}, ${m.lang}, filed ${fmt.dayTime(m.at)}, ${stateText(m, pile)}`}
			onMouseEnter={() => onHot(m.id)}
			onMouseLeave={() => onHot(null)}
			onFocus={() => onHot(m.id)}
			onBlur={(e: React.FocusEvent<HTMLElement>) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHot(null);
			}}
		>
			<Pressable xcss={keyLink} onClick={() => onOpen(m.id)} aria-label={`Open ${m.id} in Jira`}>
				{m.id}
			</Pressable>
			<Box xcss={cell}>
				<Pressable xcss={summaryButton} onClick={() => onToggle(m)} aria-expanded={isOpen} aria-label={`${m.summary}. ${isOpen ? 'Hide' : 'Show'} the request text`}>
					<Text>{m.summary}</Text>
				</Pressable>
				{isOpen && (
					<Box xcss={descStyles} data-desc-for={m.id}>
						{text === 'loading' ? (
							<Text size="small" color="color.text.subtlest">
								Loading the full text
							</Text>
						) : body ? (
							<Text size="small" color="color.text.subtle">
								{body}
							</Text>
						) : (
							<Text size="small" color="color.text.subtlest">
								No text: open {m.id} in Jira to read it.
							</Text>
						)}
					</Box>
				)}
			</Box>
			<Box xcss={cell}>
				<Text size="small" color="color.text.subtle">
					{m.requester.org}
				</Text>
			</Box>
			<Text size="small" weight="semibold" color="color.text.subtlest">{m.lang}</Text>
			<Box xcss={filedCell}>
				<Text size="small" color="color.text.subtlest">{fmt.weekdayTime(m.at)}</Text>
			</Box>
			<Box xcss={cell}>{stateCell(m, pile, onToggleVerified, checking)}</Box>
			<Box style={{ opacity: hot || pile.state === 'forming' ? 1 : 0, transition: `opacity ${token('motion.duration.short')} ${token('motion.easing.out.practical')}` }}>
				<IconButton
					icon={CrossIcon}
					label={`Pull ${m.id} out of this pile (x)`}
					appearance="subtle"
					spacing="compact"
					onClick={() => onPullOut(m.id)}
					onFocus={() => onHot(m.id)}
				/>
			</Box>
		</Box>
	);
});

/**
 * The stack: one sliver per request, newest on top. Each sliver fans out
 * to its row; requests past the cap fan into the "Show more" row.
 */
const Fan = memo(function Fan({
	items,
	shownCount,
	rows,
	height,
	centers,
	width,
}: {
	items: MemberView[];
	shownCount: number;
	rows: number;
	height: number;
	centers: number[];
	width: number;
}) {
	const n = items.length;
	const W = STACK_W;
	const reach = width - W - 2;
	const step = Math.min(7, Math.max(2.5, (height - 8) / Math.max(1, n)));
	const sh = Math.max(1.5, step - 2);
	const total = n * step - (step - sh);
	const top = Math.max(0, (height - total) / 2);

	return (
		<svg width={width} height={height} role="img" aria-label={`Stack of ${plural(n, 'request')} fanned into rows`} style={{ display: 'block', overflow: 'visible' }}>
			{items.map((m, i) => {
				const sy = top + i * step + sh / 2;
				const row = i < shownCount ? i : rows - 1;
				const ty = centers[row] ?? row * ROW_H + ROW_H / 2;
				return (
					<path
						key={`c${m.id}`}
						d={`M${W + 2},${sy.toFixed(1)} C${(W + 2 + reach * 0.6).toFixed(1)},${sy.toFixed(1)} ${(W + 2 + reach * 0.4).toFixed(1)},${ty} ${width},${ty}`}
						fill="none"
						stroke={memberInk(m.state)}
						strokeOpacity={0.45}
						strokeWidth={1}
						style={{ transition: `stroke ${token('motion.duration.medium')} ${token('motion.easing.out.practical')}` }}
					/>
				);
			})}
			{items.map((m, i) => {
				const y = top + i * step;
				const dx = (jitter(m.id) - 0.5) * 8;
				const dw = jitter(`${m.id}w`) * 14;
				return (
					<rect
						key={`s${m.id}`}
						x={4 + dx}
						y={y}
						width={W - 8 - dw}
						height={sh}
						rx={1.5}
						fill={memberInk(m.state)}
						style={{ transition: `fill ${token('motion.duration.medium')} ${token('motion.easing.out.practical')}` }}
					/>
				);
			})}
		</svg>
	);
});

export const MemberFan = memo(MemberFanImpl);
