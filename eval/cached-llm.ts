// Disk cache around an Llm, keyed by sha256 of (model, system, user, tool). Reruns are free and deterministic.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Llm, LlmRequest, LlmUsage } from '../src/core/types.js';

export interface CostLedger {
  freshCalls: number;
  cachedCalls: number;
  freshCostUsd: number;
  /** Cost of all calls this run, cached ones counted at the price they had when first made. */
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  /** Cost of calls that failed and were retried. */
  failedCostUsd: number;
}

export const newLedger = (): CostLedger => ({ freshCalls: 0, cachedCalls: 0, freshCostUsd: 0, totalCostUsd: 0, inputTokens: 0, outputTokens: 0, failedCostUsd: 0 });

export function cacheKey(req: LlmRequest): string {
  return createHash('sha256').update(JSON.stringify([req.model, req.system, req.user, req.tool])).digest('hex');
}

/**
 * `salt` re-draws the named tools only (a fresh sample of, say, the reconcile call) while the rest stays cached.
 */
export function cachedLlm(inner: Llm, dir: string, ledger: CostLedger, salt?: { value: string; tools: string[] }): Llm {
  mkdirSync(dir, { recursive: true });
  return {
    async callTool<T>(req: LlmRequest): Promise<{ args: T; usage: LlmUsage }> {
      const salted = salt && salt.tools.includes(req.tool.name) ? `-${salt.value}` : '';
      const file = join(dir, `${cacheKey(req)}${salted}.json`);
      let hit: { args: T; usage: LlmUsage } | undefined;
      if (existsSync(file)) {
        hit = JSON.parse(readFileSync(file, 'utf8')) as { args: T; usage: LlmUsage };
        ledger.cachedCalls++;
      } else {
        hit = await inner.callTool<T>(req);
        // Only successful calls are cached; a failure is retried fresh.
        writeFileSync(file, JSON.stringify({ model: req.model, tool: req.tool.name, args: hit.args, usage: hit.usage }));
        ledger.freshCalls++;
        ledger.freshCostUsd += hit.usage.cost_usd ?? 0;
      }
      ledger.totalCostUsd += hit.usage.cost_usd ?? 0;
      ledger.inputTokens += hit.usage.input_tokens;
      ledger.outputTokens += hit.usage.output_tokens;
      return hit;
    },
  };
}
