import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Stack, Text, xcss } from '@atlaskit/primitives';

import type { QueueView } from '../data/types';
import { plural, type Format } from '../lib/format';
import type { DemoLoad } from '../lib/useDemoLoad';
import { DemoError, DemoProgress } from './DemoProgress';

const wrap = xcss({ maxWidth: '760px', textWrap: 'pretty' });
const offerStyles = xcss({
	maxWidth: '640px',
	padding: 'space.300',
	borderRadius: 'radius.large',
	borderWidth: 'border.width',
	borderStyle: 'solid',
	borderColor: 'color.border',
	backgroundColor: 'elevation.surface.raised',
	boxShadow: 'elevation.shadow.raised',
	textWrap: 'pretty',
});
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

const stepsStyles = xcss({
	listStyle: 'none',
	margin: 'space.0',
	padding: 'space.0',
	paddingBlockStart: 'space.200',
	borderBlockStartWidth: 'border.width',
	borderBlockStartStyle: 'solid',
	borderBlockStartColor: 'color.border',
	display: 'flex',
	flexDirection: 'column',
	gap: 'space.100',
});
const stepStyles = xcss({ display: 'flex', alignItems: 'baseline', gap: 'space.100' });
const stepNumber = xcss({
	flexShrink: 0,
	width: '20px',
	height: '20px',
	display: 'flex',
	alignItems: 'center',
	justifyContent: 'center',
	borderRadius: 'radius.full',
	backgroundColor: 'color.background.neutral',
});

/** What the demo shows, in the order an agent meets it. */
const STEPS: [string, string][] = [
	['Piles form by cause.', 'Requests about one carrier, error or system pile up, and each pile says why.'],
	['One update reaches everyone.', 'Fold a pile into one incident and tell every requester in their own language.'],
	['Nothing closes on a guess.', 'A pile clears only when each order is confirmed moving.'],
];

const HOW_PILES_FORM =
	'A pile forms when two or more requests point at one cause: the same carrier, error, country or system, close in time. Every pile says why, and nothing is merged until a lead folds it.';

/**
 * No piles. On an empty project, offer the demo load (unless the server says the project holds other requests);
 * while it runs, show its progress; otherwise say what Pileup read and show the latest one-offs.
 */
export function EmptyPiles({ queue, fmt, demo }: { queue: QueueView; fmt: Format; demo?: DemoLoad }) {
	const st = demo?.status;
	const nothingRead = queue.readCount === 0 && queue.oneOffs.length === 0;

	if (demo && st && (demo.working || demo.error) && st.state !== 'done') {
		return (
			<Box xcss={offerStyles} data-state="demo-loading">
				<Stack space="space.200">
					<Heading size="medium" as="h2">
						Loading the demo
					</Heading>
					{demo.error ? <DemoError demo={demo} /> : <DemoProgress demo={demo} />}
					<Text as="p" color="color.text.subtle">
						Piles appear here as Pileup reads the new requests. Keep this page open: it adds the next batch about every{' '}
						{plural(demo.everySeconds, 'second')}, and picks up where it stopped if you come back.
					</Text>
				</Stack>
			</Box>
		);
	}

	if (demo && st && st.state === 'done' && nothingRead) {
		return (
			<Box xcss={offerStyles} data-state="demo-reading" role="status">
				<Stack space="space.150">
					<Heading size="medium" as="h2">
						Demo requests created
					</Heading>
					<Text as="p">
						All {st.total} are in this project. Pileup is reading them now; piles appear here within a few minutes, and this page refreshes
						itself.
					</Text>
				</Stack>
			</Box>
		);
	}

	if (nothingRead) {
		const offer = !!st && st.state === 'none' && !st.blocked;
		return (
			<Box xcss={offer ? offerStyles : wrap} data-state={offer ? 'demo-offer' : 'no-requests'}>
				<Stack space="space.200">
					<Heading size="medium" as="h2">
						No requests here yet
					</Heading>
					{offer ? (
						<>
							<Text as="p">
								Load {st.total} invented requests from a logistics service desk (carriers, warehouses, online shops), written over 9 days in
								French, English and Spanish. They are created in this project as you, and piles form here over a few minutes.
							</Text>
							<Box>
								<Button appearance="primary" onClick={demo?.start}>
									Load demo requests
								</Button>
							</Box>
						</>
					) : (
						<Text as="p">Pileup reads the requests in this project as they arrive, and groups those that share a cause.</Text>
					)}
					{offer ? (
						<Box as="ol" xcss={stepsStyles} aria-label="What you will see">
							{STEPS.map(([title, text], i) => (
								<Box as="li" key={title} xcss={stepStyles}>
									<Box xcss={stepNumber} aria-hidden="true">
										<Text size="small" weight="semibold" color="color.text.subtle">
											{i + 1}
										</Text>
									</Box>
									<Text size="small" color="color.text.subtle">
										<Text size="small" weight="semibold">
											{title}
										</Text>{' '}
										{text}
									</Text>
								</Box>
							))}
						</Box>
					) : (
						<Text as="p" size="small" color="color.text.subtle">
							{HOW_PILES_FORM}
						</Text>
					)}
				</Stack>
			</Box>
		);
	}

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
					{HOW_PILES_FORM}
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
								<Text color="color.text.subtle">{o.org}</Text>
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
