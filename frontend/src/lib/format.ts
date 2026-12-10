import type { Lang } from '../data/types';

/** Formatters bound to the queue's time zone, so output never depends on the machine. */
export function makeFormat(timeZone: string) {
	const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' });
	const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	const weekday = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short' });
	const parts = (iso: string) => {
		const p = day.formatToParts(new Date(iso));
		const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
		return `${get('weekday')} ${get('day')} ${get('month')}`;
	};
	return {
		/** "Thu 3 Dec" */
		day: (iso: string) => parts(iso),
		/** "15:00" */
		time: (iso: string) => time.format(new Date(iso)),
		/** "Thu 3 Dec 07:44" */
		dayTime: (iso: string) => `${parts(iso)} ${time.format(new Date(iso))}`,
		/** "Thu 07:44" */
		weekdayTime: (iso: string) => `${weekday.format(new Date(iso))} ${time.format(new Date(iso))}`,
		/** Midnight boundaries (in the queue's zone) strictly inside [startMs, endMs]. */
		midnights(startMs: number, endMs: number): number[] {
			const out: number[] = [];
			// Walk hour by hour from the start and keep the hours that read 00 in the zone.
			// Cheap at 7 days (168 steps) and correct across DST changes.
			const first = Math.ceil(startMs / 3600e3) * 3600e3;
			for (let t = first; t <= endMs; t += 3600e3) {
				if (time.format(new Date(t)) === '00:00') out.push(t);
			}
			return out;
		},
		hourOf: (ms: number) => Number(time.format(new Date(ms)).slice(0, 2)),
	};
}
export type Format = ReturnType<typeof makeFormat>;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const LANG_ORDER: Lang[] = ['FR', 'EN', 'ES'];

export const LANG_NAME: Record<Lang, string> = { FR: 'French', EN: 'English', ES: 'Spanish' };

/** "FR 5 · EN 1 · ES 1", in a stable order, skipping zeros. */
export function langCounts(by: Partial<Record<Lang, number>>): string {
	return LANG_ORDER.filter((l) => (by[l] ?? 0) > 0)
		.map((l) => `${l} ${by[l]}`)
		.join(' · ');
}

export const sumCounts = (by: Partial<Record<Lang, number>>) =>
	Object.values(by).reduce<number>((a, b) => a + (b ?? 0), 0);

/** Small stable hash in [0, 1), used to jitter slivers so a stack looks hand-placed but never moves. */
export function jitter(key: string): number {
	let h = 2166136261;
	for (let i = 0; i < key.length; i++) {
		h ^= key.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return ((h >>> 0) % 1000) / 1000;
}
