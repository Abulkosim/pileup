import { useEffect, useState } from 'react';

import Button from '@atlaskit/button/new';
import Heading from '@atlaskit/heading';
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import ProgressBar from '@atlaskit/progress-bar';
import TextArea from '@atlaskit/textarea';

import type { SendStatus } from '../data/source';
import { sendActive } from '../data/send';
import type { Lang, PileView } from '../data/types';
import { LANG_NAME, LANG_ORDER, langCounts, plural, sumCounts, type Format } from '../lib/format';
import { useWide } from '../lib/useWide';
import { Kbd } from './Kbd';

const panelStyles = xcss({ minWidth: '0', textWrap: 'pretty' });
const panelBody = xcss({ paddingBlockStart: 'space.150' });
const listStyles = xcss({ listStyle: 'none', margin: 'space.0', padding: 'space.0' });
const pendingStyles = xcss({
	borderWidth: 'border.width',
	borderStyle: 'solid',
	borderColor: 'color.border.warning',
	backgroundColor: 'color.background.warning',
	borderRadius: 'radius.medium',
	padding: 'space.150',
});

export type SendProgress = SendStatus & {
	n: number;
	/** The server confirmed the send exists (we hold its id). */
	confirmed: boolean;
	/** Pileup could not confirm the send was planned: maybe it was, maybe not. */
	lost?: string;
};

interface Props {
	pile: PileView;
	fmt: Format;
	/** An update for this pile is waiting out its undo delay. */
	sending: boolean;
	/** When the waiting update goes out (ms since epoch). */
	pendingDeadline?: number;
	onCancelSend: () => void;
	onSendNow: () => void;
	/** Ask again for a send whose answer was lost (never sends twice). */
	onRetrySend: () => void;
	/** The server refused the last send because recipients joined since; its words, shown on the draft. */
	sendRefusal?: string;
	/** Recipient counts are being recounted by the server; nothing can be sent until they arrive. */
	recounting: boolean;
	/** The order checklist is open on this page (before the first tick makes the pile Verifying). */
	checking: boolean;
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
	const p = props.progress;
	// A send in flight (or unconfirmed) takes the panel: no second Send while the first may still go out.
	const inFlight = !!p && (p.lost !== undefined || sendActive(p));
	const drafting = !inFlight && (pile.state === 'incident' || (followUp && untold > 0 && (pile.state === 'update_sent' || pile.state === 'verifying')));
	const verifying = pile.state === 'verifying' || (pile.state === 'update_sent' && props.checking);
	return (
		<Box xcss={panelStyles} as="section" aria-label="Next step">
			{pile.state === 'forming' && <Forming {...props} />}
			{inFlight && <InFlight {...props} />}
			{drafting && <Draft {...props} onCancel={pile.state === 'incident' ? undefined : () => setFollowUp(false)} />}
			{!drafting && !inFlight && pile.state === 'update_sent' && !verifying && <Sent {...props} onWrite={() => setFollowUp(true)} />}
			{!drafting && !inFlight && verifying && <Verifying {...props} onWrite={() => setFollowUp(true)} />}
			{pile.state === 'cleared' && <Cleared {...props} />}
		</Box>
	);
}

/** A send handed to the server: its real progress, or the honest "not confirmed" with a safe way to ask again. */
function InFlight({ pile, progress, onRetrySend }: Props) {
	const p = progress!;
	if (p.lost !== undefined) {
		return (
			<Stack space="space.150">
				<Heading size="xsmall" as="h3">
					Update {p.n}: not confirmed
				</Heading>
				<Text as="p" color="color.text.warning" aria-live="polite">
					Pileup didn’t hear back from Jira, so it may or may not be going out. Check again before writing a new update: checking never sends it twice.
				</Text>
				<Box>
					<Button appearance="primary" onClick={onRetrySend}>
						Check again
					</Button>
				</Box>
			</Stack>
		);
	}
	return (
		<Stack space="space.150">
			<Heading size="xsmall" as="h3">
				Update {p.n} is going out
			</Heading>
			<Progress progress={p} />
			<Text as="p" color="color.text.subtle">
				{sumCounts(pile.untold) ? `Waiting for ${langCounts(pile.untold)}.` : ''} The requests show as told once Jira confirms each comment.
			</Text>
		</Stack>
	);
}

/** Seconds left in the undo window, ticking. */
function Countdown({ deadline }: { deadline: number }) {
	const [now, setNow] = useState(Date.now());
	useEffect(() => {
		const t = window.setInterval(() => setNow(Date.now()), 250);
		return () => window.clearInterval(t);
	}, []);
	const s = Math.max(0, Math.ceil((deadline - now) / 1000));
	return <>{plural(s, 'second')}</>;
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

function Draft({ pile, sending, pendingDeadline, onCancelSend, onSendNow, recounting, sendRefusal, onSend, onCancel, draft, onDraft }: Props & { onCancel?: () => void }) {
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
								// While the undo window runs, the text that will go out is fixed.
								isReadOnly={sending}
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
			{sendRefusal && !sending && (
				<Text as="p" color="color.text.warning" aria-live="polite">
					Not sent: {sendRefusal} The recipients below are up to date.
				</Text>
			)}
			{sending && pendingDeadline ? (
				<Box xcss={pendingStyles} role="status" data-pending-send>
					<Stack space="space.100">
						<Text weight="semibold">
							Going out in <Countdown deadline={pendingDeadline} /> to {langCounts(pile.untold)}.
						</Text>
						<Text size="small" color="color.text.subtle">
							The text is locked. Leaving this page before then cancels it.
						</Text>
						<Inline space="space.100">
							<Button onClick={onCancelSend}>Undo</Button>
							<Button appearance="primary" onClick={onSendNow}>
								Send now
							</Button>
						</Inline>
					</Stack>
				</Box>
			) : (
				<Inline space="space.150" alignBlock="center" shouldWrap>
					<Button appearance="primary" isDisabled={!ready || recounting || total === 0} onClick={() => onSend(bodies)} testId="send-update">
						Send to {plural(total, 'requester')}
					</Button>
					<Text size="small" color={unseen.length && ready ? 'color.text.warning' : 'color.text.subtlest'}>
						{recounting
							? 'Counting who would receive it'
							: !ready
								? `Missing: ${missing.map((l) => LANG_NAME[l]).join(', ')}`
								: unseen.length
									? `Not opened yet: ${unseen.map((l) => LANG_NAME[l]).join(', ')}`
									: langCounts(pile.untold)}
					</Text>
					{onCancel && (
						<Button appearance="subtle" onClick={onCancel}>
							Cancel
						</Button>
					)}
				</Inline>
			)}
		</Stack>
	);
}

/** Real progress of a background send, read from getSendStatus. Delivery is counted per request. */
function Progress({ progress }: { progress?: SendProgress }) {
	if (!progress) return null;
	const { n, state, posted, total, failed, cancelled } = progress;
	const tail = `${failed && state === 'done' ? `, ${failed} failed` : ''}${cancelled ? `, ${cancelled} cancelled (left the pile)` : ''}`;
	const label =
		state === 'queued'
			? `Update ${n} queued${total ? ` for ${plural(total, 'request')}` : ''}`
			: state === 'sending'
				? `Posting update ${n}: ${posted} of ${plural(total, 'request')}`
				: state === 'done'
					? `Update ${n} posted on ${posted} of ${plural(total, 'request')}${tail}`
					: `Update ${n} stopped: posted on ${posted} of ${plural(total, 'request')}, ${failed} failed${cancelled ? `, ${cancelled} cancelled` : ''}`;
	return (
		<Stack space="space.075">
			<Text size="small" color={state === 'failed' || failed ? 'color.text.danger' : 'color.text.subtle'} aria-live="polite">
				{label}
				{progress.error && state === 'done' ? `. ${progress.error}` : ''}
			</Text>
			{state !== 'done' && state !== 'failed' && (
				<ProgressBar ariaLabel={label} isIndeterminate={state === 'queued'} value={total ? posted / total : 0} />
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
					Every requester has received an update.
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
	const local = pile.state !== 'verifying';
	return (
		<Stack space="space.150">
			<Heading size="xsmall" as="h3">
				{local ? 'Checking orders' : 'Verifying orders'}
			</Heading>
			{local && (
				<Text as="p" size="small" color="color.text.subtlest">
					This checklist is open on your screen only. The pile shows Verifying to everyone once you tick the first order.
				</Text>
			)}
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
				Every one of its {plural(pile.blast.requests, 'request')} has a moving order, so the incident is cleared. Close the requests in Jira as your workflow says.
			</Text>
			<UpdateList {...props} />
		</Stack>
	);
}
