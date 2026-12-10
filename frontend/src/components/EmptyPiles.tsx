import Heading from '@atlaskit/heading';
import { Box, Stack, Text, xcss } from '@atlaskit/primitives';

import type { QueueView } from '../data/types';
import { plural, type Format } from '../lib/format';

const wrap = xcss({ maxWidth: '760px', textWrap: 'pretty' });
const listStyles = xcss({ listStyle: 'none', margin: 'space.0', padding: 'space.0' });
const rowStyles = xcss({
	display: 'grid',
	gridTemplateColumns: '56px minmax(0, 1fr) 128px 28px 112px',
	columnGap: 'space.100',
	alignItems: 'center',
	minHeight: '32px',
	paddingInline: 'space.100',
	paddingBlock: 'space.050',
	borderBlockEndWidth: 'border.width',
	borderBlockEndStyle: 'solid',
	borderBlockEndColor: 'color.border',
});
const truncate = xcss({ minWidth: '0', overflowWrap: 'anywhere' });

/** No piles: say what Pileup read and what would make a pile, then show the latest one-offs. */
export function EmptyPiles({ queue, fmt }: { queue: QueueView; fmt: Format }) {
	const latest = queue.oneOffs.slice(0, 6);
	return (
		<Box xcss={wrap}>
			<Stack space="space.150">
				<Heading size="medium" as="h2">
					No piles
				</Heading>
				<Text as="p">
					Pileup read {plural(queue.oneOffs.length, 'request')} since {fmt.dayTime(queue.readSince)}. Each has its own cause, so nothing is piled and
					no one needs a shared update.
				</Text>
				<Text as="p" color="color.text.subtle">
					A pile forms when two or more requests point at one cause: the same carrier, error, country or system, close in time. Every pile says
					why, and nothing is merged until a lead folds it.
				</Text>
				<Box paddingBlockStart="space.100">
					<Heading size="xxsmall" as="h3">
						Latest one-offs
					</Heading>
				</Box>
				<Box as="ul" xcss={listStyles} aria-label="Latest one-off requests">
					{latest.map((o) => (
						<Box as="li" key={o.id} xcss={rowStyles}>
							<Text size="small" color="color.text.subtlest">
								{o.id}
							</Text>
							<Box xcss={truncate}>
								<Text>{o.summary}</Text>
							</Box>
							<Box xcss={truncate}>
								<Text color="color.text.subtle">
									{o.org}
								</Text>
							</Box>
							<Text size="small" weight="semibold" color="color.text.subtlest">
								{o.lang}
							</Text>
							<Text size="small" color="color.text.subtlest">
								{fmt.weekdayTime(o.at)}
							</Text>
						</Box>
					))}
				</Box>
			</Stack>
		</Box>
	);
}
