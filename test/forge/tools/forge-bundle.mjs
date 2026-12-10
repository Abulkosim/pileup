#!/usr/bin/env node
// Builds the backend the way `forge deploy` does: the webpack config of @forge/bundler 7.4.0 (the bundler of Forge
// CLI 16.1.0, NodeBundler.getConfigs), one entry per handler file (src/forge/index), into a temp dir. Then loads
// the bundle with a stub Forge runtime and checks every handler named in manifest.yml is an exported function.
// Usage: node test/forge/tools/forge-bundle.mjs   (from the repo root)
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
// Forge CLI ships ts-loader with TypeScript 5.9; the repo's own TypeScript 7 has no JS API. Point ts-loader at 5.9.
const ts5 = path.join(path.dirname(require.resolve('@forge/lint/package.json')), 'node_modules/typescript');
const orig = Module._resolveFilename;
Module._resolveFilename = function (r, p, ...rest) {
  return orig.call(this, r === 'typescript' && p?.filename?.includes(`${path.sep}ts-loader${path.sep}`) ? ts5 : r, p, ...rest);
};

const { getCommonWebpackConfig } = await import('@forge/bundler/out/config/common.js');
const webpack = (await import('webpack')).default;
const YAML = require('yaml');

const appDirectory = process.cwd();
const manifest = YAML.parse(fs.readFileSync('manifest.yml', 'utf8'));
const files = [...new Set(manifest.modules.function.map((f) => f.handler.split('.')[0]))];
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pileup-bundle-'));
const cfg = getCommonWebpackConfig({ appDirectory, entryPoints: files.map((name) => ({ name, path: path.resolve(appDirectory, 'src', name) })) });
cfg.target = 'node18';
cfg.output.filename = '[name].cjs';
cfg.output.path = out;
cfg.module.rules.push({ test: /\.m?js$/, resolve: { fullySpecified: false } });
const stats = await new Promise((res, rej) => webpack(cfg, (e, s) => (e ? rej(e) : res(s))));
const info = stats.toJson({ all: false, errors: true, warnings: true });
for (const e of info.errors) console.log('ERROR', e.message.split('\n')[0]);
for (const w of info.warnings) console.log('WARNING', w.message.split('\n')[0]);
if (info.errors.length) process.exit(1);

globalThis.__forge_runtime__ = { proxy: {}, lambdaContext: {}, metrics: { counter: () => ({ incr() {} }) } };
let missing = 0;
for (const f of manifest.modules.function) {
  const [file, method] = f.handler.split('.');
  const mod = require(path.join(out, `${file}.cjs`));
  const ok = typeof mod[method] === 'function';
  if (!ok) missing++;
  console.log(`${ok ? 'ok     ' : 'MISSING'} ${f.key} -> ${f.handler}`);
}
console.log(`bundle ${out} (${fs.statSync(path.join(out, `${files[0]}.cjs`)).size} bytes)`);
process.exit(missing ? 1 : 0);
