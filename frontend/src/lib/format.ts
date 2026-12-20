import type { Lang, PileView } from '../data/types';

/** Formatters bound to the queue's time zone, so output never depends on the machine. */
export function makeFormat(timeZone: string) {
	const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' });
	const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	const weekday = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short' });
	// Walk in 15-minute steps and keep the instants that read `hhmm` in the zone. Every real offset is a multiple of
	// 15 minutes (India +05:30, Nepal +05:45), and DST shifts are handled because the zone, not arithmetic, decides.
	// 7 days is 672 steps.
	const clockTimes = (startMs: number, endMs: number, hhmm: string) => {
		const out: number[] = [];
		const step = 15 * 60e3;
		for (let t = Math.ceil(startMs / step) * step; t <= endMs; t += step) if (time.format(new Date(t)) === hhmm) out.push(t);
		return out;
	};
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
		/** Midnight boundaries (in the queue's zone) inside [startMs, endMs]. */
		midnights(startMs: number, endMs: number): number[] {
			return clockTimes(startMs, endMs, '00:00');
		},
		/** Local noons (12:00 in the queue's zone) inside [startMs, endMs]. */
		noons(startMs: number, endMs: number): number[] {
			return clockTimes(startMs, endMs, '12:00');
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

/**
 * How long, in the page's one duration style: "40 min", "5 h", "3 d" (short, for lanes) or "40 minutes", "5 hours",
 * "3 days" (long, for sentences). Minutes under an hour, hours under a day and a half, then days.
 */
export function duration(ms: number, long = false): string {
	const m = Math.max(0, Math.round(ms / 60e3));
	if (m < 60) return long ? plural(m, 'minute') : `${m} min`;
	const h = Math.round(m / 60);
	if (h < 36) return long ? plural(h, 'hour') : `${h} h`;
	const d = Math.round(h / 24);
	return long ? plural(d, 'day') : `${d} d`;
}

/**
 * People in these piles who have heard nothing from the team yet: each requester once (name and organization;
 * the view has no email), and when the oldest of their requests arrived.
 */
export function untoldPeople(piles: PileView[]): { people: number; oldest: string | null } {
	const who = new Set<string>();
	let oldest: string | null = null;
	for (const p of piles)
		for (const m of p.members) {
			if (m.told) continue;
			who.add(`${m.requester.name}\u0000${m.requester.org}`);
			if (oldest === null || Date.parse(m.at) < Date.parse(oldest)) oldest = m.at;
		}
	return { people: who.size, oldest };
}
