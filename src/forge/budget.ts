// The site's daily AI budget, and how model limits are waited out.
//
// Forge LLM is billed from the first token. Every call's cost is computed from the usage it returns, at Forge's
// prices, and added to the UTC day's total in SQL (table ai_spend; Forge SQL is per installation, so per site).
// Before each call, a day already at PILEUP_DAILY_BUDGET_USD (default 3) refuses with BudgetReached, a transient
// error: nothing is stored, and the job is pushed again for later (./jobs.ts) until the next UTC day.
//
// Forge LLM limits answer 429: FORGE_LLMS_TOKEN_LIMIT_EXCEEDED (500k tokens a minute per site and model), the
// 100 requests a minute per site, and FORGE_LLMS_USAGE_QUOTA_EXCEEDED ($1.00 an hour per app across installations,
// for apps without a paid plan, until the next UTC hour). llmWait says how long to wait for each.
import { TransientLlmError, type Llm, type LlmRequest } from '../core/index';
import { now } from './clock';
import * as repo from './repo';

/** USD per million tokens (input, output), Forge LLM prices. */
export const PRICES: Record<string, readonly [number, number]> = {
  'claude-haiku-5-5': [0.5, 2.5],
  'claude-sonnet-5-5': [2, 10],
};
/** A model not in PRICES is priced as the dearest Claude tier, so the budget never undercounts. */
const UNKNOWN_PRICE: readonly [number, number] = [5, 25];

export const DEFAULT_DAILY_BUDGET_USD = 3;

export function dailyBudgetUsd(): number {
  const v = Number(process.env.PILEUP_DAILY_BUDGET_USD);
  return process.env.PILEUP_DAILY_BUDGET_USD !== undefined && process.env.PILEUP_DAILY_BUDGET_USD.trim() !== '' && Number.isFinite(v) && v >= 0 ? v : DEFAULT_DAILY_BUDGET_USD;
}

/** Cost of one call in nano-dollars (integers keep the daily sum exact). */
export function costNanoUsd(model: string, usage: { input_tokens: number; output_tokens: number }): number {
  const [pin, pout] = PRICES[model] ?? UNKNOWN_PRICE;
  return Math.ceil((usage.input_tokens || 0) * pin * 1000 + (usage.output_tokens || 0) * pout * 1000);
}

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Seconds until the next UTC day (at least 1). */
export const secondsToNextDay = (ms: number) => Math.max(1, Math.ceil((DAY_MS - (ms % DAY_MS)) / 1000));
export const secondsToNextHour = (ms: number) => Math.max(1, Math.ceil((HOUR_MS - (ms % HOUR_MS)) / 1000));

export async function spentTodayUsd(ms = now()): Promise<number> {
  return (await repo.spentNanoUsd(utcDay(ms))) / 1e9;
}

export async function budgetReached(ms = now()): Promise<boolean> {
  return (await spentTodayUsd(ms)) >= dailyBudgetUsd();
}

/** The day's AI budget is used up: work waits for the next UTC day. */
export class BudgetReached extends TransientLlmError {
  constructor(readonly retryInSeconds: number) {
    super(`the site's daily AI budget ($${dailyBudgetUsd()}) is used up; work continues after midnight UTC`);
    this.name = 'BudgetReached';
  }
}

/** The model behind the budget: refuses once the day is spent, records what each call cost. */
export function withBudget(llm: Llm): Llm {
  return {
    async callTool<T>(req: LlmRequest) {
      const t = now();
      if (await budgetReached(t)) throw new BudgetReached(secondsToNextDay(t));
      const r = await llm.callTool<T>(req);
      await repo.addSpend(utcDay(t), costNanoUsd(req.model, r.usage), r.usage.input_tokens || 0, r.usage.output_tokens || 0);
      return r;
    },
  };
}

/**
 * How long a job waits after this model error, or null when it is not a budget or limit error. `requeue`: the wait
 * can be long (a day, an hour), so the job is pushed again instead of retried, which would use up its retries.
 */
export function llmWait(e: unknown, ms = now()): { seconds: number; requeue: boolean } | null {
  for (let x: unknown = e, i = 0; x && typeof x === 'object' && i < 5; x = (x as { cause?: unknown }).cause, i++) {
    if (x instanceof BudgetReached) return { seconds: x.retryInSeconds, requeue: true };
    const { status, code, message } = x as { status?: unknown; code?: unknown; message?: unknown };
    const text = `${typeof code === 'string' ? code : ''} ${typeof message === 'string' ? message : ''}`;
    if (/USAGE_QUOTA_EXCEEDED/i.test(text)) return { seconds: secondsToNextHour(ms), requeue: true };
    if (status === 429 || /TOKEN_LIMIT_EXCEEDED|RATE_LIMIT/i.test(text)) return { seconds: 60, requeue: false };
  }
  return null;
}
