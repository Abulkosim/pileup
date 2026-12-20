import { memo, useMemo } from 'react';

import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Pressable, Text, media, xcss } from '@atlaskit/primitives';
import { token } from '@atlaskit/tokens';
import VisuallyHidden from '@atlaskit/visually-hidden';

import type { PileView, QueueView } from '../data/types';
import { duration, plural, untoldPeople, type Format } from '../lib/format';
import { FORMING_FILL, INK, QUIET_OPACITY, STATE_LABEL, STATE_TONE, pileInk } from '../lib/tone';
import { useElementWidth } from '../lib/useElementWidth';
import { useWide } from '../lib/useWide';

export type WindowId = '72h' | '7d' | 'all';

export const AXIS_H = 24;
/** Lane height: fixed per breakpoint so nothing reflows when data arrives. */
export const laneHeight = (wide: boolean) => (wide ? 48 : 46);
const BAND_MAX = 30;
const HOUR = 3600e3;
/** Room the "Now 15:00" label needs at the right edge, in px. */
const NOW_LABEL_W = 148;

/** Window bounds. Never earlier than the day Pileup started reading: there is nothing before it. */
export function windowBounds(q: Pick<QueueView, 'now' | 'readSince'>, w: WindowId, fmt: Format) {
	const end = Date.parse(q.now);
	const read = Date.parse(q.readSince);
	const readDay = fmt.midnights(read - 24 * HOUR, read).at(-1) ?? read;
	const asked = w === '72h' ? end - 72 * HOUR : w === '7d' ? end - 168 * HOUR : readDay;
	const start = Math.max(asked, readDay);
	return { start, end, read, clamped: asked < readDay };
}

export const LABEL_COLS = '256px minmax(0, 1fr)';
export const LABEL_COLS_WIDE = '300px minmax(0, 1fr)';

const gridStyles = xcss({
	display: 'grid',
	position: 'relative',
	gridTemplateColumns: LABEL_COLS,
	columnGap: 'space.200',
	[media.above.lg]: { gridTemplateColumns: LABEL_COLS_WIDE },
});

const laneStyles = xcss({
	gridColumn: '1 / -1',
	display: 'grid',
	gridTemplateColumns: LABEL_COLS,
	columnGap: 'space.200',
	alignItems: 'center',
	paddingInline: 'space.100',
	marginInline: 'space.negative.100',
	borderRadius: 'radius.small',
	borderWidth: 'border.width',
	borderStyle: 'solid',
	backgroundColor: 'color.background.neutral.subtle',
	textAlign: 'start',
	':hover': { backgroundColor: 'color.background.neutral.subtle.hovered' },
	':active': { backgroundColor: 'color.background.neutral.subtle.pressed' },
	[media.above.lg]: { gridTemplateColumns: LABEL_COLS_WIDE },
});
// Every lane keeps a 1px border so selecting one never shifts anything; quiet lanes show only the divider below.
const laneQuiet = xcss({ borderInlineColor: 'transparent', borderBlockStartColor: 'transparent', borderBlockEndColor: 'color.border' });
const laneSelected = xcss({
	backgroundColor: 'color.background.selected',
	borderInlineColor: 'color.border.selected',
	borderBlockStartColor: 'color.border.selected',
	borderBlockEndColor: 'color.border.selected',
	':hover': { backgroundColor: 'color.background.selected.hovered' },
	':active': { backgroundColor: 'color.background.selected.pressed' },
});
const oneOffLane = xcss({ cursor: 'default', ':hover': { backgroundColor: 'color.background.neutral.subtle' } });

const labelStyles = xcss({ display: 'flex', flexDirection: 'column', gap: 'space.025', minWidth: '0' });
const tabular = xcss({ fontVariantNumeric: 'tabular-nums' });
const noShrink = xcss({ flexShrink: 0, display: 'flex' });
const lineOne = xcss({ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 'space.100', minWidth: '0' });
// No ellipsis anywhere: headlines are capped at the source (HEADLINE_MAX) and lane facts are short, so they fit whole.
const whole = xcss({ whiteSpace: 'nowrap', minWidth: '0', fontVariantNumeric: 'tabular-nums' });

/** "6 min ago", "5 h ago", "2 d ago": short enough that a lane never truncates it. */
const age = (ms: number) => `${duration(ms)} ago`;

export interface LaneFact {
	text: string;
	long: string;
	danger?: boolean;
	/** Said to screen readers only: the lane has no room to show it. */
	hidden?: boolean;
}

/**
 * What a lead needs from a lane without opening it, at most two facts so the lane never truncates:
 * who has heard nothing and how long the longest of them has waited ("7 not told · waiting 3 d"), or else how many
 * orders are verified and whether it still grows.
 */
export function laneFacts(p: PileView, now: number, fmt: Format): LaneFact[] {
	const out: LaneFact[] = [];
	const untold = Object.values(p.untold).reduce<number>((a, b) => a + (b ?? 0), 0);
	const { oldest } = untoldPeople([p]);
	const newest = p.state !== 'cleared' ? age(now - Date.parse(p.last)) : null;
	if (untold > 0 && p.state !== 'forming') {
		out.push({ text: `${untold} not told`, long: `${plural(untold, 'requester')} not told`, danger: true });
		if (oldest) {
			out.push({ text: `waiting ${duration(now - Date.parse(oldest))}`, long: `the longest waiting ${duration(now - Date.parse(oldest), true)}` });
			if (newest) out.push({ text: newest, long: `newest request ${newest}`, hidden: true });
			return out;
		}
	} else if (p.state === 'verifying') out.push({ text: `${p.verified} verified`, long: `${p.verified} orders verified` });
	if (newest) out.push({ text: newest, long: `newest request ${newest}` });
	else out.push({ text: fmt.day(p.last), long: `last request ${fmt.day(p.last)}` });
	return out;
}

const plotStyles = xcss({
	gridColumn: '2',
	gridRow: '1 / -1',
	position: 'relative',
	pointerEvents: 'none',
	zIndex: 'card',
});

interface Props {
	queue: QueueView;
	piles: PileView[];
	oneOffAts: string[];
	selectedId: string | null;
	onSelect: (id: string) => void;
	win: WindowId;
	fmt: Format;
}

function ArrivalsStripImpl({ queue, piles, oneOffAts, selectedId, onSelect, win, fmt }: Props) {
	const [plotRef, plotW] = useElementWidth<HTMLDivElement>();
	const LANE_H = laneHeight(useWide());
	const { start, end, read } = windowBounds(queue, win, fmt);
	const span = end - start;
	const pct = (ms: number) => ((Math.min(Math.max(ms, start), end) - start) / span) * 100;
	const x = (ms: number) => `${pct(ms).toFixed(3)}%`;
	const maxN = Math.max(1, ...piles.map((p) => p.blast.requests));
	const k = BAND_MAX / maxN;
	const rows = piles.length + 1;
	const height = AXIS_H + rows * LANE_H;
	const lanesTop = AXIS_H;
	const lanesH = rows * LANE_H;

	const midnights = useMemo(() => fmt.midnights(start, end), [fmt, start, end]);
	const noons = useMemo(() => (win === '72h' ? fmt.noons(start, end).filter((t) => t > start && t < end) : []), [win, fmt, start, end]);
	// A tick label is drawn only when it has room before the next label and before "Now".
	const fits = (ms: number, labelW: number) => plotW > 0 && ((end - ms) / span) * plotW > NOW_LABEL_W + labelW;

	return (
		<Box xcss={gridStyles} style={{ gridTemplateRows: `${AXIS_H}px repeat(${rows}, ${LANE_H}px)` }}>
			{piles.map((p, i) => {
				const selected = p.id === selectedId;
				return (
					<Pressable
						key={p.id}
						xcss={[laneStyles, selected ? laneSelected : laneQuiet]}
						style={{ gridRow: i + 2, height: LANE_H }}
						onClick={() => onSelect(p.id)}
						data-pile-id={p.id}
						aria-current={selected ? 'true' : undefined}
						aria-label={`${p.headline}: ${STATE_LABEL[p.state]}, ${plural(p.blast.requests, 'request')}, ${laneFacts(p, end, fmt).map((f) => f.long).join(', ')}, first ${fmt.dayTime(p.first)}`}
					>
						<Box xcss={labelStyles}>
							<Box xcss={lineOne}>
								<Box xcss={whole}>
									<Text weight="semibold">{p.headline}</Text>
								</Box>
								<Box xcss={tabular}>
									<Text weight="semibold" color="color.text.subtle">
										{p.blast.requests}
									</Text>
								</Box>
							</Box>
							<Inline space="space.100" alignBlock="center">
								<Box xcss={noShrink}>
									<Lozenge appearance={STATE_TONE[p.state]}>{STATE_LABEL[p.state]}</Lozenge>
								</Box>
								<Box xcss={whole}>
									{laneFacts(p, end, fmt)
										.filter((f) => !f.hidden)
										.map((f, j) => (
											<Text key={j} size="small" color={f.danger ? 'color.text.danger' : 'color.text.subtle'} weight={f.danger ? 'semibold' : 'regular'}>
												{j > 0 ? ' · ' : ''}
												{f.text}
											</Text>
										))}
								</Box>
							</Inline>
						</Box>
					</Pressable>
				);
			})}
			<Box xcss={[laneStyles, laneQuiet, oneOffLane]} style={{ gridRow: rows + 1, height: LANE_H }}>
				<Box xcss={labelStyles}>
					<Box xcss={lineOne}>
						<Box xcss={whole}>
							<Text color="color.text.subtle">One-offs, each its own cause</Text>
						</Box>
						<Box xcss={tabular}>
							<Text weight="semibold" color="color.text.subtle">
								{oneOffAts.length}
							</Text>
						</Box>
					</Box>
					<Inline space="space.100" alignBlock="center">
						<Lozenge appearance="neutral">One-off</Lozenge>
						<Text size="small" color="color.text.subtle">
							not grouped
						</Text>
					</Inline>
				</Box>
			</Box>

			{/* The plot is drawn for eyes; screen readers get the one-off arrival times as a list instead. */}
			<VisuallyHidden>
				<ul aria-label="One-off arrivals in this window">
					{oneOffAts
						.filter((at) => {
							const t = Date.parse(at);
							return t >= start && t <= end;
						})
						.sort()
						.map((at, i) => (
							<li key={`${at}-${i}`}>{fmt.dayTime(at)}</li>
						))}
				</ul>
			</VisuallyHidden>
			<Box xcss={plotStyles} aria-hidden="true" ref={plotRef}>
				<svg width="100%" height={height} style={{ display: 'block', overflow: 'visible' }}>
					<defs>
						<pattern id="pileup-unread" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
							<line x1="0" y1="0" x2="0" y2="6" stroke={token('color.border.bold')} strokeWidth="1" />
						</pattern>
					</defs>
					{/* Before the first read nothing exists, so the gap is hatched instead of looking like a quiet week. */}
					{read > start && <rect x="0" y={lanesTop} width={x(read)} height={lanesH} fill="url(#pileup-unread)" />}

					{midnights.map((m) => (
						<g key={m}>
							<line x1={x(m)} x2={x(m)} y1={AXIS_H - 6} y2={height} stroke={token('color.border')} strokeWidth="1" shapeRendering="crispEdges" />
							{fits(m, 76) && (
								<text x={x(m)} dx="6" y={AXIS_H - 10} fill={token('color.text.subtlest')} style={{ font: token('font.body.small') }}>
									{fmt.day(new Date(m).toISOString())}
								</text>
							)}
						</g>
					))}
					{noons.map((m) =>
						fits(m, 44) ? (
							<text key={m} x={x(m)} dx="6" y={AXIS_H - 10} fill={token('color.text.subtlest')} style={{ font: token('font.body.small') }}>
								12:00
							</text>
						) : null,
					)}

					{piles.map((p, i) => (
						<Band key={p.id} pile={p} top={lanesTop + i * LANE_H} laneH={LANE_H} pct={pct} k={k} start={start} end={end} />
					))}

					{oneOffAts.map((at, i) => {
						const t = Date.parse(at);
						if (t < start || t > end) return null;
						const mid = lanesTop + piles.length * LANE_H + LANE_H / 2;
						return <line key={`${at}-${i}`} x1={x(t)} x2={x(t)} y1={mid - 7} y2={mid + 7} stroke={INK.oneOff} strokeWidth="1.5" />;
					})}

					<line x1="100%" x2="100%" y1={AXIS_H - 6} y2={height} stroke={token('color.border.bold')} strokeWidth="2" />
					<text x="100%" dx="-8" y={AXIS_H - 10} textAnchor="end" fill={token('color.text')} style={{ font: token('font.body.small'), fontWeight: token('font.weight.semibold') }}>
						Now, {fmt.day(queue.now)} {fmt.time(queue.now)}
					</text>
				</svg>
			</Box>
		</Box>
	);
}

/**
 * One pile's band: thickness steps up with every request that lands,
 * colour is the pile's state. A verifying pile splits into verified and waiting.
 */
const Band = memo(function Band({
	pile,
	top,
	laneH: LANE_H,
	pct,
	k,
	start,
	end,
}: {
	pile: PileView;
	top: number;
	laneH: number;
	pct: (ms: number) => number;
	k: number;
	start: number;
	end: number;
}) {
	const x = (ms: number) => `${pct(ms).toFixed(3)}%`;
	const w = (a: number, b: number) => `${Math.max(0, pct(b) - pct(a)).toFixed(3)}%`;
	const mid = top + LANE_H / 2;
	const ats = pile.members.map((m) => Date.parse(m.at)).sort((a, b) => a - b);
	const ink = pileInk(pile.state);
	const sent = pile.updates.map((u) => Date.parse(u.sentAt));
	const lastSent = sent.at(-1);
	const stop = pile.state === 'cleared' ? Math.max(lastSent ?? 0, ats.at(-1) ?? 0) : end;
	const splitFrom = pile.state === 'verifying' && lastSent ? lastSent : Infinity;
	const thick = (n: number) => Math.max(2, n * k);
	// A pile that stopped growing more than a day ago keeps its size but fades after its last arrival.
	const lastAt = ats.at(-1) ?? 0;
	const quiet = pile.state !== 'cleared' && end - lastAt > 24 * HOUR;
	const fade = (from: number) => (quiet && from >= lastAt ? QUIET_OPACITY : 1);
	const ease = `${token('motion.duration.medium')} ${token('motion.easing.out.practical')}`;

	const rects: React.ReactNode[] = [];
	const steps: { a: number; b: number; h: number; o: number }[] = [];
	for (let i = 0; i < ats.length; i++) {
		const a = Math.max(ats[i], start);
		const b = Math.min(i + 1 < ats.length ? ats[i + 1] : stop, splitFrom, stop);
		if (b <= start || a >= end || b <= a) continue;
		steps.push({ a, b, h: thick(i + 1), o: fade(a) });
	}
	if (pile.state === 'forming') {
		// A proposal, not yet an incident: one outlined step shape around a pale fill. Drawn in a 0–100 viewBox
		// stretched to the plot width, with a stroke that does not stretch.
		const outline = (part: typeof steps) => {
			if (!part.length) return '';
			const top = part.map((p) => `${pct(p.a).toFixed(3)},${(LANE_H / 2 - p.h / 2).toFixed(2)} ${pct(p.b).toFixed(3)},${(LANE_H / 2 - p.h / 2).toFixed(2)}`);
			const bottom = [...part].reverse().map((p) => `${pct(p.b).toFixed(3)},${(LANE_H / 2 + p.h / 2).toFixed(2)} ${pct(p.a).toFixed(3)},${(LANE_H / 2 + p.h / 2).toFixed(2)}`);
			return [...top, ...bottom].join(' ');
		};
		const loud = steps.filter((p) => p.o === 1);
		const soft = steps.filter((p) => p.o !== 1);
		rects.push(
			<svg key="forming" x="0" y={top} width="100%" height={LANE_H} viewBox={`0 0 100 ${LANE_H}`} preserveAspectRatio="none" overflow="visible">
				{[loud, soft].map((part, j) =>
					part.length ? (
						<polygon
							key={j}
							points={outline(part)}
							fill={FORMING_FILL}
							stroke={ink}
							strokeWidth="1.5"
							strokeLinejoin="miter"
							vectorEffect="non-scaling-stroke"
							opacity={j ? QUIET_OPACITY : 1}
						/>
					) : null,
				)}
			</svg>,
		);
	} else {
		for (const [i, p] of steps.entries()) rects.push(<rect key={`s${i}`} x={x(p.a)} width={w(p.a, p.b)} y={mid - p.h / 2} height={p.h} fill={ink} opacity={p.o} />);
	}
	if (splitFrom < stop && ats.length) {
		const a = Math.max(splitFrom, start);
		const total = thick(ats.length);
		const vh = total * (pile.verified / ats.length);
		rects.push(
			<rect key="wait" x={x(a)} width={w(a, stop)} y={mid - total / 2} height={total - vh} fill={INK.open} opacity={fade(a)} style={{ transition: `height ${ease}` }} />,
			<rect key="ok" x={x(a)} width={w(a, stop)} y={mid + total / 2 - vh} height={vh} fill={INK.verified} opacity={fade(a)} style={{ transition: `height ${ease}, y ${ease}` }} />,
			// A surface-coloured seam so waiting and verified differ by more than hue.
			vh > 0 && vh < total ? (
				<rect key="seam" x={x(a)} width={w(a, stop)} y={mid + total / 2 - vh - 1} height={2} fill={token('elevation.surface')} />
			) : null,
		);
	}

	return (
		<g>
			{rects}
			{ats.map((t, i) =>
				t >= start && t <= end ? <line key={`t${i}`} x1={x(t)} x2={x(t)} y1={top + LANE_H - 8} y2={top + LANE_H - 4} stroke={ink} strokeWidth="1.5" /> : null,
			)}
			{sent.map((t, i) =>
				t >= start && t <= end ? (
					<g key={`u${i}`}>
						<line x1={x(t)} x2={x(t)} y1={top + 9} y2={top + LANE_H - 6} stroke={token('color.text.subtle')} strokeWidth="1" strokeDasharray="2 2" />
						<circle cx={x(t)} cy={top + 6} r="3" fill={token('elevation.surface')} stroke={token('color.text.subtle')} strokeWidth="1.5" />
					</g>
				) : null,
			)}
		</g>
	);
});

export const ArrivalsStrip = memo(ArrivalsStripImpl);