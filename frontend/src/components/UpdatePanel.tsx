import { useState } from 'react';

import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import ProgressBar from '@atlaskit/progress-bar';
import TextArea from '@atlaskit/textarea';

import type { SendStatus } from '../data/source';
import type { Lang, PileView } from '../data/types';
import { LANG_NAME, LANG_ORDER, langCounts, plural, sumCounts, type Format } from '../lib/format';
import { useWide } from '../lib/useWide';
import { Kbd } from './Kbd';

const panelStyles = xcss({ minWidth: '0', textWrap: 'pretty' });
const panelBody = xcss({ paddingBlockStart: 'space.150' });
const listStyles = xcss({ listStyle: 'none', margin: 'space.0', padding: 'space.0' });

export type SendProgress = SendStatus & { n: number };

interface Props {
	pile: PileView;
	fmt: Format;
	/** An update for this pile is waiting out its undo delay. */
	sending: boolean;
	/** The latest background send of this pile, while it runs and after. */
	progress?: SendProgress;
	/** The server's last refusal to clear this pile. */
	clearRefusal?: string;
	/** The draft kept for this pile's next update, so switching piles never loses typing. */
	draft: Partial<Record<Lang, string>> | undefined;
	onDraft: (key: string, bodies: Partial<Record<Lang, string>>) => void;
	onFold: () => void;
	onSend: (bodies: Partial<Record<Lang, string>>) => void;
	onStartVerifying: () => void;
	onClear: () => void;
}

/** Right-hand panel: what the lead can do next with this pile, by state. */
export function UpdatePanel(props: Props) {
	const { pile } = props;
	// A follow-up draft for requesters who joined after the last update.
	const [followUp, setFollowUp] = useState(() => Object.values(props.draft ?? {}).some((t) => (t ?? '').trim()));
	const untold = sumCounts(pile.untold);
	const drafting = pile.state === 'incident' || (followUp && untold > 0 && (pile.state === 'update_sent' || pile.state === 'verifying'));
	return (
		<Box xcss={panelStyles} as="section" aria-label="Next step">
			{pile.state === 'forming' && <Forming {...props} />}
			{drafting && <Draft {...props} onCancel={pile.state === 'incident' ? undefined : () => setFollowUp(false)} />}
			{!drafting && pile.state === 'update_sent' && <Sent {...props} onWrite={() => setFollowUp(true)} />}
			{!drafting && pile.state === 'verifying' && <Verifying {...props} onWrite={() => setFollowUp(true)} />}
			{pile.state === 'cleared' && <Cleared {...props} />}
		</Box>
	);
}

function Forming({ pile, onFold }: Props) {
	return (
		<Stack space="space.150">
			<Heading size="xsmall" as="h3">
				Proposed, not folded
			</Heading>
			<Text as="p" color="color.text.subtle">
				Pileup thinks these {plural(pile.blast.requests, 'request')} share one cause. Read the why, pull out any request that doesn’t belong with the
				cross at the end of its row, then fold them into one incident. Nothing is merged until you fold.
			</Text>
			<Inline space="space.100" alignBlock="center">
				<Button appearance="primary" onClick={onFold}>
					Fold into one incident
				</Button>
				<Kbd>f</Kbd>
			</Inline>
		</Stack>
	);
}

export const draftKey = (pile: PileView) => `${pile.id}#${pile.updates.length + 1}`;

function Draft({ pile, sending, onSend, onCancel, draft, onDraft }: Props & { onCancel?: () => void }) {
	const wide = useWide();
	const langs = LANG_ORDER.filter((l) => (pile.untold[l] ?? 0) > 0);
	const first = pile.updates.length === 0;
	const bodies: Partial<Record<Lang, string>> =
		draft ?? Object.fromEntries(langs.map((l) => [l, (first && pile.drafts?.find((d) => d.lang === l)?.body) || '']));
	const setBody = (l: Lang, text: string) => onDraft(draftKey(pile), { ...bodies, [l]: text });
	const [tab, setTab] = useState(0);
	const [seen, setSeen] = useState<Set<Lang>>(() => new Set(langs.slice(0, 1)));
	const total = sumCounts(pile.untold);
	const n = pile.updates.length + 1;
	const missing = langs.filter((l) => !(bodies[l] ?? '').trim());
	const unseen = langs.filter((l) => !seen.has(l));
	const ready = missing.length === 0;
	const hasDraft = langs.some((l) => (bodies[l] ?? '').trim());

	return (
		<Stack space="space.100">
			<Heading size="xsmall" as="h3">
				Update {n}, draft{first ? '' : ` for ${plural(total, 'requester')} not told yet`}
			</Heading>
			{!hasDraft && (
				<Text size="small" color="color.text.subtlest">
					No draft yet. Write one per language.
				</Text>
			)}
			<Tabs
				id={`draft-${pile.id}-${n}`}
				selected={tab}
				onChange={(i) => {
					setTab(i);
					setSeen((s) => new Set(s).add(langs[i]));
				}}
			>
				<TabList>
					{langs.map((l) => (
						<Tab key={l}>{`${LANG_NAME[l]} · ${pile.untold[l]}`}</Tab>
					))}
				</TabList>
				{langs.map((l) => (
					<TabPanel key={l}>
						<Box xcss={panelBody} style={{ width: '100%' }}>
							<TextArea
								aria-label={`${LANG_NAME[l]} update for ${plural(pile.untold[l] ?? 0, 'requester')}`}
								value={bodies[l] ?? ''}
								onChange={(e) => setBody(l, e.currentTarget.value)}
								minimumRows={wide ? 7 : 5}
								maxHeight="40vh"
								resize="vertical"
								spellCheck
								lang={l.toLowerCase()}
								placeholder={`Write the ${LANG_NAME[l]} update`}
							/>
						</Box>
					</TabPanel>
				))}
			</Tabs>
			<Inline space="space.150" alignBlock="center" shouldWrap>
				<Button appearance="primary" isDisabled={!ready || sending} isLoading={sending} onClick={() => onSend(bodies)} testId="send-update">
					Send to {plural(total, 'requester')}
				</Button>
				{onCancel && (
					<Button appearance="subtle" onClick={onCancel} isDisabled={sending}>
						Cancel
					</Button>
				)}
				<Text size="small" color={unseen.length && ready ? 'color.text.warning' : 'color.text.subtlest'}>
					{!ready
						? `Missing: ${missing.map((l) => LANG_NAME[l]).join(', ')}`
						: unseen.length
							? `Not opened yet: ${unseen.map((l) => LANG_NAME[l]).join(', ')}`
							: langCounts(pile.untold)}
				</Text>
			</Inline>
		</Stack>
	);
}

/** Real progress of a background send, read from getSendStatus. */
function Progress({ progress }: { progress?: SendProgress }) {
	if (!progress) return null;
	const { n, state, posted, total, failed, cancelled } = progress;
	const tail = `${failed && state === 'done' ? `, ${failed} failed` : ''}${cancelled ? `, ${cancelled} cancelled (left the pile)` : ''}`;
	const label =
		state === 'queued'
			? `Update ${n} queued for ${plural(total, 'requester')}`
			: state === 'sending'
				? `Posting update ${n}: ${posted} of ${total} requesters`
				: state === 'done'
					? `Update ${n} posted to ${posted} of ${total} requesters${tail}`
					: `Update ${n} stopped: ${posted} of ${total} posted, ${failed} failed${cancelled ? `, ${cancelled} cancelled` : ''}`;
	return (
		<Stack space="space.075">
			<Text size="small" color={state === 'failed' ? 'color.text.danger' : 'color.text.subtle'} aria-live="polite">
				{label}
			</Text>
			{state !== 'done' && (
				<ProgressBar
					ariaLabel={label}
					isIndeterminate={state === 'queued'}
					value={total ? posted / total : 0}
					appearance={state === 'failed' ? 'default' : 'default'}
				/>
			)}
		</Stack>
	);
}

function UpdateList({ pile, fmt, progress }: Props) {
	return (
		<Stack space="space.100">
		<Progress progress={progress} />
		<Box as="ul" xcss={listStyles}>
			{pile.updates.map((u) => (
				<Box as="li" key={u.n} paddingBlock="space.050">
					<Text color="color.text.subtle">
						Update {u.n} · {fmt.dayTime(u.sentAt)} · {plural(u.requesters, 'requester')} ({langCounts(u.byLang)})
					</Text>
				</Box>
			))}
		</Box>
		</Stack>
	);
}

/** Requesters who joined after the last update, and the way to tell them. */
function Untold({ pile, onWrite, primary }: { pile: PileView; onWrite: () => void; primary: boolean }) {
	const untold = sumCounts(pile.untold);
	if (untold === 0) return null;
	return (
		<Stack space="space.100">
			<Text as="p" color="color.text.danger">
				{plural(untold, 'requester')} filed after the last update and {untold === 1 ? 'has' : 'have'} heard nothing: {langCounts(pile.untold)}.
			</Text>
			<Box>
				<Button appearance={primary ? 'primary' : 'default'} onClick={onWrite}>
					Write update {pile.updates.length + 1} for {plural(untold, 'requester')}
				</Button>
			</Box>
		</Stack>
	);
}

function Sent(props: Props & { onWrite: () => void }) {
	const { pile, onStartVerifying, onWrite } = props;
	const untold = sumCounts(pile.untold);
	const last = pile.updates.at(-1);
	return (
		<Stack space="space.150">
			<Heading size="xsmall" as="h3">
				{last ? `Update ${last.n} sent` : 'Update sent'}
			</Heading>
			<UpdateList {...props} />
			{untold === 0 && (
				<Text as="p" color="color.text.subtle">
					Every requester has the latest update.
				</Text>
			)}
			<Untold pile={pile} onWrite={onWrite} primary />
			<Box>
				<Button appearance={untold > 0 ? 'default' : 'primary'} onClick={onStartVerifying}>
					Start verifying orders
				</Button>
			</Box>
		</Stack>
	);
}

function Verifying(props: Props & { onWrite: () => void }) {
	const { pile, onClear, onWrite, clearRefusal } = props;
	return (
		<Stack space="space.150">
			<Heading size="xsmall" as="h3">
				Verifying orders
			</Heading>
			<Text as="p" color="color.text.subtle">
				{pile.verified} of {plural(pile.blast.requests, 'request')} have a moving order. A request is cleared only when its order moves: tick
				each one as its parcel leaves the warehouse.
			</Text>
			<UpdateList {...props} />
			<Untold pile={pile} onWrite={onWrite} primary={false} />
			<Inline space="space.150" alignBlock="center">
				<Button appearance="primary" isDisabled={pile.waiting > 0} onClick={onClear}>
					Clear the pile
				</Button>
				{pile.waiting > 0 && (
					<Text size="small" color="color.text.subtlest">
						{plural(pile.waiting, 'request')} still waiting
					</Text>
				)}
			</Inline>
			{clearRefusal && (
				<Text size="small" color="color.text.danger" aria-live="polite">
					Not cleared: {clearRefusal}
				</Text>
			)}
		</Stack>
	);
}

function Cleared(props: Props) {
	const { pile } = props;
	return (
		<Stack space="space.150">
			<Heading size="xsmall" as="h3">
				Cleared
			</Heading>
			<Text as="p" color="color.text.subtle">
				All {plural(pile.blast.requests, 'request')} have a moving order, so every request in the pile is closed.
			</Text>
			<UpdateList {...props} />
		</Stack>
	);
}
