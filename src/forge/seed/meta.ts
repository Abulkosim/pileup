// Shared by the seeder (local CLI) and the app: the issue property that marks a replayed demo request.
// No Forge imports here, so the seeder runs outside Forge.
export const SEED_PROPERTY = 'pileup.seed';

/** The demo seeder's metadata for a replayed request. A real request has none. */
export interface SeedMeta {
  v: 1;
  id: string;
  created: string;
  site: string;
  channel: string;
  org: string;
  name: string;
  email: string;
}

/** Shift an ISO time with offset by `deltaMs`, keeping its offset: "2026-12-01T07:43:00+01:00". */
export function shiftIso(iso: string, deltaMs: number): string {
  const m = /([+-])(\d{2}):(\d{2})$/.exec(iso);
  const offMin = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  const local = new Date(Date.parse(iso) + deltaMs + offMin * 60_000).toISOString().slice(0, 19);
  return `${local}${m ? m[0] : 'Z'}`;
}

/** The shift that puts the set's last time at `anchorMs` (whole minutes, gaps kept): the replay's "--anchor now". */
export function anchorDelta(createdIsos: readonly string[], anchorMs: number): number {
  const last = Math.max(...createdIsos.map((c) => Date.parse(c)));
  return Number.isFinite(last) ? Math.floor((anchorMs - last) / 60_000) * 60_000 : 0;
}

/** A request type the replay can use: nothing required beyond summary and description. */
export function onlySummaryAndDescription(fields: { fieldId: string; required: boolean }[]): boolean {
  return !fields.some((f) => f.required && !['summary', 'description'].includes(f.fieldId));
}

const SUPPORT_TYPE = /support|problem|issue|incident|help|question/i;
const OFF_TOPIC_TYPE = /billing|licens|invoice|payment|purchase/i;

/**
 * Request types in the order a replay tries them: support-like names first ("Report a problem", "Get IT help"),
 * billing and licensing ones last, the desk's own order otherwise. The caller takes the first whose only required
 * fields are summary and description.
 */
export function preferredRequestTypes<T extends { name: string }>(types: readonly T[]): T[] {
  const rank = (t: T) => (OFF_TOPIC_TYPE.test(t.name) ? 2 : SUPPORT_TYPE.test(t.name) ? 0 : 1);
  return types.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).map((x) => x.t);
}
