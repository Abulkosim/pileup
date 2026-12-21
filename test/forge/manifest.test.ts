// manifest.yml against the Forge CLI's own manifest JSON schema (@forge/manifest 13.10.0, bundled with CLI 16.1.0),
// the client-side `forge lint` rules that need no network, and the cross-references neither of them checks.
// The permission (scope) linter downloads the public OpenAPI specs, so it runs in test/forge/tools/forge-lint.cjs.
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { existsSync, readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import YAML from 'yaml';

vi.mock('@forge/sql', async () => (await import('./fakes/sql.js')).forgeSqlModule);
vi.mock('@forge/llm', async () => (await import('./fakes/llm.js')).forgeLlmModule);
vi.mock('@forge/events', async (importOriginal) => ({ ...(await importOriginal<typeof import('@forge/events')>()), Queue: (await import('./fakes/events.js')).FakeQueue }));

import * as handlers from '../../src/forge/index.js';

const ROOT = process.cwd();
const text = readFileSync(join(ROOT, 'manifest.yml'), 'utf8');
const manifest = YAML.parse(text);
const schemaPath = join(ROOT, 'node_modules/@forge/manifest/out/schema/manifest-schema.json');
const require = createRequire(import.meta.url);

// The published schema (still true in @forge/manifest 13.11.0) has no app.rovo, although `forge lint` in CLI 16.2.0
// requires it for rovo:mcp. Leave it out of the schema check and check it against the documented limits instead.
const { rovo, ...appWithoutRovo } = manifest.app;
const schemaManifest = { ...manifest, app: appWithoutRovo };

function validator() {
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  return ajv.compile(JSON.parse(readFileSync(schemaPath, 'utf8')));
}

describe('manifest.yml', () => {
  it('is checked against the schema of @forge/manifest 13.10.0', () => {
    expect(JSON.parse(readFileSync(join(ROOT, 'node_modules/@forge/manifest/package.json'), 'utf8')).version).toBe('13.10.0');
  });

  it('passes the Forge CLI manifest JSON schema', () => {
    const validate = validator();
    const ok = validate(schemaManifest);
    expect(validate.errors ?? []).toEqual([]);
    expect(ok).toBe(true);
  });

  it('the schema check catches mistakes (negative controls)', () => {
    const validate = validator();
    const bad = (mutate: (m: any) => void) => {
      const m = structuredClone(schemaManifest);
      mutate(m);
      return validate(m);
    };
    // Gap: the JSON schema does not reject an unknown module key such as the tutorial's typo. The full-manifest
    // linter (last test below, and test/forge/tools/forge-lint.cjs) does: "invalid value ... in modules".
    expect(bad((m) => (m.modules['jiraServiceMangement:queuePage'] = m.modules['jiraServiceManagement:queuePage']))).toBe(true);
    expect(bad((m) => (m.modules.scheduledTrigger[0].interval = 'minute'))).toBe(false);
    expect(bad((m) => delete m.modules.consumer[0].queue)).toBe(false);
    expect(bad((m) => (m.modules['rovo:agent'][0].name = 'x'.repeat(31)))).toBe(false);
  });

  it('describes the app to Rovo within the documented limits', () => {
    expect(Object.keys(rovo).sort()).toEqual(['description', 'keywords', 'tag']);
    expect(rovo.tag).toMatch(/^[a-z]{1,8}$/);
    expect(rovo.description.length).toBeGreaterThan(0);
    expect(rovo.description.length).toBeLessThanOrEqual(100);
    expect(rovo.keywords.length).toBeGreaterThan(0);
    expect(rovo.keywords.join('').length).toBeLessThanOrEqual(50);
  });

  it('has the modules the build asks for', () => {
    const mods = manifest.modules;
    expect(mods['jiraServiceManagement:queuePage'][0].resource).toBe('ui');
    expect(manifest.resources).toEqual([{ key: 'ui', path: 'frontend/dist' }]);
    expect(mods['jira:issueContext'][0].displayConditions).toEqual({ projectType: 'service_desk' });
    expect(mods['jiraServiceManagement:portalRequestViewAction']).toHaveLength(1);
    expect(mods.trigger[0].events).toEqual(['avi:jira:created:issue', 'avi:jira:commented:issue', 'avi:jira:deleted:issue', 'avi:jira:updated:issue']);
    expect(mods['jira:entityProperty']).toEqual([expect.objectContaining({ propertyKey: 'pileup.incident', entityType: 'issue' })]);
    expect(mods.consumer.map((c: { queue: string }) => c.queue)).toContain('pileup-llm');
    expect(mods.scheduledTrigger).toHaveLength(1);
    expect(mods.sql).toHaveLength(1);
    expect(mods.llm).toEqual([{ key: 'pileup-llm', model: ['claude'] }]);
    const actions = ['list-piles', 'explain-request', 'draft-update', 'propose-fold'];
    expect(mods.action.map((a: { key: string }) => a.key)).toEqual(actions);
    expect(mods['rovo:agent'][0].actions).toEqual(actions);
    expect(mods['rovo:mcp'][0].tools).toEqual(actions);
    expect(mods.action.filter((a: { actionVerb: string }) => a.actionVerb !== 'GET').map((a: { key: string }) => a.key)).toEqual(['propose-fold']);
  });

  it('every referenced function exists and every handler is an exported function of src/forge/index.ts', () => {
    const fns = new Map<string, string>(manifest.modules.function.map((f: { key: string; handler: string }) => [f.key, f.handler]));
    const refs: string[] = [];
    for (const [type, list] of Object.entries<any[]>(manifest.modules)) {
      if (type === 'function') continue;
      for (const m of list) {
        if (m.function) refs.push(m.function);
        if (m.resolver?.function) refs.push(m.resolver.function);
      }
    }
    for (const r of refs) expect(fns.has(r), r).toBe(true);
    for (const [key, handler] of fns) {
      expect(key.length, key).toBeLessThanOrEqual(23);
      const [file, method] = handler.split('.') as [string, string];
      expect(file).toBe('forge/index');
      expect(typeof (handlers as Record<string, unknown>)[method], handler).toBe('function');
    }
    // The portal gets its own resolver function: customers can reach getRequestStatus only.
    expect(manifest.modules['jiraServiceManagement:portalRequestViewAction'][0].resolver.function).toBe('portal-resolver');
    // Functions that call Forge LLM for long jobs are consumer-only with 900 s, so inference gets 5 minutes.
    expect(manifest.modules.function.find((f: { key: string }) => f.key === 'llm-worker').timeoutSeconds).toBe(900);
  });

  it('every scope carries a comment that says why', () => {
    const lines = text.split('\n');
    for (const scope of manifest.permissions.scopes as string[]) {
      const i = lines.findIndex((l) => l.trim() === `- ${scope}`);
      expect(i, scope).toBeGreaterThan(0);
      expect(lines[i - 1]!.trim().startsWith('#'), scope).toBe(true);
    }
    expect(manifest.permissions.scopes).toEqual(['read:jira-work', 'write:jira-work', 'read:servicedesk-request', 'write:servicedesk-request', 'manage:servicedesk-customer']);
    expect(manifest.permissions.external).toBeUndefined(); // no egress: keeps Runs on Atlassian
  });

  it('passes the offline client-side forge lint rules', async () => {
    // @typescript-eslint inside @forge/lint needs the TypeScript 5 JS API; the repo's TypeScript 7 has none.
    const ts5 = join(dirname(require.resolve('@forge/lint/package.json')), 'node_modules/typescript');
    const M = Module as unknown as { _resolveFilename: (r: string, p: { filename?: string }, ...rest: unknown[]) => string };
    const orig = M._resolveFilename;
    M._resolveFilename = function (r, p, ...rest) {
      return orig.call(this, r === 'typescript' && p?.filename?.includes(`${sep}@typescript-eslint${sep}`) ? ts5 : r, p, ...rest);
    };
    try {
      const { lint, getClientSideLintersOnly } = require('@forge/lint');
      const quiet = { info() {}, warn() {}, error() {}, debug() {}, trace() {} };
      const statsig = { getDeprecatedRuntimes: async () => [] };
      const all = await getClientSideLintersOnly(manifest, 'development', quiet, statsig);
      const offline = all.filter((l: object) => l.constructor.name !== 'PermissionLinter');
      expect(all.length - offline.length).toBe(1);
      const files = ['src/forge/index.ts', 'src/forge/jira.ts', 'src/forge/llm.ts', 'src/forge/db.ts', 'src/forge/schema.ts', 'src/forge/jobs.ts', 'src/forge/rovo.ts', 'src/forge/resolvers.ts'];
      const results = await lint(files, manifest, 'development', quiet, statsig, { linters: offline });
      const problems = results.flatMap((r: { file: string; errors: { message: string }[]; warnings: { message: string }[] }) => [...r.errors, ...r.warnings].map((x) => `${r.file}: ${x.message}`));
      // frontend/dist is build output (gitignored); without a build, its absence is the only allowed finding.
      const allowed = existsSync(join(ROOT, 'frontend/dist/index.html')) ? [] : problems.filter((p: string) => /frontend\/dist/.test(p));
      expect(problems.filter((p: string) => !allowed.includes(p))).toEqual([]);
    } finally {
      M._resolveFilename = orig;
    }
  }, 60_000);
});
