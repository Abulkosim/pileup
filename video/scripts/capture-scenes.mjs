// Captures the video's product scenes from the live production install, at 1920x1080 and 2x.
// Usage: PILE="<pile headline>" node capture-scenes.mjs <scene...>
// Scenes: queue main pile pullout fold send portal verified rovo
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const EXE = '/home/dev/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const SITE = 'https://one-atlas-j5n4f.atlassian.net', P = process.env.PROJ || 'FUL', SD = process.env.SD || '17';
const PILE = process.env.PILE || '';
const OUT = '/home/dev/pileup-video/public/shots';
const APPURL = `${SITE}/jira/servicedesk/projects/${P}/queues/apps/0167eed5-10fb-4152-bb1c-fe438eb550ac/d92ea209-cf9f-45ce-a489-0e5558d2f195`;
const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, storageState: '/home/dev/browser-tools/state.json' });
const page = await ctx.newPage();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const frame = async () => { for (let i = 0; i < 80; i++) { const f = page.frames().find((x) => x.url().includes('atlassian-dev.net')); if (f) return f; await page.waitForTimeout(500); } throw new Error('no frame'); };
const boxes = {};
const box = async (name, loc) => { const b = await loc.first().boundingBox().catch(() => null); if (b) boxes[name] = b; return b; };
const snap = async (name) => {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(boxes, null, 1));
  for (const k of Object.keys(boxes)) delete boxes[k];
  log('shot', name);
};
const openApp = async () => { await page.goto(APPURL, { waitUntil: 'domcontentloaded' }); const f = await frame(); await page.waitForTimeout(16000); return f; };
const openPile = async (f) => { await f.getByText(PILE, { exact: true }).first().click(); await page.waitForTimeout(4000); };
const scrollApp = async (f, text, to = 300) => {
  for (let i = 0; i < 4; i++) {
    const b = await f.getByText(text, { exact: true }).first().boundingBox();
    if (!b || Math.abs(b.y - to) < 20) break;
    await page.mouse.move(1200, 600); await page.mouse.wheel(0, b.y - to); await page.waitForTimeout(900);
  }
  await page.waitForTimeout(600);
};
const pileKeys = async (f) => { const t = await f.locator('body').innerText(); const i = t.indexOf('Blast radius'); return [...new Set((t.slice(i).match(new RegExp(`${P}-\\d+`, 'g')) || []))]; };

const scenes = {
  // The plain JSM queue, with the rows of one pile marked for the overlay.
  async queue() {
    const f = await openApp(); await openPile(f);
    const keys = await pileKeys(f); log('keys', keys.join(' '));
    await page.goto(`${SITE}/jira/servicedesk/projects/${P}/queues`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(14000);
    for (const k of keys) await box(`row:${k}`, page.getByRole('row').filter({ hasText: k }));
    boxes.keys = keys;
    await snap('queue');
  },
  async main() {
    const f = await openApp();
    await box('headline', f.getByText(/requests? comes? from \d+ cause/));
    await box('people', f.getByText(/haven’t heard from us|heard from us/));
    await box('lanes', f.getByText(/Arrivals, last/));
    await snap('main');
  },
  async pile() {
    const f = await openApp(); await openPile(f);
    await box('lane', f.getByText(PILE, { exact: true }));
    await snap('pile-top');
    await scrollApp(f, 'Blast radius');
    await box('why', f.getByText('Why', { exact: true }));
    await box('blast', f.getByText('Blast radius', { exact: true }));
    await box('fold', f.getByRole('button', { name: /Fold into one incident/ }));
    await snap('pile-detail');
  },
  async pullout() {
    const f = await openApp(); await openPile(f); await scrollApp(f, 'Blast radius');
    const btn = f.getByRole('button', { name: /^Pull .* out of this pile/ }).nth(2);
    await btn.hover(); await box('x', btn); await snap('pull-hover');
    await btn.click(); await page.waitForTimeout(5000);
    await box('flag', page.getByText(/pulled out of the pile/));
    await snap('pull-flag');
    const undo = page.getByRole('button', { name: 'Undo' });
    if (await undo.count()) await undo.first().click(); else await f.getByRole('button', { name: 'Undo' }).first().click();
    await page.waitForTimeout(7000);
    await snap('pull-undone');
  },
  async fold() {
    const f = await openApp(); await openPile(f); await scrollApp(f, 'Blast radius');
    await f.getByRole('button', { name: /Fold into one incident/ }).first().click();
    await page.waitForTimeout(15000);
    await scrollApp(f, 'Blast radius');
    for (const [i, t] of [[0, /^French/], [1, /^English/], [2, /^Spanish/]]) {
      const tab = f.getByRole('tab', { name: t });
      if (!(await tab.count())) continue;
      await tab.first().click(); await page.waitForTimeout(1500);
      await box('draft', f.getByRole('textbox').first()); await box('send', f.getByRole('button', { name: /^Send to/ }));
      await snap(`draft-${i}`);
    }
  },
  async send() {
    const f = await openApp(); await openPile(f); await scrollApp(f, 'Blast radius');
    await f.getByRole('button', { name: /^Send to/ }).first().click();
    await page.waitForTimeout(2500);
    await box('undo', f.getByRole('button', { name: 'Undo' })); await snap('send-undo');
    for (let k = 0; k < 18; k++) {
      await page.waitForTimeout(8000);
      const t = await f.locator('body').innerText();
      if (/posted on \d+ of \d+/i.test(t)) break;
    }
    await scrollApp(f, 'Blast radius');
    await box('posted', f.getByText(/posted on \d+ of \d+/i)); await snap('sent');
  },
  async portal() {
    const key = process.env.KEY;
    await page.goto(`${SITE}/servicedesk/customer/portal/${SD}/${key}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(10000);
    await page.getByText(/Is your order moving/).first().click();
    const f = await frame(); await page.waitForTimeout(9000);
    await box('panel', f.locator('body')); await snap('portal');
    await f.getByRole('button', { name: /My orders are moving/ }).click();
    await page.waitForTimeout(9000); await snap('portal-answered');
  },
  async verified() {
    const f = await openApp(); await openPile(f);
    await box('lane', f.getByText(PILE, { exact: true })); await snap('verified-top');
    await scrollApp(f, 'Blast radius'); await box('state', f.getByText(/Verifying|Moving|verified/).first()); await snap('verified');
  },
  async rovo() {
    await page.goto(`${SITE}/jira/servicedesk/projects/${P}/queues`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(10000);
    await page.getByRole('button', { name: /Ask Rovo/ }).first().click();
    await page.waitForTimeout(8000);
    const tb = page.getByRole('textbox').last();
    await tb.click(); await tb.type('@Pileup', { delay: 60 }); await page.waitForTimeout(3000);
    await page.getByRole('option', { name: /Pileup/ }).first().click().catch(async () => { await page.getByText('Pileup', { exact: true }).last().click(); });
    await page.waitForTimeout(1500);
    await tb.type(` Which piles in project ${P} are hurting the most orders right now?`, { delay: 20 });
    await snap('rovo-ask');
    await page.keyboard.press('Enter');
    for (let k = 0; k < 14; k++) { await page.waitForTimeout(10000); if (k === 3) await snap('rovo-mid'); }
    await snap('rovo-answer');
    const t = await page.locator('body').innerText(); log(t.slice(t.indexOf('hurting'), t.indexOf('hurting') + 1500));
  },
};
try {
  for (const s of process.argv.slice(2)) { log('scene', s); await scenes[s](); }
} catch (e) { log('FAIL', e.message.split('\n')[0]); await page.screenshot({ path: `${OUT}/fail.png` }).catch(() => {}); }
finally { await ctx.storageState({ path: '/home/dev/browser-tools/state.json' }); await browser.close(); }
