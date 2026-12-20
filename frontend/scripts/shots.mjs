#!/usr/bin/env node
/**
 * Serve dist/ (plus the git-ignored local font) and screenshot every preview state
 * with headless Chromium into frontend/shots/.
 *
 * Run after `npx vite build`:  node scripts/shots.mjs [filter]
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FRONT = resolve(HERE, '..');
const DIST = join(FRONT, 'dist');
const FONTS = join(FRONT, '.local-fonts');
const OUT = join(FRONT, 'shots');
const CHROME =
	process.env.CHROME ??
	'/home/dev/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml' };

const server = createServer((req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	const file = path.startsWith('/.local-fonts/') ? join(FONTS, path.slice('/.local-fonts/'.length)) : join(DIST, path === '/' ? 'preview.html' : path);
	if (!file.startsWith(DIST) && !file.startsWith(FONTS)) return res.writeHead(403).end();
	if (!existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
	res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
	createReadStream(file).pipe(res);
});

const SIZES = [
	[1440, 900],
	[1024, 768],
];
const CASES = [
	['main', ''],
	['dark', 'theme=dark'],
	['empty', 'state=empty'],
	['loading', 'state=loading'],
	['error', 'state=error'],
	['long', 'state=long'],
	['empty-dark', 'state=empty&theme=dark'],
	['pile-forming', 'pile=G-dpd-parcel-count'],
	['pile-update-sent', 'pile=G-gls-it-events'],
	['pile-verifying', 'pile=G-gls-de-labels'],
	['pile-cleared', 'pile=G-shopify-orders&theme=dark'],
	['error-dark', 'state=error&theme=dark'],
	['denied', 'denied=1'],
	['setting-up', 'setup=1'],
	['proposal-new-pile', 'proposals=new'],
	// The in-app demo load on an empty project, and today's AI budget used up.
	['demo-offer', 'demo=offer'],
	['demo-offer-dark', 'demo=offer&theme=dark'],
	['demo-loading', 'demo=loading'],
	['demo-loading-dark', 'demo=loading&theme=dark'],
	['demo-blocked', 'demo=blocked&state=empty'],
	['budget', 'budget=1'],
	// Everyone in a pile has heard from us.
	['told', 'state=told'],
];
// The two smaller surfaces, at the width Jira gives them.
const SMALL = [
	['panel-in-pile', 'surface=panel&issue=T-090', [400, 640]],
	['panel-verifying-dark', 'surface=panel&issue=T-058&theme=dark', [400, 640]],
	['panel-forming', 'surface=panel&issue=T-088', [400, 640]],
	['panel-one-off', 'surface=panel&issue=T-091', [400, 640]],
	['portal-grouped', 'surface=portal&request=T-090', [600, 460]],
	['portal-told-fr', 'surface=portal&request=T-081&lang=fr', [600, 460]],
	['portal-told-es-dark', 'surface=portal&request=T-058&lang=es&theme=dark', [600, 460]],
	['portal-own', 'surface=portal&request=T-091', [600, 460]],
	// How many other customers reported it: one (singular in each language) and none.
	['portal-one-other', 'surface=portal&request=T-090&others=1', [600, 460]],
	['portal-one-other-fr', 'surface=portal&request=T-090&others=1&lang=fr', [600, 460]],
	['portal-one-other-es', 'surface=portal&request=T-090&others=1&lang=es', [600, 460]],
	['portal-no-others', 'surface=portal&request=T-090&others=0', [600, 460]],
	['panel-denied', 'surface=panel&issue=T-090&denied=1', [400, 640]],
	['panel-setting-up', 'surface=panel&issue=T-090&setup=1', [400, 640]],
	['panel-not-read', 'surface=panel&issue=T-999', [400, 640]],
	['portal-denied-fr', 'surface=portal&request=T-090&denied=1&lang=fr', [600, 460]],
];

const filter = process.argv[2];
mkdirSync(OUT, { recursive: true });
const run = promisify(execFile);
server.listen(0, '127.0.0.1', async () => {
	const { port } = server.address();
	const made = [];
	try {
		for (const [name, query] of CASES) {
			if (filter && !name.includes(filter)) continue;
			for (const [w, h] of SIZES) {
				const file = join(OUT, `${name}-${w}x${h}.png`);
				const url = `http://127.0.0.1:${port}/preview.html${query ? `?${query}` : ''}`;
				await run(
					CHROME,
					[
						'--headless',
						'--no-sandbox',
						'--hide-scrollbars',
						'--force-device-scale-factor=1',
						`--window-size=${w},${h}`,
						'--virtual-time-budget=3000',
						`--screenshot=${file}`,
						url,
					],
					{ timeout: 60000 },
				);
				made.push(file);
			}
		}
		for (const [name, query, [w, h]] of SMALL) {
			if (filter && !name.includes(filter)) continue;
			const file = join(OUT, `${name}-${w}x${h}.png`);
			await run(CHROME, ['--headless', '--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${w},${h}`, '--virtual-time-budget=3000', `--screenshot=${file}`, `http://127.0.0.1:${port}/preview.html?${query}`], { timeout: 60000 });
			made.push(file);
		}
	} finally {
		server.close();
	}
	for (const f of made) console.log(f);
});
