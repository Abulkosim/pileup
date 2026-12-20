import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import UndoIcon from '@atlaskit/icon/core/undo';
import Lozenge from '@atlaskit/lozenge';
import { Box, Stack, Text, media, xcss } from '@atlaskit/primitives';
import Tooltip from '@atlaskit/tooltip';

import type { Lang, PileView } from '../data/types';
import { duration, sumCounts, untoldPeople, type Format } from '../lib/format';
import { STATE_LABEL, STATE_TONE } from '../lib/tone';
import type { PendingProposalView } from '../data/source';
import { MemberFan } from './MemberFan';
import { ProposalNote } from './ProposalNote';
import type { SendProgress } from './UpdatePanel';
import { UpdatePanel } from './UpdatePanel';
import { WhyItems } from './WhyItems';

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
	/** The view's "now" (ISO), for how long people have waited. */
	now: string;
	cap: number;
	expanded: boolean;
	onExpand: () => void;
	onFold: () => void;
	onUnfold: () => void;
	onSend: (bodies: Partial<Record<Lang, string>>) => void;
	sending: boolean;
	pendingDeadline?: number;
	onCancelSend: () => void;
	onSendNow: () => void;
	onRetrySend: () => void;
	sendRefusal?: string;
	recounting: boolean;
	checking: boolean;
	progress?: SendProgress;
	onStartVerifying: () => void;
	onClear: () => void;
	onToggleVerified: (id: string) => void;
	onPullOut: (id: string) => void;
	onOpen: (key: string) => void;
	proposals: PendingProposalView[];
	onDecide: (p: PendingProposalView, accept: boolean) => void;
	/** Request key to a short label, for proposals naming requests outside this pile. */
	name: (id: string) => string;
	pileName: (id: string) => string;
	/** The server's last refusal to clear this pile, shown where Clear is. */
	clearRefusal?: string;
	/** Load a request's full description (the queue view cuts long ones). */
	loadRequest: (id: string) => Promise<string | null>;
	draft: Partial<Record<Lang, string>> | undefined;
	onDraft: (key: string, bodies: Partial<Record<Lang, string>>) => void;
}

export function PileDetail(p: Props) {
	const { pile, fmt } = p;
	const span = spanText(pile, fmt);
	const b = pile.blast;
	const waiting = waitingText(pile, Date.parse(p.now));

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
					<WhyItems pile={pile} />
				</Box>
				<Box as="dt" xcss={dtStyles}>
					<Text color="color.text.subtlest">Blast radius</Text>
				</Box>
				<Box as="dd" xcss={ddStyles}>
					<Box as="ul" xcss={itemsStyles} aria-label="Blast radius">
						<Stat title="Requests" value={String(b.requests)} note={span} />
						<Stat title="Requesters" value={String(b.requesters)} note={waiting} tone={waiting ? 'danger' : undefined} />
						<Stat title="Clients" value={String(b.clients.length)} detail={b.clients.join(', ')} />
						<Stat title="Sites" value={String(b.sites.length)} detail={b.sites.join(', ')} />
						<Stat title="Orders named" value={String(b.orders.length)} detail={b.orders.join(', ')} />
					</Box>
				</Box>
			</Box>

			{p.proposals.length > 0 && (
				<Box paddingBlockStart="space.150">
					<Stack space="space.100">
						{p.proposals.map((x) => (
							<ProposalNote key={x.id} p={x} pile={pile} name={p.name} pileName={p.pileName} onDecide={p.onDecide} />
						))}
					</Stack>
				</Box>
			)}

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
					loadRequest={p.loadRequest}
					checking={p.checking}
				/>
				<UpdatePanel
					key={`${pile.id}:${pile.state}`}
					pile={pile}
					fmt={fmt}
					onFold={p.onFold}
					onSend={p.onSend}
					sending={p.sending}
					pendingDeadline={p.pendingDeadline}
					onCancelSend={p.onCancelSend}
					onSendNow={p.onSendNow}
					onRetrySend={p.onRetrySend}
					sendRefusal={p.sendRefusal}
					recounting={p.recounting}
					checking={p.checking}
					progress={p.progress}
					clearRefusal={p.clearRefusal}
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
function Stat({ title, value, note, detail, tone }: { title: string; value: string; note?: string; detail?: string; tone?: 'danger' }) {
	const body = (
		<>
			<Text size="small" color="color.text.subtlest">
				{title}
			</Text>
			<Text weight="semibold">{value}</Text>
			{note && (
				<Text size="small" color={tone === 'danger' ? 'color.text.danger' : 'color.text.subtle'}>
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

/**
 * "7 not told, longest waiting 3 days": the requesters who have heard nothing and how long the longest of them has
 * waited. Once folded, the count is the server's recipient count (the one Send uses); before, every requester.
 */
function waitingText(pile: PileView, now: number): string | undefined {
	const { people, oldest } = untoldPeople([pile]);
	const n = pile.state === 'forming' ? people : sumCounts(pile.untold);
	if (!n || !oldest) return undefined;
	return `${n} not told, longest waiting ${duration(now - Date.parse(oldest), true)}`;
}
