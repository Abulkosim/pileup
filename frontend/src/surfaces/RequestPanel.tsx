import { useEffect, useState } from 'react';

import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';
import Skeleton from '@atlaskit/skeleton';
import { token } from '@atlaskit/tokens';

import { laneFacts } from '../components/ArrivalsStrip';
import { WhyItems } from '../components/WhyItems';
import type { QueueSource } from '../data/source';
import { DeniedState } from '../components/DeniedState';
import { SettingUp } from '../components/SettingUp';
import { isDenied, isSettingUp } from '../data/denied';
import type { MemberView, OneOffView, PileView } from '../data/types';
import { makeFormat, plural } from '../lib/format';
import { openQueuePage } from '../lib/openRequest';
import { STATE_LABEL, STATE_TONE } from '../lib/tone';

const panel = xcss({ padding: 'space.200', maxWidth: '560px', textWrap: 'pretty' });

function memberState(m: MemberView, pile: PileView): string {
	if (m.state === 'proposed') return 'Proposed for this pile, not folded yet.';
	if (m.state === 'verified') return 'Its order is moving again.';
	if (pile.state === 'verifying') return 'Its order is still waiting.';
	return m.told ? 'Its requester has received an update.' : 'Its requester has not been told yet.';
}

/**
 * Issue-context panel (pileup-request-panel), about 400 px wide:
 * "This request is in pile X · N requests · why" and a way to the queue page.
 */
export function RequestPanel({ source, issueKey, projectKey }: { source: QueueSource; issueKey: string; projectKey?: string }) {
	// One request's pile (getRequestPile), not the whole queue.
	const [data, setData] = useState<{ pile: PileView | null; oneOff: OneOffView | null } | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [note, setNote] = useState<string | null>(null);
	const load = () => {
		setError(null);
		source
			.getRequestPile(issueKey)
			.then((r) => (r.ok ? setData({ pile: r.pile, oneOff: r.oneOff }) : setError(r.error)))
			.catch((e) => setError((e as Error)?.message || 'Pileup could not load this request.'));
	};
	useEffect(load, [source, issueKey]); // eslint-disable-line react-hooks/exhaustive-deps

	const open = () =>
		void openQueuePage(projectKey).then((r) =>
			setNote(
				r === 'ok'
					? null
					: r === 'preview'
						? 'In Jira, this opens the Pileup queue page of this project.'
						: 'Jira didn’t open the queue page. Open it from the project sidebar: Queues, then Pileup.',
			),
		);
	const openButton = (
		<Stack space="space.050">
			<Box>
				<Button onClick={open}>Open Pileup</Button>
			</Box>
			{note && (
				<Text size="small" color="color.text.subtlest" aria-live="polite">
					{note}
				</Text>
			)}
		</Stack>
	);

	if (error && isDenied(error)) return <DeniedState message={error} size="panel" />;
	if (error && isSettingUp(error)) return <SettingUp size="panel" onCheck={load} />;
	if (error) {
		return (
			<Box xcss={panel}>
				<SectionMessage appearance="error" title="Couldn’t load Pileup" actions={[<SectionMessageAction key="r" onClick={load}>Try again</SectionMessageAction>]}>
					<Text as="p">{error}</Text>
				</SectionMessage>
			</Box>
		);
	}
	if (!data) {
		return (
			<Box xcss={panel} aria-busy="true">
				<Stack space="space.100">
					<Skeleton width="70%" height={20} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width="90%" height={14} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width="60%" height={14} borderRadius={token('radius.small')} isShimmering />
					<Skeleton width={120} height={32} borderRadius={token('radius.small')} isShimmering />
				</Stack>
			</Box>
		);
	}

	const fmt = makeFormat(Intl.DateTimeFormat().resolvedOptions().timeZone);
	const pile = data.pile;
	if (!pile && !data.oneOff) {
		return (
			<Box xcss={panel}>
				<Stack space="space.150">
					<Heading size="xsmall" as="h2">
						Not read yet
					</Heading>
					<Text as="p" color="color.text.subtle">
						Pileup hasn’t read {issueKey} yet, so it can’t say whether it shares a cause. Requests appear a few minutes after they arrive.
					</Text>
					{openButton}
				</Stack>
			</Box>
		);
	}
	if (!pile) {
		return (
			<Box xcss={panel}>
				<Stack space="space.150">
					<Heading size="xsmall" as="h2">
						Not in a pile
					</Heading>
					<Text as="p" color="color.text.subtle">
						Pileup reads {issueKey} as a one-off: no other request in this project shares its cause right now.
					</Text>
					{data.oneOff && (
						<Text as="p">
							<Text weight="semibold">{data.oneOff.id}</Text> {data.oneOff.summary}
							<Text color="color.text.subtle"> · {data.oneOff.org}</Text>
						</Text>
					)}
					{openButton}
				</Stack>
			</Box>
		);
	}
	// The view can leave the queried request out of a large pile; then say only what is known.
	const me = pile.members.find((m) => m.id === issueKey);
	const others = pile.members.length - 1;
	const facts = laneFacts(pile, source.now(), fmt).filter((f) => !f.hidden);
	return (
		<Box xcss={panel} data-pile-id={pile.id}>
			<Stack space="space.150">
				<Stack space="space.050">
					<Text size="small" color="color.text.subtlest">
						This request is in a pile
					</Text>
					<Inline space="space.100" alignBlock="center" shouldWrap>
						<Heading size="small" as="h2">
							{pile.headline}
						</Heading>
						<Lozenge appearance={STATE_TONE[pile.state]}>{STATE_LABEL[pile.state]}</Lozenge>
					</Inline>
					<Text color="color.text.subtle">
						{plural(pile.blast.requests, 'request')} from {plural(pile.blast.clients.length, 'client')}, {others ? `${plural(others, 'other request')} with the same cause` : 'no others yet'}
						{facts.map((f) => ` · ${f.text}`).join('')}
					</Text>
				</Stack>
				<Stack space="space.050">
					<Text size="small" weight="semibold" color="color.text.subtle">
						Why
					</Text>
					<WhyItems pile={pile} />
				</Stack>
				<Text as="p">
					<Text weight="semibold">{issueKey}:</Text> {me ? memberState(me, pile) : 'In this pile. Its own state is shown on the queue page.'}
				</Text>
				{openButton}
			</Stack>
		</Box>
	);
}
