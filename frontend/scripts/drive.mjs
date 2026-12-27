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
// DIST=<dir> runs the checks against another build (e.g. the build before a fix, to prove a check fails first).
const DIST = process.env.DIST ?? join(FRONT, 'dist');
const FONTS = join(FRONT, '.local-fonts');
// Shots from another build (DIST=…) go next to that build, never over this build's shots.
const OUT = process.env.DIST ? join(dirname(resolve(process.env.DIST)), 'shots-before') : join(FRONT, 'shots');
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
	// A missing control is a failure of the check that needs it, not the end of the run.
	if (!ok) {
		console.log(`FAIL click: no ${sel} starting with "${text}"`);
		process.exitCode = 1;
	}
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
	const lozenge = `document.querySelector('#pile-title').parentElement.parentElement.textContent`;
	const peopleNow = `Number(document.querySelector('[data-people-waiting]')?.textContent.match(/^(\\d+) people/)?.[1] ?? NaN)`;
	const peopleBefore = await evaluate(peopleNow);
	await clickText('Send to 7 requesters');
	await check('send waits with an Undo first, shown on the pile itself', `(() => { const b = document.querySelector('[data-pending-send]'); return !!b && b.textContent.includes('Going out in') && [...b.querySelectorAll('button')].some(x => x.textContent.trim() === 'Undo'); })()`);
	// r3: the text that goes out is locked during the countdown.
	await check('r3: the draft is read-only during the countdown', `[...document.querySelectorAll('textarea')].every(t => t.readOnly)`);
	// r3: leaving for a Jira request during the countdown is stopped, not a silent drop.
	await clickText('T-083', 'button');
	await check('r3: opening a request during the countdown warns instead of dropping the send', `document.body.textContent.includes('Send or cancel the update first') && !!document.querySelector('[data-pending-send]')`);
	await shot('0-sending');
	await clickText('Send now');
	await wait(300);
	// r3: nothing shows as sent before the server confirms it.
	await check('r3: right after Send now, the send is going out but nothing is shown as sent yet', `document.body.textContent.includes('Update 1 is going out') && ${lozenge}.includes('Incident') && document.body.textContent.includes('Not told')`);
	// The send runs in the background: progress comes from getSendStatus.
	await check('send shows real progress', `/Update 1 queued|Posting update 1: \\d of 9 requests/.test(document.body.textContent)`);
	await shot('1a-send-progress');
	await wait(8500);
	await check('send finishes: posted on 9 of 9 requests (counted per request)', `document.body.textContent.includes('Update 1 posted on 9 of 9 requests')`);
	await check('flag confirms the send', `document.body.textContent.includes('Update 1 posted on 9 requests')`);
	await check('pile moves to Update sent once the send is done', `${lozenge}.includes('Update sent')`);
	await check('people: the told requesters leave the count of people who haven’t heard from us', `${peopleNow} < ${peopleBefore} && !document.querySelector('[data-pile-id="G-colissimo-us-ddp"]').textContent.includes('not told')`);
	await shot('1-sent');

	// 2. Verify orders: tick two requests as moving; slivers turn green.
	await clickText('Start verifying orders');
	// r3: "Start verifying" opens a local checklist; the lifecycle changes only when the server records a tick.
	await check('r3: Start verifying changes no lifecycle state by itself', `${lozenge}.includes('Update sent') && document.body.textContent.includes('This checklist is open on your screen only')`);
	await evaluate(`(() => { const boxes = [...document.querySelectorAll('input[type=checkbox]')]; boxes.slice(0, 2).forEach(b => b.click()); return boxes.length; })()`);
	await wait(500);
	await check('two orders verified', `document.body.textContent.includes('2 of 9 requests have a moving order')`);
	await shot('2-verifying');
	// Clear stays off until every order is verified; then clearPile closes the pile.
	await check('Clear is disabled while orders wait', `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Clear the pile')?.disabled === true`);
	await evaluate(`[...document.querySelectorAll('input[type=checkbox]')].filter(b => !b.checked).forEach(b => b.click())`);
	await wait(400);
	await clickText('Clear the pile');
	await check('clearPile closes the verified pile', `document.querySelector('#pile-title').parentElement.parentElement.textContent.includes('Cleared') && document.body.textContent.includes('Incident cleared')`);
	await check('r3: clearing claims no Jira request was closed', `!/requests? closed|every request in the pile is closed/i.test(document.body.textContent)`);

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
	await check('portal: how many other customers reported it, as a count only', `document.body.textContent.includes('You’re not the only one: 10 other customers reported this. The team is working on it as one.')`);
	await check('portal: no other requester’s name or organization is shown', `!/Fenoufle|Bocalume|Virepot|Loom Vetchlet|Pli Sélive|Nubrelia/.test(document.body.textContent)`);
	await clickText('My orders are moving');
	await wait(700);
	await check('portal: "moving" is acknowledged', `document.body.textContent.includes('Thank you, the team knows your orders are moving.') && document.body.textContent.includes('It is on your request as a comment.')`);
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
	await check('portal: "still blocked" with a note is recorded', `document.body.textContent.includes('the team knows your orders are still blocked')`);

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

	// ---------------------------------------------------------------- r3 review fixes, one check each
	await s('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	const go = async (q) => {
		await s('Page.navigate', { url: `http://127.0.0.1:${port}/preview.html${q ? `?${q}` : ''}` });
		await wait(1800);
	};
	const startAndSendNow = async () => {
		await clickText('Send to 7 requesters');
		await clickText('Send now');
		await wait(600);
	};

	// A lost sendUpdate response is asked again (idempotent), never reported as "Nothing was posted".
	await go('send=lost');
	await startAndSendNow();
	await check('r3: a lost send response is recovered, not reported as nothing posted', `!document.body.textContent.includes('Nothing was posted') && /Update 1 queued|Posting update 1/.test(document.body.textContent)`);

	// The audience is re-read when the countdown ends; a change needs fresh approval.
	await go('audience=changed');
	await startAndSendNow();
	await check('r3: a changed audience stops the send for fresh approval', `document.body.textContent.includes('Not sent: the recipients changed') && !/Update 1 queued|Posting update 1/.test(document.body.textContent)`);

	// The reviewed recipients go with the send; the server's "joined since" refusal shows on the draft.
	await go('audience=joined');
	await startAndSendNow();
	await check('r3: the reviewed audience is sent and a "joined since" refusal shows in place', `document.body.textContent.includes('Not sent: 1 more request joined since you opened this update.') && !!document.querySelector('[data-testid="send-update"]')`);

	// Right after install: a "getting ready" state on the queue page and the panel.
	await go('setup=1');
	await check('r3: queue page right after install says it is getting ready', `!!document.querySelector('[data-state="setting-up"]') && document.body.textContent.includes('Pileup is getting ready')`);
	await shot('11-setting-up');

	// A refused Undo leaves the page as the server has it.
	await go('pile=G-gls-de-labels&undo=refuse');
	await evaluate(`document.querySelector('[data-member-id]').focus()`);
	await key('x');
	await clickText('Undo', 'button');
	await wait(300);
	await check('r3: a refused Undo keeps the request out and says why', `document.querySelector('[data-pile-id="G-gls-de-labels"]').getAttribute('aria-label').includes(' 24 requests') && document.body.textContent.includes('Couldn’t put T-058 back')`);

	// Two quick ticks: the later success survives the earlier one's refusal.
	await go('pile=G-gls-de-labels&verify=slowfail');
	await evaluate(`(() => { const box = (id) => document.querySelector('[data-member-id="' + id + '"] input[type=checkbox]'); box('T-058').click(); box('T-052').click(); })()`);
	await wait(1000);
	await check('r3: a refused tick undoes only itself', `(() => { const box = (id) => document.querySelector('[data-member-id="' + id + '"] input[type=checkbox]'); return !box('T-058').checked && box('T-052').checked && document.body.textContent.includes('9 of 25 requests have a moving order'); })()`);

	// Holding x pulls out one request; x without keyboard focus on a row does nothing.
	await go('pile=G-gls-de-labels');
	await evaluate(`document.querySelector('[data-member-id]').focus()`);
	await s('Input.dispatchKeyEvent', { type: 'keyDown', key: 'x', text: 'x', code: 'KeyX' });
	for (let i = 0; i < 3; i++) await s('Input.dispatchKeyEvent', { type: 'keyDown', key: 'x', text: 'x', code: 'KeyX', autoRepeat: true });
	await s('Input.dispatchKeyEvent', { type: 'keyUp', key: 'x', code: 'KeyX' });
	await wait(400);
	await check('r3: holding x pulls out one request, not several', `document.querySelector('[data-pile-id="G-gls-de-labels"]').getAttribute('aria-label').includes(' 24 requests')`);
	await go('pile=G-gls-de-labels');
	const box = await evaluate(`(() => { const r = document.querySelector('[data-member-id]').getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; })()`);
	await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0], y: box[1] });
	await evaluate(`document.activeElement?.blur()`);
	await key('x');
	await check('r3: x with the mouse over a row but no focus changes nothing', `document.querySelector('[data-pile-id="G-gls-de-labels"]').getAttribute('aria-label').includes(' 25 requests')`);

	// The pull-out warns when an update was already being posted to that request.
	await go('pile=G-gls-de-labels&inflight=1');
	await evaluate(`document.querySelector('[data-member-id]').focus()`);
	await key('x');
	await wait(300);
	await check('r3: pull-out says an update may still arrive', `document.body.textContent.includes('may still get this incident’s message')`);

	// Proposals that touch no pile get their own list; a failed proposals read says so.
	await go('proposals=new');
	await check('r3: a new-pile proposal from one-offs can be reviewed', `(() => { const n = document.querySelector('[data-proposal-id="demo-p2"]'); return !!n && n.textContent.includes('Start a new pile with T-091') && [...n.querySelectorAll('button')].some(b => b.textContent.trim() === 'Decline'); })()`);
	await shot('10-new-pile-proposal');
	await go('proposals=fail');
	await check('r3: a failed proposals read shows an error with Retry', `document.body.textContent.includes('Couldn’t load proposals') && [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Retry')`);

	// Screen readers get the one-off arrival times.
	await go('');
	await check('r3: one-off arrival times are listed for screen readers', `(document.querySelector('ul[aria-label="One-off arrivals in this window"]')?.querySelectorAll('li').length ?? 0) === 30`);

	// Day dividers in a half-hour zone (India).
	await go('tz=Asia/Kolkata');
	await check('r3: day labels appear in a +05:30 zone', `[...document.querySelectorAll('svg text')].filter(t => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \\d/.test(t.textContent)).length >= 4`);

	// The unread banner refreshes the queue instead of reloading the frame, and says what happened.
	await go('state=error');
	await clickText('Refresh queue', 'button');
	await wait(400);
	await check('r3: "Refresh queue" refreshes in place and reports', `document.body.textContent.includes('Queue refreshed')`);

	// Panel: a request Pileup has not read is not called a one-off.
	await s('Emulation.setDeviceMetricsOverride', { width: 400, height: 640, deviceScaleFactor: 1, mobile: false });
	await go('surface=panel&issue=T-999');
	await check('r3: panel says "not read yet" for an unknown request', `document.body.textContent.includes('Not read yet') && !document.body.textContent.includes('Not in a pile')`);

	// Portal: recorded but not posted, and a lost response, each said plainly; the note is kept; its visibility disclosed.
	await s('Emulation.setDeviceMetricsOverride', { width: 600, height: 460, deviceScaleFactor: 1, mobile: false });
	await go('surface=portal&request=T-081&portal=unposted');
	await check('r3: portal says the note becomes a comment the team can see', `document.body.textContent.includes('added to your request as a comment that you and the team can see')`);
	await evaluate(`(() => { const t = document.querySelector('textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'VP-5912 still here'); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
	await clickText('Still blocked');
	await wait(700);
	await check('r3: recorded-not-posted is said, and the note is kept', `document.body.textContent.includes('could not be added to your request as a comment') && document.querySelector('textarea')?.value === 'VP-5912 still here'`);
	await go('surface=portal&request=T-081&portal=lost');
	await clickText('My orders are moving');
	await wait(700);
	await check('r3: a lost portal response is "not confirmed", not "failed"', `document.body.textContent.includes('couldn’t confirm your answer reached the team')`);
	await clickText('My orders are moving');
	await wait(700);
	await clickText('Still blocked');
	await wait(700);
	await check('r3: one submission id per answer, reused when the same answer is retried', `(() => { const s = window.__pileupSubmissions ?? []; return s.length === 3 && s[0] === s[1] && s[2] !== s[1]; })()`);
	await evaluate(`(() => { const t = document.querySelector('textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, 'Order 456 too'); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
	await clickText('Still blocked');
	await wait(700);
	await check('portal: changing the note after a lost response starts a new submission', `(() => { const s = window.__pileupSubmissions ?? []; return s.length === 4 && s[3] !== s[2]; })()`);
	await go('surface=portal&request=T-081&setup=1&lang=es');
	await clickText('Mis pedidos ya salen');
	await wait(700);
	await check('r3: portal right after install says to try again in a minute (ES)', `document.body.textContent.includes('aún se está preparando')`);
	// How many other customers: plural in French, singular in each language, and none.
	await go('surface=portal&request=T-081&lang=fr');
	await check('portal: other customers counted (FR)', `document.body.textContent.includes('Ce n’est pas un cas isolé : 10 autres clients ont signalé ce problème.')`);
	await go('surface=portal&request=T-090&others=1');
	await check('portal: one other customer (EN singular)', `document.body.textContent.includes('You’re not the only one: 1 other customer reported this.')`);
	await go('surface=portal&request=T-090&others=1&lang=fr');
	await check('portal: one other customer (FR singular)', `document.body.textContent.includes('Ce n’est pas un cas isolé : 1 autre client a signalé ce problème.')`);
	await go('surface=portal&request=T-090&others=1&lang=es');
	await check('portal: one other customer (ES singular)', `document.body.textContent.includes('No es un caso aislado: otro cliente informó del mismo problema.')`);
	await go('surface=portal&request=T-090&others=0');
	await check('portal: no other customer, no claim that others reported it', `document.body.textContent.includes('The team knows about this problem and is working on it.') && !/other customer/.test(document.body.textContent)`);
	await s('Emulation.setDeviceMetricsOverride', { width: 400, height: 640, deviceScaleFactor: 1, mobile: false });
	await go('surface=panel&issue=T-090&setup=1');
	await check('r3: panel right after install says it is getting ready', `!!document.querySelector('[data-state="setting-up"]')`);

	// ---------------------------------------------------------------- Dec 20: first screen, demo load, AI budget
	await s('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	const headline = `document.querySelector('h1')?.textContent.trim()`;
	await go('');
	await check('first screen: one headline from the view ("62 of 92 requests come from 5 causes")', `${headline} === '62 of 92 requests come from 5 causes'`);
	await check('first screen: no second "Pileup" title under Jira’s own', `![...document.querySelectorAll('h1, h2')].some(h => h.textContent.trim() === 'Pileup')`);
	await check('first screen: the since-date meta stays, below the headline', `document.body.textContent.includes('92 requests since Tue 1 Dec · 5 piles · 30 one-offs')`);
	const people = `document.querySelector('[data-people-waiting]')`;
	await check('people: a second statement counts the people in piles not told yet, and the longest wait', `${people}?.textContent.trim() === '16 people haven’t heard from us yet. The longest has waited 3 days.'`);
	await check('people: smaller than the headline, larger than the meta, between them', `(() => { const px = (el) => parseFloat(getComputedStyle(el).fontSize); const h = document.querySelector('h1'); const p = ${people}.querySelector('p'); const meta = [...document.querySelectorAll('span')].find(x => x.textContent.startsWith('92 requests since')); return px(h) > px(p) && px(p) > px(meta) && !!(h.compareDocumentPosition(p) & 4) && !!(p.compareDocumentPosition(meta) & 4); })()`);
	await check('lane: "not told" comes with how long the oldest has waited', `(() => { const l = document.querySelector('[data-pile-id="G-colissimo-us-ddp"]'); return l.textContent.includes('7 not told · waiting 3 d') && l.getAttribute('aria-label').includes('7 requesters not told, the longest waiting 3 days, newest request 2 h ago'); })()`);
	await check('detail: the blast radius says who waits and for how long', `document.querySelector('ul[aria-label="Blast radius"]').textContent.includes('7 not told, longest waiting 3 days')`);
	await go('state=told');
	await check('people: when everyone in a pile was told, the page says so', `${people}?.textContent.trim() === 'Everyone in a pile has heard from us.'`);
	await go('state=empty');
	await check('people: no statement without piles', `!${people}`);
	await check('first screen: no demo offer on a project with requests', `!document.body.textContent.includes('Load demo requests')`);

	await go('demo=offer');
	await check('demo: an empty project offers one primary "Load demo requests"', `(() => { const o = document.querySelector('[data-state="demo-offer"]'); const b = o && [...o.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Load demo requests'); return !!b && b.length === 1; })()`);
	await check('demo: the offer says what is created, where and as whom', `(() => { const t = document.querySelector('[data-state="demo-offer"]').textContent; return t.includes('92 invented requests from a logistics service desk') && t.includes('French, English and Spanish') && t.includes('created in this project as you') && t.includes('piles form here over a few minutes'); })()`);
	await check('demo: no empty strip on a project with no requests', `!document.querySelector('#arrivals-title')`);
	await shot('20-demo-offer');
	// Click without waiting, to see the card the moment the load starts.
	await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Load demo requests').click()`);
	await wait(120);
	await check('demo: the load starts with its progress in place of the offer', `!!document.querySelector('[data-state="demo-loading"] [data-demo-progress]') && document.body.textContent.includes('Creating demo requests: 0 of 92') && document.body.textContent.includes('Keep this page open')`);
	await shot('21-demo-starting');
	await wait(900);
	const firstPiles = await evaluate(`document.querySelectorAll('[data-pile-id]').length`);
	await check('demo: after the first batch the view refreshed: 20 of 92 created, piles forming, progress in the header', `document.body.textContent.includes('Creating demo requests: 20 of 92') && ${firstPiles} > 0 && !!document.querySelector('[data-demo-progress]') && !document.querySelector('[data-state="demo-loading"]')`);
	await shot('22-demo-loading');
	await wait(2600);
	await check('demo: the next batch came about one interval later, and more piles or requests show', `document.body.textContent.includes('Creating demo requests: 40 of 92') && !${headline}.startsWith('Pileup')`);
	await wait(8000);
	await check('demo: stops on done, says so, and shows the whole set', `!document.querySelector('[data-demo-progress]') && document.body.textContent.includes('Demo requests created') && ${headline} === '62 of 92 requests come from 5 causes'`);
	await check('demo: batch calls never overlapped and stopped at done (5 calls)', `window.__pileupDemo?.maxInFlight === 1 && window.__pileupDemo?.calls === 5`);
	await wait(2500);
	await check('demo: no batch call after done', `window.__pileupDemo?.calls === 5`);
	await shot('23-demo-done');

	await go('demo=fail');
	await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Load demo requests').click()`);
	await wait(6000);
	await check('demo: an error stops the load, in the server’s words, with Try again', `document.body.textContent.includes('The demo load stopped at 40 of 92') && document.body.textContent.includes('Jira did not answer in time.') && [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Try again') && !document.querySelector('[data-demo-progress]')`);
	const callsAtError = await evaluate(`window.__pileupDemo.calls`);
	await wait(2600);
	await check('demo: nothing is called while stopped on an error', `window.__pileupDemo.calls === ${callsAtError}`);
	await shot('24-demo-error');
	await clickText('Try again', 'button');
	await wait(700);
	await check('demo: Try again goes on from where it stopped', `document.body.textContent.includes('Creating demo requests: 60 of 92') && !document.body.textContent.includes('The demo load stopped')`);

	await go('demo=loading');
	await check('demo: a load found running when the page opens is resumed', `document.body.textContent.includes('Creating demo requests: 60 of 92')`);
	await go('demo=blocked&state=empty');
	await check('demo: not offered when the project holds other requests', `!document.body.textContent.includes('Load demo requests') && document.body.textContent.includes('No piles')`);

	await go('budget=1');
	await check('budget: a calm banner says new requests wait until tomorrow (UTC)', `document.querySelector('[data-state="budget-reached"]')?.textContent.includes('Today’s AI budget for this site is used. New requests wait unread until tomorrow (UTC).')`);
	await shot('25-budget');
	await go('');
	await check('budget: no banner in a normal read', `!document.querySelector('[data-state="budget-reached"]')`);

	// 6. Truncation class: every state, both sizes, light and dark.
	const STATES = ['', 'theme=dark', 'state=empty', 'state=error', 'state=long', 'state=long&theme=dark', 'pile=G-dpd-parcel-count', 'pile=G-gls-it-events', 'pile=G-gls-de-labels', 'pile=G-shopify-orders', 'demo=offer', 'demo=offer&theme=dark', 'demo=loading', 'budget=1', 'state=told'];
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
		['surface=portal&request=T-090&others=1&lang=fr', 600, 460],
		['surface=portal&request=T-090&others=1&lang=es', 600, 460],
		['denied=1', 1024, 768],
		['surface=panel&issue=T-090&denied=1', 400, 640],
		['surface=portal&request=T-090&denied=1&lang=fr', 600, 460],
		['setup=1', 1024, 768],
		['surface=panel&issue=T-090&setup=1', 400, 640],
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
