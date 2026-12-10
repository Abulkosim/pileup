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
          e.costUsd = (JSON.parse(out) as { total_cost_usd?: number }).total_cost_usd;
        } catch {
          // not JSON
        }
        reject(e);
      }
    });
    p.stdin.end(stdin);
  });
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
        '--output-format', 'json',
        '--json-schema', JSON.stringify(req.tool.parameters),
        // Guard against a runaway call (seen once: a Haiku call billed 295k input tokens).
        '--max-budget-usd', String(/opus/.test(req.model) ? 5 : 0.05),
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
      if ((res.total_cost_usd ?? 0) > 0.05 && !/opus/.test(req.model)) {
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
