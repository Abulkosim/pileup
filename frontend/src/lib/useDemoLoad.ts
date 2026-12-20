import { useCallback, useEffect, useRef, useState } from 'react';

import { isUnknown, type DemoStatusView, type QueueSource } from '../data/source';

export interface DemoLoad {
	/** Null until the server answered (or when it never did: then the demo is simply not offered). */
	status: DemoStatusView | null;
	/** A load is under way on this page: a batch is being created or the next one is scheduled. */
	working: boolean;
	/** The load stopped on this error; `start` tries again. */
	error: string | null;
	/** Start the load, or try again after an error. */
	start: () => void;
	/** Seconds between two batches, for the copy. */
	everySeconds: number;
}

/** After the last batch, Pileup still reads the new requests: keep refreshing the view for this long. */
const AFTER_DONE_MS = 5 * 60e3;
/** A lost response is asked again this many times before the load stops with an error (batches are idempotent). */
const LOST_RETRIES = 2;

/**
 * The in-app demo load. While the server says `loading`, ask for the next batch about every `source.demoBatchMs`,
 * never two calls at once, and refresh the queue view after each batch so piles visibly form. Stops on `done` or
 * on an error. A load found `loading` when the page opens (e.g. after a reload) is resumed.
 */
export function useDemoLoad(source: QueueSource, refresh: () => Promise<unknown>, onDone: (d: DemoStatusView) => void): DemoLoad {
	const [status, setStatus] = useState<DemoStatusView | null>(null);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const busy = useRef(false);
	const timer = useRef(0);
	const alive = useRef(true);
	const lost = useRef(0);
	// Callbacks change identity with every render of the page; the loop always uses the latest.
	const refreshRef = useRef(refresh);
	refreshRef.current = refresh;
	const doneRef = useRef(onDone);
	doneRef.current = onDone;

	const later = useCallback((f: () => void, ms: number) => {
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(f, ms);
	}, []);

	/** Piles keep forming for a few minutes after the last request was created: refresh the view meanwhile. */
	const followReading = useCallback(
		(until: number) => {
			if (Date.now() >= until) return;
			later(() => {
				if (!alive.current) return;
				void refreshRef.current();
				followReading(until);
			}, source.demoBatchMs);
		},
		[later, source],
	);

	const step = useCallback(async () => {
		if (busy.current || !alive.current) return;
		busy.current = true;
		const r = await source.loadDemoBatch();
		busy.current = false;
		if (!alive.current) return;
		if (!r.ok) {
			if (isUnknown(r) && lost.current < LOST_RETRIES) {
				lost.current += 1;
				later(() => void step(), source.demoBatchMs);
				return;
			}
			setError(r.error);
			setWorking(false);
			return;
		}
		lost.current = 0;
		setStatus(r.demo);
		setError(null);
		await refreshRef.current();
		if (!alive.current) return;
		if (r.demo.state === 'loading') return later(() => void step(), source.demoBatchMs);
		setWorking(false);
		if (r.demo.state === 'done') {
			doneRef.current(r.demo);
			followReading(Date.now() + AFTER_DONE_MS);
		}
	}, [source, later, followReading]);

	const start = useCallback(() => {
		if (busy.current) return;
		window.clearTimeout(timer.current);
		lost.current = 0;
		setError(null);
		setWorking(true);
		void step();
	}, [step]);

	useEffect(() => {
		alive.current = true;
		let tries = 0;
		const read = async () => {
			const r = await source.getDemoStatus();
			if (!alive.current) return;
			if (!r.ok) {
				// One more try a little later; after that the demo is just not offered.
				if (tries++ < 1) later(() => void read(), 3000);
				return;
			}
			setStatus(r.demo);
			// A load someone started (here, before a reload, or in another tab) goes on from where it is.
			if (r.demo.state === 'loading') {
				setWorking(true);
				void step();
			}
		};
		void read();
		return () => {
			alive.current = false;
			window.clearTimeout(timer.current);
		};
	}, [source, step, later]);

	return { status, working, error, start, everySeconds: Math.max(1, Math.round(source.demoBatchMs / 1000)) };
}
