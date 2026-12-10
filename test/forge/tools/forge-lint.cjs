#!/usr/bin/env node
// Runs every client-side linter of `forge lint` (the @forge/lint version bundled with Forge CLI 16.1.0) without a
// Forge login: manifest schema and references, handler exports, LLM/SQL module rules, function timeouts, and the
// permission linter, which matches each requestJira call to the scopes the public Jira and JSM OpenAPI specs
// require (it downloads those specs from developer.atlassian.com; no login).
// Not covered: the server-side linter (needs a login and a registered app).
// Usage: node test/forge/tools/forge-lint.cjs   (from the repo root; build frontend/dist first)
const fs = require('fs');
const path = require('path');
const Module = require('module');
const YAML = require('yaml');

// @forge/lint parses with @typescript-eslint, which needs the TypeScript 5 JS API. The repo's own TypeScript is 7
// (native, no JS API), so point the parser at the TypeScript 5.9.2 that @forge/lint ships with.
const TS5 = path.join(path.dirname(require.resolve('@forge/lint/package.json')), 'node_modules/typescript');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === 'typescript' && parent?.filename?.includes(`${path.sep}@typescript-eslint${path.sep}`)) return resolve.call(this, TS5, parent, ...rest);
  return resolve.call(this, request, parent, ...rest);
};
const { lint, getClientSideLintersOnly, reportLintResults, problemCount } = require('@forge/lint');

const logger = { info: (...a) => console.log(...a), warn: (...a) => console.log(...a), error: (...a) => console.log(...a), debug: () => {}, trace: () => {} };
const statsig = { getDeprecatedRuntimes: async () => [] };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

(async () => {
  const manifest = YAML.parse(fs.readFileSync('manifest.yml', 'utf8'));
  const files = walk('src').filter((f) => /\.(ts|tsx|js)$/.test(f));
  const linters = await getClientSideLintersOnly(manifest, 'development', logger, statsig);
  const results = await lint(files, manifest, 'development', logger, statsig, { linters });
  reportLintResults(logger, results);
  const n = problemCount(results);
  console.log(JSON.stringify(n));
  process.exit(n.errors || n.warnings ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
