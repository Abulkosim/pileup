import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, media, xcss } from '@atlaskit/primitives';
import Skeleton from '@atlaskit/skeleton';
import { token } from '@atlaskit/tokens';
import VisuallyHidden from '@atlaskit/visually-hidden';

import { useWide } from '../lib/useWide';
import { AXIS_H, LABEL_COLS, LABEL_COLS_WIDE, laneHeight } from './ArrivalsStrip';

const page = xcss({ paddingInline: 'space.300', paddingBlockStart: 'space.200', maxWidth: '1600px' });
const titleRow = xcss({ display: 'flex', alignItems: 'baseline', gap: 'space.200', minHeight: '32px' });
const lanes = xcss({
	display: 'grid',
	gridTemplateColumns: LABEL_COLS,
	columnGap: 'space.200',
	paddingBlockStart: 'space.200',
	[media.above.lg]: { gridTemplateColumns: LABEL_COLS_WIDE },
});
const lane = xcss({
	display: 'flex',
	alignItems: 'center',
	borderBlockEndWidth: 'border.width',
	borderBlockEndStyle: 'solid',
	borderBlockEndColor: 'color.border',
});
const divider = xcss({
	borderBlockStartWidth: 'border.width',
	borderBlockStartStyle: 'solid',
	borderBlockStartColor: 'color.border',
	marginBlockStart: 'space.200',
	paddingBlockStart: 'space.200',
});
const body = xcss({
	display: 'grid',
	gridTemplateColumns: 'minmax(0, 1fr) 320px',
	columnGap: 'space.300',
	marginBlockStart: 'space.200',
	[media.above.lg]: { gridTemplateColumns: 'minmax(0, 1fr) 420px', columnGap: 'space.400' },
});

// Fixed shapes, the same heights as the real lanes and rows, so nothing moves when data arrives.
const BANDS = [
	[72, 18, 6],
	[58, 32, 10],
	[42, 52, 14],
	[18, 56, 26],
	[12, 22, 8],
];

/** Skeleton lanes and rows while Pileup reads the queue. */
export function LoadingPage() {
	const LANE_H = laneHeight(useWide());
	const laneH = { height: LANE_H };
	return (
		<Box xcss={page} aria-busy="true">
			<VisuallyHidden>Reading the queue</VisuallyHidden>
			<Box xcss={titleRow}>
				<Heading size="large" as="h1">
					Pileup
				</Heading>
				<Skeleton width={360} height={16} borderRadius={token('radius.small')} isShimmering />
			</Box>
			<Box paddingBlockStart="space.200">
				<Inline spread="space-between" alignBlock="center">
					<Skeleton width={220} height={20} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width={200} height={32} borderRadius={token('radius.small')} isShimmering />
				</Inline>
			</Box>
			<Box xcss={lanes} style={{ gridTemplateRows: `${AXIS_H}px repeat(${BANDS.length + 1}, ${LANE_H}px)` }}>
				<Box />
				<Box />
				{BANDS.map(([left, width, h], i) => (
					<Box key={i} style={{ display: 'contents' }}>
						<Box xcss={lane} style={laneH}>
							<Stack space="space.100">
								<Skeleton width={`${150 + ((i * 37) % 90)}px`} height={12} borderRadius={token('radius.small')} isShimmering />
								<Skeleton width={`${110 + ((i * 23) % 40)}px`} height={12} borderRadius={token('radius.small')} isShimmering />
							</Stack>
						</Box>
						<Box xcss={lane} style={laneH}>
							<Box style={{ marginInlineStart: `${left}%`, width: `${width}%` }}>
								<Skeleton width="100%" height={h} borderRadius={token('radius.xsmall')} isShimmering />
							</Box>
						</Box>
					</Box>
				))}
				<Box xcss={lane} style={laneH}>
					<Skeleton width="50%" height={12} borderRadius={token('radius.small')} isShimmering />
				</Box>
				<Box xcss={lane} style={laneH}>
					<Skeleton width="100%" height={10} borderRadius={token('radius.xsmall')} isShimmering />
				</Box>
			</Box>
			<Box xcss={divider}>
				<Stack space="space.150">
					<Skeleton width={420} height={24} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width="70%" height={14} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width="55%" height={14} borderRadius={token('radius.small')} isShimmering />
				</Stack>
				<Box xcss={body}>
					<Stack space="space.100">
						{Array.from({ length: 8 }, (_, i) => (
							<Skeleton key={i} width="100%" height={24} borderRadius={token('radius.small')} isShimmering />
						))}
					</Stack>
					<Stack space="space.150">
						<Skeleton width="50%" height={16} borderRadius={token('radius.small')} isShimmering />
						<Skeleton width="100%" height={160} borderRadius={token('radius.medium')} isShimmering />
						<Skeleton width={180} height={32} borderRadius={token('radius.small')} isShimmering />
					</Stack>
				</Box>
			</Box>
		</Box>
	);
}
