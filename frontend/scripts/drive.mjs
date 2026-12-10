#!/usr/bin/env node
/**
 * Drive the STORY in headless Chromium over the DevTools protocol and screenshot each step:
 * select the slow pile, send the update, verify orders, move with j/k, fold with f, pull out with x.
 *
 * Run after `npx vite build`:  node scripts/drive.mjs
 */
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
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
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const server = createServer((req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	const file = path.startsWith('/.local-fonts/') ? join(FONTS, path.slice(14)) : join(DIST, path);
	if (!existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
	res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
	createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const chrome = spawn(CHROME, ['--headless', '--no-sandbox', '--hide-scrollbars', '--remote-debugging-port=0', '--window-size=1440,900', 'about:blank']);
const wsUrl = await new Promise((ok, no) => {
	let buf = '';
	chrome.stderr.on('data', (d) => {
		buf += d;
		const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
		if (m) ok(m[1]);
	});
	setTimeout(() => no(new Error('no devtools url')), 15000);
});
const browserWs = new WebSocket(wsUrl);
await new Promise((r) => browserWs.addEventListener('open', r));
let id = 0;
const pending = new Map();
browserWs.addEventListener('message', (e) => {
	const msg = JSON.parse(e.data);
	if (msg.id && pending.has(msg.id)) {
		pending.get(msg.id)(msg);
		pending.delete(msg.id);
	}
});
const send = (method, params = {}, sessionId) =>
	new Promise((ok, no) => {
		const n = ++id;
		pending.set(n, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
		browserWs.send(JSON.stringify({ id: n, method, params, sessionId }));
	});

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const s = (m, p) => send(m, p, sessionId);
await s('Page.enable');
await s('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = async (expr) => (await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
const shot = async (name) => {
	const { data } = await s('Page.captureScreenshot', { format: 'png' });
	const file = join(OUT, `story-${name}.png`);
	writeFileSync(file, Buffer.from(data, 'base64'));
	console.log(file);
};
const clickText = async (text, sel = 'button') => {
	const ok = await evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(b => b.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`);
	if (!ok) throw new Error(`no ${sel} starting with "${text}"`);
	await wait(400);
};
const key = async (k) => {
	await s('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k, code: `Key${k.toUpperCase()}` });
	await s('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: `Key${k.toUpperCase()}` });
	await wait(300);
};
const check = async (label, expr) => {
	const v = await evaluate(expr);
	console.log(`${v ? 'ok  ' : 'FAIL'} ${label}`);
	if (!v) process.exitCode = 1;
};

/**
 * Every visible text node must be whole: no "…" at its end and no ancestor that clips it
 * (ellipsis, line clamp, or nowrap with hidden overflow). Returns the offending texts.
 */
const CLIPPED = `(() => {
	const bad = new Set();
	const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (w.nextNode()) {
		const txt = w.currentNode.textContent.trim();
		const el = w.currentNode.parentElement;
		if (!txt || !el || el.closest('textarea, svg, script, style, [aria-hidden="true"]')) continue;
		const r = el.getBoundingClientRect();
		if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
		let sr = false;
		for (let a = el; a && a !== document.body; a = a.parentElement) if (a.getBoundingClientRect().width <= 2) sr = true;
		if (sr) continue; // visually hidden text for screen readers
		if (txt.endsWith('…') || txt.endsWith('...')) bad.add('ends in …: ' + txt);
		for (let a = el; a && a !== document.body; a = a.parentElement) {
			const s = getComputedStyle(a);
			const wide = a.scrollWidth > a.clientWidth + 1;
			const tall = a.scrollHeight > a.clientHeight + 1;
			const ellipsis = s.textOverflow === 'ellipsis' && wide;
			const clamp = s.webkitLineClamp && s.webkitLineClamp !== 'none' && tall;
			const cut = s.whiteSpace === 'nowrap' && wide && s.overflowX !== 'visible';
			if (ellipsis || clamp || cut) { bad.add('clipped: ' + a.textContent.trim().slice(0, 70)); break; }
		}
	}
	return [...bad];
})()`;

mkdirSync(OUT, { recursive: true });
try {
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html` });
	await wait(2500);
	await check('slow pile selected first', `document.querySelector('#pile-title')?.textContent.includes('Colissimo')`);

	// 0. Drafts survive switching piles: edit, go away with j, come back with k.
	await evaluate(`(() => { const t = document.querySelector('textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, t.value + ' Merci.'); t.dispatchEvent(new Event('input', { bubbles: true })); t.blur(); })()`);
	await wait(200);
	await key('j');
	await key('k');
	await check('draft kept after switching piles', `document.querySelector('textarea')?.value.endsWith(' Merci.')`);

	// 1. Send one update, in each requester's language.
	await clickText('Send to 7 requesters');
	await check('send waits with an Undo first', `document.body.textContent.includes('Sending update 1 to 7 requesters') && !document.body.textContent.includes('Update 1 sent')`);
	await shot('0-sending');
	await clickText('Send now');
	await check('pile moves to Update sent', `document.querySelector('#pile-title').parentElement.parentElement.textContent.includes('Update sent')`);
	await check('flag confirms languages', `document.body.textContent.includes('Each in their own language: FR 5 · EN 1 · ES 1')`);
	await shot('1-sent');

	// 2. Verify orders: tick two requests as moving; slivers turn green.
	await clickText('Start verifying orders');
	await evaluate(`(() => { const boxes = [...document.querySelectorAll('input[type=checkbox]')]; boxes.slice(0, 2).forEach(b => b.click()); return boxes.length; })()`);
	await wait(500);
	await check('two orders verified', `document.body.textContent.includes('2 of 9 requests have a moving order')`);
	await shot('2-verifying');

	// 2b. j to GLS Italy: its 8 untold requesters get a follow-up draft.
	await evaluate(`document.activeElement?.blur()`);
	await key('j');
	await clickText('Write update 2');
	await check('follow-up draft for the untold', `document.body.textContent.includes('Update 2, draft for 8 requesters not told yet')`);
	await shot('2b-follow-up');
	await key('k');

	// 3. Keyboard: k to the forming pile, f to fold it.
	await evaluate(`document.activeElement?.blur()`);
	await key('k');
	await check('k moves to the forming pile', `document.querySelector('#pile-title').textContent.includes('DPD')`);
	await key('f');
	await check('f folds it into an incident', `document.querySelector('#pile-title').parentElement.parentElement.textContent.includes('Incident')`);
	await shot('3-folded');

	// 4. j twice to the GLS Germany pile, focus a request and pull it out with x.
	await key('j');
	await key('j');
	await key('j');
	await check('focus follows j to the lane', `document.activeElement?.dataset?.pileId === 'G-gls-de-labels'`);
	await check('j moves down to GLS Germany', `document.querySelector('#pile-title').textContent.includes('GLS Germany')`);
	await evaluate(`document.querySelector('[data-member-id]').focus()`);
	await key('x');
	await check('x pulls the request out (24 left)', `document.querySelector('[data-pile-id="G-gls-de-labels"]').getAttribute('aria-label').includes(' 24 requests')`);
	await check('focus stays in the list after x', `!!document.activeElement?.dataset?.memberId`);
	await shot('4-pulled-out');
	await clickText('Undo', 'button');
	await check('Undo puts it back (25)', `document.querySelector('[data-pile-id="G-gls-de-labels"]').getAttribute('aria-label').includes(' 25 requests')`);

	// 5. Window toggle keeps lane heights: measure before and after.
	const h1 = await evaluate(`document.querySelector('#arrivals-title').closest('section').getBoundingClientRect().height`);
	await clickText('72 h');
	const h2 = await evaluate(`document.querySelector('#arrivals-title').closest('section').getBoundingClientRect().height`);
	console.log(`${h1 === h2 ? 'ok  ' : 'FAIL'} strip height unchanged by window toggle (${h1} → ${h2})`);
	await shot('5-72h');
	// The clip check must catch a clipped line, or its green results mean nothing.
	const selfTest = await evaluate(`(() => { const d = document.createElement('div'); d.style.cssText = 'width:40px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'; d.textContent = 'a line far too long for its box'; document.body.append(d); const r = ${CLIPPED}; d.remove(); return r.length; })()`);
	console.log(`${selfTest ? 'ok  ' : 'FAIL'} clip check catches a clipped line (self-test)`);
	if (!selfTest) process.exitCode = 1;
	const afterStory = await evaluate(CLIPPED);
	console.log(`${afterStory.length ? 'FAIL' : 'ok  '} no clipped text after the story${afterStory.length ? `: ${afterStory.join(' | ')}` : ''}`);
	if (afterStory.length) process.exitCode = 1;

	// 6. Truncation class: every state, both sizes, light and dark.
	const STATES = ['', 'theme=dark', 'state=empty', 'state=error', 'state=long', 'state=long&theme=dark', 'pile=G-dpd-parcel-count', 'pile=G-gls-it-events', 'pile=G-gls-de-labels', 'pile=G-shopify-orders'];
	for (const [w, h] of [[1440, 900], [1024, 768]]) {
		await s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
		for (const q of STATES) {
			await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html${q ? `?${q}` : ''}` });
			await wait(1800);
			const bad = await evaluate(CLIPPED);
			console.log(`${bad.length ? 'FAIL' : 'ok  '} no clipped text · ${w}x${h} · ${q || 'main'}${bad.length ? `: ${bad.join(' | ')}` : ''}`);
			if (bad.length) process.exitCode = 1;
		}
	}
} finally {
	chrome.kill();
	server.close();
	browserWs.close();
}
