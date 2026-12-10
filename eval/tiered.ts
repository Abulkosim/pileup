// Tiered method: the instant tier groups tickets as they arrive; every `cadenceH` hours of ticket time (and once at
// the end) the reconcile tier reviews the open window and its proposals are applied (eval accepts all).
import { addTicket, newEngineState, snapshot, sortByTime, type AddOptions } from '../src/core/engine.js';
import { reconcilePass, type ReconcilePass } from '../src/core/reconcile.js';
import type { GroupingResult, Llm, Proposal, SignedTicket } from '../src/core/types.js';

export interface TieredOptions extends AddOptions {
  llm: Llm;
  model: string;
  accept?: (p: Proposal, warnings: string[]) => boolean;
  cadenceH?: number;
  /** Run a pass after every N tickets instead of on a clock (the product runs it as tickets arrive). */
  cadenceTickets?: number;
  /** Only one pass, after the last ticket. */
  endOnly?: boolean;
  windowDays?: number;
  descChars?: number;
}

export async function runTiered(input: SignedTicket[], o: TieredOptions): Promise<{ result: GroupingResult; passes: ReconcilePass[] }> {
  const cadence = (o.cadenceH ?? 24) * 3_600_000;
  const tickets = sortByTime(input);
  const state = newEngineState();
  const passes: ReconcilePass[] = [];
  if (!tickets.length) return { result: snapshot(state), passes };
  const first = Date.parse(tickets[0]!.ticket.created);
  // Passes on UTC day boundaries (for a 24h cadence), like a nightly scheduled trigger.
  let next = Math.floor(first / cadence) * cadence + cadence;
  const pass = async (now: number) => {
    const p = await reconcilePass(o.llm, state, { pass: passes.length + 1, now, windowDays: o.windowDays, descChars: o.descChars, model: o.model, accept: o.accept });
    passes.push(p);
    const applied = p.applied.filter((a) => a.status === 'applied').length;
    console.error(`reconcile pass ${p.pass} @ ${new Date(now).toISOString()}: window ${p.windowTickets}, proposed ${p.proposed}, applied ${applied}${p.error ? `, ERROR ${p.error.slice(0, 120)}` : ''}`);
  };
  let sinceLast = 0;
  for (const t of tickets) {
    const at = Date.parse(t.ticket.created);
    if (!o.endOnly && !o.cadenceTickets && at >= next) {
      await pass(next);
      while (next <= at) next += cadence;
    }
    await addTicket(state, t, o);
    if (o.cadenceTickets && ++sinceLast >= o.cadenceTickets && t !== tickets[tickets.length - 1]) {
      await pass(at + 60_000);
      sinceLast = 0;
    }
  }
  await pass(Date.parse(tickets[tickets.length - 1]!.ticket.created) + 60_000);
  return { result: snapshot(state), passes };
}

export const FORGE_PRICES: Record<string, { in: number; out: number }> = {
  'claude-opus-5-5': { in: 4, out: 20 },
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-haiku-5-5': { in: 0.5, out: 2.5 },
};

export interface Projection {
  /** input tokens ~ inBase + inPerTicket * windowTickets (least squares over the passes) */
  inBase: number;
  inPerTicket: number;
  outBase: number;
  outPerTicket: number;
  cadence: string;
  rows: { perDay: number; windowTickets: number; passesPerDay: number; inTokens: number; outTokens: number; usdPerPass: number; usdPerDay: number }[];
}

function fit(xs: number[], ys: number[]): [number, number] {
  const n = xs.length;
  if (n < 2) return [ys[0] ?? 0, 0];
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
  }
  const b = sxx ? sxy / sxx : 0;
  return [my - b * mx, b];
}

/**
 * Cost per day at a given request rate and a full window of `windowDays`, at Forge LLM prices. Cadence: a pass every
 * `cadenceH` hours, or every `cadenceTickets` tickets (passes per day = rate / N). Every pass is costed at a full window.
 */
export function project(passes: ReconcilePass[], model: string, cadence: { hours?: number; tickets?: number } = {}, windowDays = 7, rates = [7, 50, 200]): Projection {
  const ok = passes.filter((p) => !p.error && p.usage.input_tokens > 0);
  const [inBase, inPerTicket] = fit(ok.map((p) => p.windowTickets), ok.map((p) => p.usage.input_tokens));
  const [outBase, outPerTicket] = fit(ok.map((p) => p.windowTickets), ok.map((p) => p.usage.output_tokens));
  const price = FORGE_PRICES[model] ?? { in: 0, out: 0 };
  const rows = rates.map((perDay) => {
    const n = perDay * windowDays;
    const inTokens = Math.round(inBase + inPerTicket * n);
    const outTokens = Math.round(Math.max(0, outBase + outPerTicket * n));
    const usdPerPass = (inTokens * price.in + outTokens * price.out) / 1e6;
    const passesPerDay = cadence.tickets ? perDay / cadence.tickets : 24 / (cadence.hours ?? 24);
    return { perDay, windowTickets: n, passesPerDay, inTokens, outTokens, usdPerPass, usdPerDay: usdPerPass * passesPerDay };
  });
  return { inBase, inPerTicket, outBase, outPerTicket, cadence: cadence.tickets ? `every ${cadence.tickets} tickets` : `every ${cadence.hours ?? 24}h`, rows };
}

export function tieredSection(passes: ReconcilePass[], proj: Projection, model: string, label: (id: string) => string): string {
  const out: string[] = [];
  const tin = passes.reduce((a, p) => a + p.usage.input_tokens, 0);
  const tout = passes.reduce((a, p) => a + p.usage.output_tokens, 0);
  const usd = passes.reduce((a, p) => a + (p.usage.cost_usd ?? 0), 0);
  out.push(`## Reconcile passes (${model})`, '');
  out.push(`${passes.length} passes, ${tin} input and ${tout} output tokens in total; CLI cost $${usd.toFixed(4)} (CLI list prices, not Forge).`, '');
  out.push('| pass | at (UTC) | window tickets | clusters shown | in tokens | out tokens | CLI $ | proposed | applied | rejected |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const p of passes) {
    const ap = p.applied.filter((a) => a.status === 'applied').length;
    out.push(`| ${p.pass} | ${new Date(p.now).toISOString().slice(5, 16)} | ${p.windowTickets} | ${p.clustersShown} | ${p.usage.input_tokens} | ${p.usage.output_tokens} | ${(p.usage.cost_usd ?? 0).toFixed(4)} | ${p.proposed} | ${ap} | ${p.applied.length - ap}${p.error ? ` ERROR ${p.error.slice(0, 80)}` : ''} |`);
  }
  out.push('', `Projection at Forge prices, a pass ${proj.cadence} over a full 7-day window: input ≈ ${proj.inBase.toFixed(0)} + ${proj.inPerTicket.toFixed(1)} × tickets, output ≈ ${proj.outBase.toFixed(0)} + ${proj.outPerTicket.toFixed(2)} × tickets.`, '');
  out.push('| requests/day | tickets in window | passes/day | in tokens/pass | out tokens/pass | $/pass | $/day |', '|---|---|---|---|---|---|---|');
  for (const r of proj.rows) out.push(`| ${r.perDay} | ${r.windowTickets} | ${r.passesPerDay.toFixed(2)} | ${r.inTokens} | ${r.outTokens} | ${r.usdPerPass.toFixed(3)} | ${r.usdPerDay.toFixed(3)} |`);
  out.push('', '## Every proposal', '');
  for (const p of passes) {
    for (const a of p.applied) {
      const q = a.proposal;
      const ids = q.op === 'merge' ? q.cluster_ids.join(' + ') : `${q.ticket_ids.map((id) => `${id}[${label(id)}]`).join(', ')}${q.to_cluster ? ` -> ${q.to_cluster}` : ''}`;
      out.push(`- pass ${a.pass} **${a.status}** ${q.op} ${ids}: ${q.reason}${q.evidence_ids.length ? ` (evidence ${q.evidence_ids.slice(0, 8).map((id) => `${id}[${label(id)}]`).join(', ')})` : ''}${a.warnings.length ? ` WARN ${a.warnings.join('; ')}` : ''}${a.detail ? ` — ${a.detail}` : ''}`);
    }
  }
  return out.join('\n');
}
