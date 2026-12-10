import { useSyncExternalStore } from 'react';

// Same breakpoint as primitives' media.above.lg (90rem = 1440px).
const QUERY = '(min-width: 90rem)';

function subscribe(cb: () => void) {
	const mq = window.matchMedia(QUERY);
	mq.addEventListener('change', cb);
	return () => mq.removeEventListener('change', cb);
}

/** True at 1440px and wider. Used where an SVG needs a pixel width that CSS already chose. */
export function useWide(): boolean {
	return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => true);
}
