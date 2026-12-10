import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import UndoIcon from '@atlaskit/icon/core/undo';
import Lozenge from '@atlaskit/lozenge';
import { Box, Text, media, xcss } from '@atlaskit/primitives';
import Tooltip from '@atlaskit/tooltip';

import type { Lang, PileView } from '../data/types';
import { type Format } from '../lib/format';
import { STATE_LABEL, STATE_TONE } from '../lib/tone';
import { MemberFan } from './MemberFan';
import { UpdatePanel } from './UpdatePanel';

const headStyles = xcss({ display: 'flex', alignItems: 'center', gap: 'space.150', minHeight: '32px', minWidth: '0' });
const titleStyles = xcss({ minWidth: '0', flexShrink: 1, textWrap: 'balance' });
const noShrink = xcss({ flexShrink: 0, display: 'flex' });
const actions = xcss({ marginInlineStart: 'auto', flexShrink: 0 });

const proofStyles = xcss({
	display: 'grid',
	gridTemplateColumns: '96px minmax(0, 1fr)',
	columnGap: 'space.150',
	rowGap: 'space.050',
	alignItems: 'baseline',
	marginBlockStart: 'space.100',
	marginBlockEnd: 'space.0',
});
const ddStyles = xcss({ margin: 'space.0', minWidth: '0' });
// Each fact is its own short item: a small title, the value, then how many requests support it.
const itemsStyles = xcss({
	display: 'flex',
	flexWrap: 'wrap',
	columnGap: 'space.250',
	rowGap: 'space.025',
	listStyle: 'none',
	margin: 'space.0',
	padding: 'space.0',
});
const itemStyles = xcss({ display: 'inline-flex', alignItems: 'baseline', gap: 'space.075', whiteSpace: 'nowrap' });
// A customer's pasted error, set apart as raw text.
const quoteStyles = xcss({
	font: 'font.code',
	color: 'color.text',
	backgroundColor: 'color.background.neutral',
	borderRadius: 'radius.small',
	paddingInline: 'space.050',
});
const detailStyles = xcss({ borderRadius: 'radius.small', ':focus-visible': { outlineWidth: 'border.width.focused', outlineStyle: 'solid', outlineColor: 'color.border.focused' } });
const dtStyles = xcss({ margin: 'space.0' });

const bodyStyles = xcss({
	display: 'grid',
	gridTemplateColumns: 'minmax(0, 1fr) 320px',
	columnGap: 'space.300',
	marginBlockStart: 'space.150',
	alignItems: 'start',
	[media.above.lg]: { gridTemplateColumns: 'minmax(0, 1fr) 420px', columnGap: 'space.400', marginBlockStart: 'space.200' },
});

interface Props {
	pile: PileView;
	fmt: Format;
	cap: number;
	expanded: boolean;
	onExpand: () => void;
	onFold: () => void;
	onUnfold: () => void;
	onSend: (bodies: Partial<Record<Lang, string>>) => void;
	sending: boolean;
	onStartVerifying: () => void;
	onClear: () => void;
	onToggleVerified: (id: string) => void;
	onPullOut: (id: string) => void;
	onOpen: (key: string) => void;
	draft: Partial<Record<Lang, string>> | undefined;
	onDraft: (key: string, bodies: Partial<Record<Lang, string>>) => void;
}

export function PileDetail(p: Props) {
	const { pile, fmt } = p;
	const ids = new Set(pile.members.map((m) => m.id));
	const n = pile.members.length;
	// A quote from a request that was pulled out no longer speaks for the pile.
	const facts = pile.why.filter((w) => !w.quote || ids.has(w.quote.requestId));
	const span = spanText(pile, fmt);
	const b = pile.blast;

	return (
		<Box as="section" aria-labelledby="pile-title">
			<Box xcss={headStyles}>
				<Box xcss={titleStyles}>
					<Heading size="medium" as="h2" id="pile-title">
						{pile.headline}
					</Heading>
				</Box>
				<Box xcss={noShrink}>
					<Lozenge appearance={STATE_TONE[pile.state]}>{STATE_LABEL[pile.state]}</Lozenge>
				</Box>
				{pile.state === 'incident' && (
					<Box xcss={[actions, noShrink]}>
						<Button appearance="subtle" iconBefore={UndoIcon} onClick={p.onUnfold}>
							Unfold
						</Button>
					</Box>
				)}
			</Box>

			<Box as="dl" xcss={proofStyles}>
				<Box as="dt" xcss={dtStyles}>
					<Text color="color.text.subtlest">Why</Text>
				</Box>
				<Box as="dd" xcss={ddStyles}>
					<Box as="ul" xcss={itemsStyles} aria-label="Why these requests belong together">
						{facts.map((w, i) => (
							<Box as="li" key={i} xcss={itemStyles}>
								<Text size="small" color="color.text.subtlest">
									{w.title}
								</Text>
								{w.quote ? (
									<>
										<Box as="span" xcss={quoteStyles}>
											«&nbsp;{w.quote.text}&nbsp;»
										</Box>
										<Text size="small" color="color.text.subtle">
											{w.quote.requestId}
										</Text>
									</>
								) : (
									<>
										<Text weight="semibold">{w.label}</Text>
										<Text size="small" color="color.text.subtle">
											{w.matches.filter((id) => ids.has(id)).length} of {n}
										</Text>
									</>
								)}
							</Box>
						))}
					</Box>
				</Box>
				<Box as="dt" xcss={dtStyles}>
					<Text color="color.text.subtlest">Blast radius</Text>
				</Box>
				<Box as="dd" xcss={ddStyles}>
					<Box as="ul" xcss={itemsStyles} aria-label="Blast radius">
						<Stat title="Requests" value={String(b.requests)} note={span} />
						<Stat title="Requesters" value={String(b.requesters)} />
						<Stat title="Clients" value={String(b.clients.length)} detail={b.clients.join(', ')} />
						<Stat title="Sites" value={String(b.sites.length)} detail={b.sites.join(', ')} />
						<Stat title="Orders named" value={String(b.orders.length)} detail={b.orders.join(', ')} />
					</Box>
				</Box>
			</Box>

			<Box xcss={bodyStyles}>
				<MemberFan
					pile={pile}
					cap={p.cap}
					fmt={fmt}
					expanded={p.expanded}
					onExpand={p.onExpand}
					onToggleVerified={p.onToggleVerified}
					onPullOut={p.onPullOut}
					onOpen={p.onOpen}
				/>
				<UpdatePanel
					key={`${pile.id}:${pile.state}`}
					pile={pile}
					fmt={fmt}
					onFold={p.onFold}
					onSend={p.onSend}
					sending={p.sending}
					draft={p.draft}
					onDraft={p.onDraft}
					onStartVerifying={p.onStartVerifying}
					onClear={p.onClear}
				/>
			</Box>
		</Box>
	);
}

/** One blast-radius number. Names behind a count are a tooltip away, so the line never truncates. */
function Stat({ title, value, note, detail }: { title: string; value: string; note?: string; detail?: string }) {
	const body = (
		<>
			<Text size="small" color="color.text.subtlest">
				{title}
			</Text>
			<Text weight="semibold">{value}</Text>
			{note && (
				<Text size="small" color="color.text.subtle">
					{note}
				</Text>
			)}
		</>
	);
	return (
		<Box as="li" xcss={itemStyles}>
			{detail ? (
				<Tooltip content={detail} position="bottom-start">
					{(tp) => (
						<Box as="span" xcss={[itemStyles, detailStyles]} {...tp} tabIndex={0} aria-label={`${title} ${value}: ${detail}`}>
							{body}
						</Box>
					)}
				</Tooltip>
			) : (
				body
			)}
		</Box>
	);
}

/** "over 3 days" or "in 7 h". */
function spanText(pile: PileView, fmt: Format): string {
	const ats = pile.members.map((m) => Date.parse(m.at));
	if (ats.length < 2) return ats.length ? fmt.day(new Date(ats[0]).toISOString()) : '';
	const h = (Math.max(...ats) - Math.min(...ats)) / 3600e3;
	return h < 36 ? `in ${Math.max(1, Math.round(h))} h` : `over ${Math.round(h / 24)} days`;
}
