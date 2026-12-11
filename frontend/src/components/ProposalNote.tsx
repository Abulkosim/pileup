import Button from '@atlaskit/button/new';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';

import type { PendingProposalView } from '../data/source';
import type { PileView } from '../data/types';

const noteStyles = xcss({
	borderWidth: 'border.width',
	borderStyle: 'solid',
	borderColor: 'color.border',
	borderRadius: 'radius.medium',
	paddingBlock: 'space.100',
	paddingInline: 'space.150',
	backgroundColor: 'elevation.surface',
	textWrap: 'pretty',
});

/** What the proposal would do, said from this pile's side. */
function whatItDoes(p: PendingProposalView, pile: PileView | null, name: (id: string) => string, pileName: (id: string) => string): string {
	const who = p.ticketIds.map(name).join(', ');
	if (p.op === 'merge') {
		const others = p.clusterIds.filter((c) => c !== pile?.id).map(pileName);
		return `Merge this pile with ${others.join(', ') || 'another pile'}`;
	}
	if (p.op === 'move') {
		if (pile && p.toCluster === pile.id) return `Move ${who} into this pile`;
		return `Move ${who} to ${p.toCluster ? pileName(p.toCluster) : 'another pile'}`;
	}
	if (p.op === 'split') return pile ? `Split ${who} out of this pile` : `Split ${who} out of its pile`;
	return `Start a new pile with ${who}`;
}

/**
 * A change Pileup wants but held for an agent, shown quietly on the pile it would change.
 * It names what would change, why Pileup wants it, and why it was held, then asks.
 */
export function ProposalNote({
	p,
	pile,
	name,
	pileName,
	onDecide,
}: {
	p: PendingProposalView;
	/** The pile the note sits on, or null when the proposal touches no pile on screen. */
	pile: PileView | null;
	name: (id: string) => string;
	pileName: (id: string) => string;
	onDecide: (p: PendingProposalView, accept: boolean) => void;
}) {
	return (
		<Box xcss={noteStyles} as="section" aria-label="Proposal waiting for you" data-proposal-id={p.id}>
			<Stack space="space.050">
				<Text>
					<Text size="small" weight="semibold" color="color.text.subtle">
						{p.source === 'rovo' ? 'Rovo proposes' : `Pileup proposes (pass ${p.pass})`}
					</Text>{' '}
					<Text weight="semibold">{whatItDoes(p, pile, name, pileName)}.</Text> <Text color="color.text.subtle">{p.reason}</Text>
				</Text>
				<Inline space="space.150" alignBlock="center" shouldWrap>
					{p.warnings.length > 0 && (
						<Text size="small" color="color.text.warning">
							Held for you: {p.warnings.join('; ')}
						</Text>
					)}
					<Inline space="space.050">
						<Button spacing="compact" onClick={() => onDecide(p, true)}>
							Accept
						</Button>
						<Button spacing="compact" appearance="subtle" onClick={() => onDecide(p, false)}>
							Decline
						</Button>
					</Inline>
				</Inline>
			</Stack>
		</Box>
	);
}
