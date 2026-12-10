import { describe, expect, it } from 'vitest';
import { budgetFor, looseSchema } from '../src/core/llm/cli.js';
import { SIGNATURE_SYSTEM, SIGNATURE_TOOL } from '../src/core/signature.js';

describe('cli adapter helpers', () => {
  it('looseSchema drops value constraints but keeps structure and enums', () => {
    const s = looseSchema({ type: 'object', properties: { a: { type: 'string', pattern: '^x$', enum: ['x'] }, b: { type: 'array', items: { type: 'string' }, maxItems: 3 } } });
    expect(s).toEqual({ type: 'object', properties: { a: { type: 'string', enum: ['x'] }, b: { type: 'array', items: { type: 'string' } } } });
  });
  it('budget cap scales with the request and the model', () => {
    const sig = budgetFor({ system: '', user: 'x'.repeat(1200), tool: SIGNATURE_TOOL, model: 'claude-haiku-5-5' }, SIGNATURE_SYSTEM);
    expect(sig).toBeGreaterThan(0.02);
    expect(sig).toBeLessThan(0.1);
    const big = (m: string) => budgetFor({ system: '', user: 'x'.repeat(90_000), tool: SIGNATURE_TOOL, model: m }, SIGNATURE_SYSTEM);
    expect(big('claude-haiku-5-5')).toBeLessThan(big('claude-sonnet-5-5'));
    expect(big('claude-sonnet-5-5')).toBeLessThan(big('claude-opus-5-5'));
  });
});
