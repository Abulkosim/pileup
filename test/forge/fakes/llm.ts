// Fake of @forge/llm `chat`. It answers from the eval's LLM cache (eval/cache), keyed exactly as eval/cached-llm.ts
// keys it: sha256 of [model, system, user, tool]. No call reaches a real model; a cache miss throws and is counted.
//
// The app names requests by Jira key (DEMO-12); the eval named the same tickets T-012. Before hashing, keys in the
// prompt are rewritten to the eval ids, and ids in reconcile proposals are rewritten back, so the cache answers the
// prompts the app really builds.
//
// Like Forge, it rejects `temperature`/`top_p` for the models that do not take them (research/forge-build.md s5).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cacheKey } from '../../../eval/cached-llm.js';
import type { LlmRequest, ToolDef } from '../../../src/core/index.js';

const ACTIVE = new Set(['claude-haiku-5-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-4-6', 'claude-sonnet-5', 'claude-sonnet-5-5', 'claude-opus-4-6', 'claude-opus-4-7', 'claude-opus-4-8', 'claude-opus-5', 'claude-opus-5-5']);
const NO_SAMPLING = new Set(['claude-opus-4-7', 'claude-opus-4-8', 'claude-opus-5', 'claude-opus-5-5', 'claude-sonnet-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);

export class FakeForgeLlmError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class FakeLlm {
  cacheDir = join(process.cwd(), 'eval/cache');
  /** Jira key -> eval id, and back. */
  toDevId = new Map<string, string>();
  calls: { model: string; tool: string; hit: boolean }[] = [];
  misses: { model: string; tool: string; key: string }[] = [];
  /** When set, answers instead of the cache (return undefined to fall through). */
  scripted: ((req: LlmRequest) => unknown) | null = null;

  reset() {
    this.toDevId = new Map();
    this.calls = [];
    this.misses = [];
    this.scripted = null;
  }

  private toDev(s: string) {
    return this.toDevId.size ? s.replace(/\b[A-Z][A-Z0-9_]*-\d+\b/g, (k) => this.toDevId.get(k) ?? k) : s;
  }

  private fromDev(args: unknown): unknown {
    const back = new Map([...this.toDevId].map(([k, v]) => [v, k]));
    const walk = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'reason' ? x : walk(x)])) : typeof v === 'string' ? back.get(v) ?? v : v;
    return walk(args);
  }

  async chat(prompt: any) {
    if (!ACTIVE.has(prompt.model)) throw new FakeForgeLlmError(400, 'MODEL_NOT_FOUND', `model ${prompt.model} is not available`);
    if (NO_SAMPLING.has(prompt.model) && (prompt.temperature !== undefined || prompt.top_p !== undefined))
      throw new FakeForgeLlmError(400, 'INVALID_REQUEST', `temperature and top_p are not supported for ${prompt.model}`);
    const [sys, usr] = prompt.messages ?? [];
    const fn = prompt.tools?.[0]?.function;
    if (sys?.role !== 'system' || usr?.role !== 'user' || !fn || prompt.tool_choice?.function?.name !== fn.name) throw new FakeForgeLlmError(400, 'INVALID_REQUEST', 'unexpected prompt shape');
    const tool: ToolDef = { name: fn.name, description: fn.description, parameters: fn.parameters };
    const req: LlmRequest = { model: prompt.model, system: this.toDev(String(sys.content)), user: this.toDev(String(usr.content)), tool };
    let args: unknown;
    let usage = { input_tokens: 0, output_tokens: 0 };
    const scripted = this.scripted?.(req);
    if (scripted !== undefined) {
      args = scripted;
      this.calls.push({ model: req.model, tool: tool.name, hit: true });
    } else {
      const key = cacheKey(req);
      const file = join(this.cacheDir, `${key}.json`);
      if (!existsSync(file)) {
        this.misses.push({ model: req.model, tool: tool.name, key });
        this.calls.push({ model: req.model, tool: tool.name, hit: false });
        throw new FakeForgeLlmError(500, 'CACHE_MISS', `no cached answer for ${tool.name} (${key.slice(0, 12)})`);
      }
      const hit = JSON.parse(readFileSync(file, 'utf8')) as { args: unknown; usage: typeof usage };
      args = tool.name === 'propose_changes' ? this.fromDev(hit.args) : hit.args;
      usage = { input_tokens: hit.usage.input_tokens, output_tokens: hit.usage.output_tokens };
      this.calls.push({ model: req.model, tool: tool.name, hit: true });
    }
    return {
      choices: [{ finish_reason: 'tool_use', index: 0, message: { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', index: 0, function: { name: tool.name, arguments: args } }] } }],
      usage: { ...usage, total_tokens: usage.input_tokens + usage.output_tokens },
    };
  }
}

export const fakeLlm = new FakeLlm();
export const forgeLlmModule = { chat: (p: unknown) => fakeLlm.chat(p), stream: async () => { throw new Error('not faked'); }, list: async () => ({ models: [] }) };
