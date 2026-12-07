// Re-records the README pictures from the running local game.
//   npm run dev:local   (or any port), then: node docs/readme/capture.mjs http://localhost:5173 [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? 'http://localhost:5173';
const out = path.resolve(process.argv[3] ?? new URL('.', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const raw = path.join(out, '_raw');
fs.mkdirSync(raw, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-features=CalculateNativeWinOcclusion', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A fresh player with an empty shop, so that the first order is the forgiving bubble.
async function session(name, vp, record, steps) {
  const ctx = await browser.newContext({
    viewport: vp, deviceScaleFactor: record ? 1 : 2, hasTouch: vp.width < 600,
    ...(record ? { recordVideo: { dir: raw, size: vp } } : {}),
  });
  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.goto(`${base}/game.html?user=ember`, { waitUntil: 'load' });
  await page.waitForTimeout(5000);
  const marks = {};
  await steps(page, (n) => { marks[n] = (Date.now() - t0) / 1000; return page.screenshot({ path: path.join(out, `${name}-${n}.png`) }); });
  if (name === 'phone') {
    // after the first piece the shop serves real days: three different orders
    // a real order of the day: the result then carries the shelf, the log and the coupons
    await page.goto(`${base}/game.html?user=ember`, { waitUntil: 'load' });
    await page.waitForTimeout(6000);
    await steps(page, (n) => page.screenshot({ path: path.join(out, `real-${n}.png`) }));
    await page.getByRole('button', { name: /Your shelf/ }).click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(out, 'shelf.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: /log/i }).first().click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(out, 'log.png') });
    await page.close();
    for (const day of ['2026-12-09', '2026-12-11', '2026-12-12']) {
      const p2 = await ctx.newPage();
      await p2.goto(`${base}/game.html?user=ember&day=${day}`, { waitUntil: 'load' });
      await p2.waitForTimeout(8000);
      await p2.screenshot({ path: path.join(out, `day-${day}.png`) });
      await p2.close();
    }
  }
  fs.writeFileSync(path.join(raw, `${name}-marks.json`), JSON.stringify(marks));
  const video = record ? page.video() : null;
  await ctx.close();
  if (video) fs.renameSync(await video.path(), path.join(raw, `${name}.webm`));
}

const play = (touch) => async (page, shot) => {
  const vp = page.viewportSize();
  const cx = touch ? vp.width * 0.5 : vp.width * 0.45;
  const cy = touch ? vp.height * 0.33 : vp.height * 0.45;
  await shot('1-order');
  // spin: swipe across the glass (touch) or hold D (keyboard)
  const spin = async () => {
    if (touch) { await page.touchscreen.tap(cx, cy).catch(() => {}); }
    else { await page.keyboard.down('d'); await sleep(900); await page.keyboard.up('d'); }
  };
  const swipe = async () => {
    const cdp = await page.context().newCDPSession(page);
    const pts = [[cx - 70, cy], [cx - 20, cy], [cx + 30, cy], [cx + 80, cy]];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
    for (const p of pts.slice(1)) { await sleep(30); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1] }] }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const blow = async (ms) => {
    if (touch) {
      const cdp = await page.context().newCDPSession(page);
      const x = vp.width / 2, y = vp.height * 0.9;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await sleep(ms);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else { await page.keyboard.down('Space'); await sleep(ms); await page.keyboard.up('Space'); }
  };
  if (touch) await swipe(); else await spin();
  await sleep(700);
  await blow(900);
  await shot('2-blowing');
  if (touch) await swipe(); else await spin();
  await blow(1200);
  await sleep(300);
  await shot('3-blown');
  if (touch) await swipe(); else await spin();
  await blow(800);
  await page.keyboard.press('Enter');
  await sleep(900);
  await shot('4-cooling');
  await sleep(7000);
  await shot('5-result');
  await sleep(1500);
};

if (!process.env.ONLY) await session('desktop', { width: 960, height: 600 }, true, play(false));
if (!process.env.ONLY) await session('phone', { width: 390, height: 844 }, false, play(true));

// The feed post, before and after
for (const [name, vp] of [['feed-phone', { width: 390, height: 520 }], ['feed-wide', { width: 880, height: 512 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${base}/splash.html?user=ember&day=2026-12-12`, { waitUntil: 'load' });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  await ctx.close();
}
await browser.close();
