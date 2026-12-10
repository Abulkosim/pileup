import { Box, Text, xcss } from '@atlaskit/primitives';

import type { PileView } from '../data/types';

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
	whiteSpace: 'normal',
});

/** Why the requests belong together. Counts are of requests still in the pile, so they stay true after a pull-out. */
export function WhyItems({ pile }: { pile: PileView }) {
	const ids = new Set(pile.members.map((m) => m.id));
	const n = pile.members.length;
	// A quote from a request that was pulled out no longer speaks for the pile.
	const facts = pile.why.filter((w) => !w.quote || ids.has(w.quote.requestId));
	return (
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
	);
}
