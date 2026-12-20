// Films a demo load on an empty project: a 2x screenshot every 20 s until the load is read and settled.
import { chromium } from 'playwright-core';
const EXE = '/home/dev/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const SITE = 'https://one-atlas-j5n4f.atlassian.net', P = process.env.PROJ || 'FUL';
const OUT = '/home/dev/pileup-video/raw/load';
const URL = `${SITE}/jira/servicedesk/projects/${P}/queues/apps/0167eed5-10fb-4152-bb1c-fe438eb550ac/d92ea209-cf9f-45ce-a489-0e5558d2f195`;
const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, storageState: '/home/dev/browser-tools/state.json' });
const page = await ctx.newPage();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const frame = async () => { for (let i = 0; i < 80; i++) { const f = page.frames().find((x) => x.url().includes('atlassian-dev.net')); if (f) return f; await page.waitForTimeout(500); } throw new Error('no frame'); };
let n = 0; const snap = async (tag = '') => { await page.screenshot({ path: `${OUT}/${String(n).padStart(3, '0')}${tag}.png` }); n++; };
try {
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  let f = await frame(); await page.waitForTimeout(15000);
  await snap('-offer');
  log('START', (await f.locator('body').innerText()).slice(0, 200).replace(/\n/g, ' | '));
  const b = f.getByRole('button', { name: 'Load demo requests' });
  if (await b.count()) { await b.hover(); await page.waitForTimeout(600); await snap('-hover'); await b.click(); }
  const t0 = Date.now(); let doneAt = 0;
  while (Date.now() - t0 < 44 * 60_000) {
    await page.waitForTimeout(20000);
    await snap();
    const t = await f.locator('body').innerText();
    if (n % 6 === 0) log(Math.round((Date.now() - t0) / 1000) + 's', t.slice(0, 220).replace(/\n/g, ' | '));
    const read = /(\d+) of (\d+) requests? come from/.exec(t);
    if (!doneAt && /Demo requests loaded|Demo data/.test(t) && !/Creating|Loading/.test(t) && /150 requests/.test(t)) doneAt = Date.now();
    if (doneAt && Date.now() - doneAt > 16 * 60_000) break; // past the 10-minute catch-up pass
  }
  log('END', (await f.locator('body').innerText()).slice(0, 400).replace(/\n/g, ' | '));
} catch (e) { log('FAIL', e.message.split('\n')[0]); await snap('-fail').catch(() => {}); }
finally { await ctx.storageState({ path: '/home/dev/browser-tools/state.json' }); await browser.close(); }
