import { createRoot } from 'react-dom/client';

import AppProvider from '@atlaskit/app-provider';
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';

import { App, type Prepared, type Surface } from './App';
import { fixturePortalSource, fixtureSource } from './data/source';
import type { QueueView } from './data/types';
import { emptyQueue, errorQueue, longQueue, toldQueue } from './data/variants';
import './base.css';

/**
 * Local preview entry. Not used in Jira.
 * - ?theme=dark|light
 * - ?state=empty|loading|error|long|told (default: the main view; told: only the piles whose people all heard from us)
 * - ?pile=<pile id> to open another pile first
 * - ?surface=panel&issue=T-090   the issue-context panel (about 400 px wide)
 * - ?surface=portal&request=T-090&lang=fr   the customer portal action (about 600 px wide)
 * - ?portal=fail   the portal answer fails to post
 * - ?others=0|1   the portal's count of other customers (the fixture has none with 0 or 1)
 * - ?clear=refuse   the server refuses to clear the pile
 * - ?setup=1   right after install: storage still being set up (all three surfaces)
 * - ?send=lost  ?audience=changed|joined  ?undo=refuse  ?verify=slowfail  ?inflight=1  ?proposals=new|fail
 * - ?portal=unposted|lost   the answer is recorded but not posted / its response is lost
 * - ?tz=Asia/Kolkata   render the queue in another time zone
 * - ?denied=1   the backend refuses the caller (not an agent / not the requester)
 * - ?demo=offer|loading|fail|done|blocked   the in-app demo load on an empty project (see FixtureOptions.demo)
 * - ?budget=1   today's AI budget for the site is used
 * Atlassian Sans is loaded from frontend/.local-fonts/ (git-ignored, never bundled).
 */
const params = new URLSearchParams(window.location.search);
const colorMode = params.get('theme') === 'dark' ? 'dark' : 'light';
const state = params.get('state');
const pile = params.get('pile');

function prepare(q: QueueView): Prepared {
	if (state === 'empty') return { queue: emptyQueue(q) };
	if (state === 'error') return { queue: errorQueue(q), unread: q.unreadDemo };
	if (state === 'long') return { queue: longQueue(q) };
	if (state === 'told') return { queue: toldQueue(q) };
	const tz = params.get('tz');
	if (tz) q = { ...q, timeZone: tz };
	if (pile && q.piles.some((p) => p.id === pile)) return { queue: { ...q, selectedPileId: pile } };
	return { queue: q };
}

async function loadLocalFont() {
	try {
		const face = new FontFace('Atlassian Sans', 'url(/.local-fonts/AtlassianSans-latin.woff2) format("woff2")', {
			weight: '100 900',
			style: 'normal',
		});
		document.fonts.add(await face.load());
	} catch {
		// No local font: tokens fall back to the system UI font. Fine for a preview.
	}
}

const denied = params.get('denied') === '1';
const flagOn = (k: string, v = '1') => params.get(k) === v;
const source = fixtureSource({
	denied,
	refuseClear: flagOn('clear', 'refuse'),
	lostSend: flagOn('send', 'lost'),
	audienceChanged: flagOn('audience', 'changed'),
	refuseUndo: flagOn('undo', 'refuse'),
	slowRefuseVerify: flagOn('verify', 'slowfail'),
	inFlight: flagOn('inflight'),
	proposals: params.get('proposals') === 'new' ? 'new' : params.get('proposals') === 'fail' ? 'fail' : null,
	audienceJoined: flagOn('audience', 'joined'),
	setup: flagOn('setup'),
	demo: (['offer', 'loading', 'fail', 'done', 'blocked'] as const).find((d) => params.get('demo') === d) ?? null,
	budget: flagOn('budget'),
});
const kind = params.get('surface');
const surface: Surface =
	kind === 'panel'
		? { kind: 'panel', issueKey: params.get('issue') ?? 'T-090', projectKey: 'SUP' }
		: kind === 'portal'
			? {
					kind: 'portal',
					locale: params.get('lang') ?? 'en',
					portal: fixturePortalSource(params.get('request') ?? 'T-090', {
						fail: params.get('portal') === 'fail',
						unposted: params.get('portal') === 'unposted',
						lost: params.get('portal') === 'lost',
						setup: flagOn('setup'),
						denied,
						others: params.has('others') ? Number(params.get('others')) : undefined,
					}),
				}
			: { kind: 'queue' };

async function boot() {
	const theme = { light: 'light', dark: 'dark', colorMode, typography: 'typography', spacing: 'spacing', shape: 'shape' } as const;
	await Promise.all([setGlobalTheme(theme), loadLocalFont()]);
	createRoot(document.getElementById('root')!).render(
		<AppProvider defaultColorMode={colorMode} defaultTheme={theme}>
			<App surface={surface} source={source} loading={state === 'loading'} prepare={prepare} />
		</AppProvider>,
	);
}

void boot();
