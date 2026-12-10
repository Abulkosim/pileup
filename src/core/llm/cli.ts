// Local eval adapter: shells out to the `claude` CLI. Node only; never imported by the Forge app.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import type { Llm, LlmRequest, LlmUsage } from '../types.js';

export interface CliOptions {
  concurrency?: number;
  timeoutMs?: number;
  bin?: string;
  /** Working directory of the CLI; a neutral one keeps project files out of its context. Default: the OS temp dir. */
  cwd?: string;
  /** Called with the cost of calls that failed (for example over the per-call budget), which no cache sees. */
  onFailedCost?: (usd: number) => void;
}

/** A simple counting semaphore. */
export function limiter(n: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= n) await new Promise<void>((r) => queue.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

function run(bin: string, args: string[], stdin: string, timeoutMs: number, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // argv array, no shell: ticket text never reaches a shell parser.
    const p = spawn(bin, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new Error(`claude CLI timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    p.stdout.on('data', (d: Buffer) => (out += d.toString()));
    p.stderr.on('data', (d: Buffer) => (err += d.toString()));
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else {
        const e = new Error(`claude CLI exit ${code}: ${err.slice(0, 300)} ${out.slice(0, 300)}`) as Error & { costUsd?: number };
        try {
          const j = JSON.parse(out) as {
            total_cost_usd?: number;
            subtype?: string;
            num_turns?: number;
            usage?: { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number };
          };
          e.costUsd = j.total_cost_usd;
          const u = j.usage ?? {};
          e.message = `claude CLI exit ${code}: ${j.subtype ?? 'error'}, ${j.num_turns ?? '?'} turns, $${j.total_cost_usd ?? '?'}, in ${u.input_tokens ?? 0}+${u.cache_creation_input_tokens ?? 0} created+${u.cache_read_input_tokens ?? 0} read, out ${u.output_tokens ?? 0}`;
        } catch {
          // not JSON
        }
        reject(e);
      }
    });
    p.stdin.end(stdin);
  });
}

/**
 * The schema sent to the CLI without value constraints (pattern, maxItems, minItems, maxLength). The core's
 * sanitisers enforce those anyway. A normal structured-output call takes 2 CLI turns; the runaway calls (~300k billed
 * tokens) were all 3-turn calls, and a failed validation is one way to get a third turn. Fewer constraints, fewer
 * retries. (Probe: 1 runaway in 70 calls with the strict schema, 0 in 30 with the loose one; suggestive, not proof.)
 */
export function looseSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(looseSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (['pattern', 'maxItems', 'minItems', 'maxLength', 'minLength'].includes(k)) continue;
    out[k] = looseSchema(v);
  }
  return out;
}

/** Rough CLI list prices per 1M tokens (in, out), used only to size the per-call budget cap. */
const CLI_PRICE: [RegExp, number, number][] = [
  [/opus/, 5, 25],
  [/sonnet/, 3, 15],
  [/haiku/, 1, 5],
];

/**
 * Per-call budget cap: about 3x the expected cost of the request (input from its size, output allowance growing with
 * the input), with a floor. A normal signature call is ~$0.001; the cap stops a runaway from looping further, but
 * the turn that triggers the cap is already billed, so the cap cannot make that turn cheaper.
 */
export function budgetFor(req: LlmRequest, system: string): number {
  const inTok = (system.length + req.user.length + JSON.stringify(req.tool.parameters).length) / 3 + 1500;
  const outTok = Math.min(32_000, 1500 + inTok / 3);
  const [, pin, pout] = CLI_PRICE.find(([rx]) => rx.test(req.model)) ?? [/./, 5, 25];
  return Math.max(0.02, (3 * (inTok * pin + outTok * pout)) / 1e6);
}

export function cliLlm(opts: CliOptions = {}): Llm {
  const limit = limiter(opts.concurrency ?? 6);
  const bin = opts.bin ?? 'claude';
  const timeoutMs = opts.timeoutMs ?? 180_000;
  return {
    async callTool<T>(req: LlmRequest): Promise<{ args: T; usage: LlmUsage }> {
      // The CLI exposes one structured-output tool; the tool's description goes into the system prompt.
      const system = `${req.system}\n\nAnswer only through the structured output (${req.tool.name}): ${req.tool.description}`;
      const args = [
        '-p',
        '--model', req.model,
        '--system-prompt', system,
        '--tools', '',
        '--setting-sources', '',
        '--no-session-persistence',
        // No MCP servers and no skills: nothing but the structured-output tool can enter the context. The runaway
        // third turn (~300k billed tokens, $0.30 on Haiku, $2.50 on Opus) is the size of an MCP/skill catalogue.
        '--strict-mcp-config',
        '--disable-slash-commands',
        '--output-format', 'json',
        '--json-schema', JSON.stringify(looseSchema(req.tool.parameters)),
        // Guard against a runaway call (a rare third CLI turn that bills ~300k tokens). Scaled to the request.
        '--max-budget-usd', budgetFor(req, system).toFixed(3),
      ];
      const stdout = await limit(() => run(bin, args, req.user, timeoutMs, opts.cwd ?? tmpdir())).catch((e: Error & { costUsd?: number }) => {
        if (e.costUsd) opts.onFailedCost?.(e.costUsd);
        throw e;
      });
      const res = JSON.parse(stdout) as {
        is_error?: boolean;
        structured_output?: unknown;
        total_cost_usd?: number;
        num_turns?: number;
        usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
      };
      if (res.is_error || res.structured_output === undefined || res.structured_output === null) {
        throw new Error(`claude CLI returned no structured output: ${stdout.slice(0, 300)}`);
      }
      const u = res.usage ?? {};
      if ((res.total_cost_usd ?? 0) > budgetFor(req, system) / 2) {
        console.error(`warning: ${req.tool.name} call cost $${res.total_cost_usd}, ${res.num_turns} turns (${JSON.stringify(u)})`);
      }
      return {
        args: res.structured_output as T,
        usage: {
          input_tokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
          output_tokens: u.output_tokens ?? 0,
          cost_usd: res.total_cost_usd ?? 0,
        },
      };
    },
  };
}
