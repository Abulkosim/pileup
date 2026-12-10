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
	// The send runs in the background: progress comes from getSendStatus, polled every 2 s.
	await check('send shows real progress', `/Update 1 queued|Posting update 1: \\d of 7/.test(document.body.textContent)`);
	await shot('1a-send-progress');
	await wait(6500);
	await check('send finishes: posted to 7 of 7', `document.body.textContent.includes('Update 1 posted to 7 of 7 requesters')`);
	await check('flag confirms the send', `document.body.textContent.includes('Update 1 sent to 7 requesters')`);
	await shot('1-sent');

	// 2. Verify orders: tick two requests as moving; slivers turn green.
	await clickText('Start verifying orders');
	await evaluate(`(() => { const boxes = [...document.querySelectorAll('input[type=checkbox]')]; boxes.slice(0, 2).forEach(b => b.click()); return boxes.length; })()`);
	await wait(500);
	await check('two orders verified', `document.body.textContent.includes('2 of 9 requests have a moving order')`);
	await shot('2-verifying');
	// Clear stays off until every order is verified; then clearPile closes the pile.
	await check('Clear is disabled while orders wait', `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Clear the pile')?.disabled === true`);
	await evaluate(`[...document.querySelectorAll('input[type=checkbox]')].filter(b => !b.checked).forEach(b => b.click())`);
	await wait(400);
	await clickText('Clear the pile');
	await check('clearPile closes the verified pile', `document.querySelector('#pile-title').parentElement.parentElement.textContent.includes('Cleared') && document.body.textContent.includes('Pile cleared')`);

	// A summary opens the request's full text (getRequest when the view cut it).
	await clickText('RE FB-4902 toujours en attente', 'button');
	await check('summary reveals the full request text', `document.querySelector('[data-desc-for="T-090"]')?.textContent.includes('sender customs ID: missing')`);
	await clickText('RE FB-4902 toujours en attente', 'button');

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
	await clickText('Unfold');
	await check('Unfold (resolver) makes it a proposed pile again', `document.querySelector('#pile-title').parentElement.parentElement.textContent.includes('Forming') && document.body.textContent.includes('Unfolded')`);
	await key('f');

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

	// 5b. Held proposals sit on the pile they would change, quiet, with the reason and Accept/Decline.
	await s('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html` });
	await wait(2000);
	await check('title row says a proposal waits', `document.body.textContent.includes('1 proposal to review')`);
	await check('no proposal note on an unrelated pile', `!document.querySelector('[data-proposal-id]')`);
	await clickText('1 proposal to review');
	await check('the link opens the pile it would change', `document.querySelector('#pile-title').textContent.includes('GLS Germany')`);
	await check('note names the move, the reason and why it was held', `(() => { const n = document.querySelector('[data-proposal-id="demo-p1"]'); return !!n && n.textContent.includes('Move T-085') && n.textContent.includes('Names GLS') && n.textContent.includes('Held for you: countries differ (DE vs GB)'); })()`);
	await shot('6-proposal');
	await clickText('Decline');
	await check('decline removes the note and says so', `!document.querySelector('[data-proposal-id]') && document.body.textContent.includes('Proposal declined') && !document.body.textContent.includes('proposal to review')`);
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?pile=G-gls-de-labels` });
	await wait(2000);
	await clickText('Accept');
	await check('accept removes the note and says so', `!document.querySelector('[data-proposal-id]') && document.body.textContent.includes('Proposal accepted')`);

	// 5c. Issue-context panel, about 400 px wide.
	await s('Emulation.setDeviceMetricsOverride', { width: 400, height: 640, deviceScaleFactor: 1, mobile: false });
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=panel&issue=T-090` });
	await wait(1500);
	await check('panel: pile, size and why for this request', `(() => { const t = document.body.textContent; return t.includes('This request is in a pile') && t.includes('Colissimo refuses US DDP') && t.includes('9 requests from 6 clients') && t.includes('sender customs ID: missing') && t.includes('has not been told yet'); })()`);
	await clickText('Open Pileup');
	await check('panel: Open Pileup goes to the queue page (preview says so)', `document.body.textContent.includes('this opens the Pileup queue page')`);
	await shot('7-panel');
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=panel&issue=T-091` });
	await wait(1500);
	await check('panel: a one-off says it is not in a pile', `document.body.textContent.includes('Not in a pile') && document.body.textContent.includes('T-091')`);

	// 5d. Customer portal action, about 600 px wide.
	await s('Emulation.setDeviceMetricsOverride', { width: 600, height: 460, deviceScaleFactor: 1, mobile: false });
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=portal&request=T-081` });
	await wait(1500);
	await check('portal: plain status with the updates received', `document.body.textContent.includes('part of a known problem') && document.body.textContent.includes('one update from us')`);
	await clickText('My orders are moving');
	await wait(700);
	await check('portal: "moving" is acknowledged', `document.body.textContent.includes('Thank you, the team knows. They check your orders')`);
	await shot('8-portal-answered');
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=portal&request=T-081&portal=fail&lang=fr` });
	await wait(1500);
	await clickText('Toujours bloqué');
	await wait(700);
	await check('portal: a failed answer says how to reach the team (FR)', `document.body.textContent.includes('Le message n’est pas parti')`);
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=portal&request=T-091` });
	await wait(1500);
	await check('portal: a one-off gets no pile buttons', `document.body.textContent.includes('handled on its own') && !document.body.textContent.includes('My orders are moving')`);
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=portal&request=T-058` });
	await wait(1500);
	await evaluate(`(() => { const t = document.querySelector('textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'PS-2370 still on the dock'); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
	await clickText('Still blocked');
	await wait(700);
	await check('portal: "still blocked" with a note is recorded', `document.body.textContent.includes('still blocked. Your request stays open')`);

	// 5e. Not an agent: a designed refusal on every surface, never a stack trace.
	await s('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?denied=1` });
	await wait(1500);
	await check('queue page: non-agent sees who Pileup is for', `!!document.querySelector('[data-state="denied"]') && document.body.textContent.includes('Pileup is for SUP agents') && document.body.textContent.includes('Only agents of SUP can use Pileup here.')`);
	await shot('9-denied-queue');
	await s('Emulation.setDeviceMetricsOverride', { width: 400, height: 640, deviceScaleFactor: 1, mobile: false });
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=panel&issue=T-090&denied=1` });
	await wait(1500);
	await check('panel: non-agent sees the same refusal, compact', `!!document.querySelector('[data-state="denied"]') && document.body.textContent.includes('Pileup is for SUP agents')`);
	await s('Emulation.setDeviceMetricsOverride', { width: 600, height: 460, deviceScaleFactor: 1, mobile: false });
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?surface=portal&request=T-090&denied=1&lang=es` });
	await wait(1500);
	await check('portal: someone else sees a customer-worded refusal (ES)', `!!document.querySelector('[data-state="denied"]') && document.body.textContent.includes('solo para quien hizo la solicitud')`);

	// 5f. The server refuses to clear: its words show next to the button.
	await s('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?pile=G-gls-de-labels&clear=refuse` });
	await wait(1800);
	await clickText('Show 16 more', 'button');
	await evaluate(`[...document.querySelectorAll('input[type=checkbox]')].filter(b => !b.checked).forEach(b => b.click())`);
	await wait(400);
	await clickText('Clear the pile');
	await check('clear refusal is shown where Clear is', `document.body.textContent.includes('Not cleared: Update 2 is still being sent.') && document.querySelector('#pile-title').parentElement.parentElement.textContent.includes('Verifying')`);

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
	for (const [q, w, h] of [
		['surface=panel&issue=T-090', 400, 640],
		['surface=panel&issue=T-058&theme=dark', 400, 640],
		['surface=panel&issue=T-091', 400, 640],
		['surface=portal&request=T-081&lang=fr', 600, 460],
		['surface=portal&request=T-058&lang=es&theme=dark', 600, 460],
		['denied=1', 1024, 768],
		['surface=panel&issue=T-090&denied=1', 400, 640],
		['surface=portal&request=T-090&denied=1&lang=fr', 600, 460],
	]) {
		await s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
		await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html?${q}` });
		await wait(1500);
		const bad = await evaluate(CLIPPED);
		console.log(`${bad.length ? 'FAIL' : 'ok  '} no clipped text · ${w}x${h} · ${q}${bad.length ? `: ${bad.join(' | ')}` : ''}`);
		if (bad.length) process.exitCode = 1;
	}
} finally {
	chrome.kill();
	server.close();
	browserWs.close();
}
