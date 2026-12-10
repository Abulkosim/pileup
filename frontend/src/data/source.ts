import fixture from './fixture.json';
import type { QueueView } from './types';

/**
 * Where the page gets its data.
 * Today: the fixture built from the dev set's labels (not from the core).
 * Later: the Forge resolver returns the core's output in the same shape,
 * e.g. `invoke<QueueView>('getQueue')` from @forge/bridge.
 */
export async function loadQueue(): Promise<QueueView> {
	return fixture as QueueView;
}

export const FIXTURE = fixture as QueueView;
