import { useEffect, useState } from 'react';

import { LoadingPage } from './components/LoadingPage';
import { loadQueue } from './data/source';
import type { OneOffView, QueueView } from './data/types';
import { QueuePage } from './QueuePage';

export interface Prepared {
	queue: QueueView;
	unread?: OneOffView[];
}

/**
 * Loads the queue, then renders the page.
 * The preview passes `loading` and `prepare` to force one state; the Forge entry passes neither.
 */
export function App({ loading = false, prepare }: { loading?: boolean; prepare?: (q: QueueView) => Prepared }) {
	const [queue, setQueue] = useState<QueueView | null>(null);

	useEffect(() => {
		if (loading) return;
		let live = true;
		loadQueue().then((q) => live && setQueue(q));
		return () => {
			live = false;
		};
	}, [loading]);

	if (loading || !queue) return <LoadingPage />;
	const p = prepare ? prepare(queue) : { queue };
	return <QueuePage queue={p.queue} unread={p.unread} />;
}
