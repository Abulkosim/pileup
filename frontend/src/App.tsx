import { useCallback, useEffect, useState } from 'react';

import { Box, Text, xcss } from '@atlaskit/primitives';
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message';

import { LoadingPage } from './components/LoadingPage';
import type { QueueSource, RequestStatus } from './data/source';
import type { OneOffView, QueueView } from './data/types';
import { QueuePage } from './QueuePage';
import { PortalStatus } from './surfaces/PortalStatus';
import { RequestPanel } from './surfaces/RequestPanel';

export interface Prepared {
	queue: QueueView;
	unread?: OneOffView[];
}

/** One bundle, three surfaces, picked by the Forge moduleKey (see manifest.yml). */
export type Surface =
	| { kind: 'queue' }
	| { kind: 'panel'; issueKey: string; projectKey?: string }
	| { kind: 'portal'; locale?: string; loadStatus: () => Promise<RequestStatus>; answer: (body: string) => Promise<boolean> };

export const MODULE_SURFACE: Record<string, Surface['kind']> = {
	'pileup-queue': 'queue',
	'pileup-request-panel': 'panel',
	'pileup-portal-status': 'portal',
};

const errorWrap = xcss({ padding: 'space.300', maxWidth: '720px' });

/** The queue page: load the view, render it, reload it after server actions. */
function QueueSurface({ source, loading, prepare }: { source: QueueSource; loading?: boolean; prepare?: (q: QueueView) => Prepared }) {
	const [queue, setQueue] = useState<QueueView | null>(null);
	const [error, setError] = useState<string | null>(null);
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const reload = useCallback(async () => {
		try {
			setQueue(await source.load(tz));
			setError(null);
		} catch (e) {
			setError((e as Error)?.message || 'Pileup could not load its piles.');
		}
	}, [source, tz]);
	useEffect(() => {
		if (!loading) void reload();
	}, [loading, reload]);

	if (error && !queue) {
		return (
			<Box xcss={errorWrap}>
				<SectionMessage appearance="error" title="Couldn’t load Pileup" actions={[<SectionMessageAction key="r" onClick={() => void reload()}>Try again</SectionMessageAction>]}>
					<Text as="p">{error}</Text>
				</SectionMessage>
			</Box>
		);
	}
	if (loading || !queue) return <LoadingPage />;
	const p = prepare ? prepare(queue) : { queue, unread: queue.unreadDemo };
	return <QueuePage queue={p.queue} unread={p.unread} source={source} reload={reload} />;
}

export function App({ surface, source, loading, prepare }: { surface: Surface; source: QueueSource; loading?: boolean; prepare?: (q: QueueView) => Prepared }) {
	if (surface.kind === 'panel') return <RequestPanel source={source} issueKey={surface.issueKey} projectKey={surface.projectKey} />;
	if (surface.kind === 'portal') return <PortalStatus loadStatus={surface.loadStatus} answer={surface.answer} locale={surface.locale} />;
	return <QueueSurface source={source} loading={loading} prepare={prepare} />;
}
