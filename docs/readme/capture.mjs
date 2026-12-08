// Records the pictures for the README and the gallery from the running local game.
//   npm run dev:local   (any port), then
//   node docs/readme/capture.mjs http://localhost:5173 <rawDir> [only,ids]
// Everything is a real frame of the game. Pieces in progress are blown by the order's own master
// run (the gesture log the order generator recorded), fed to the live workshop tick by tick through
// the same intents a thumb would give, so the glass on screen is the game's simulation and renderer.
// Writes PNG frames and screencast frames into <rawDir>; docs/readme/build-loops.mjs turns the
// screencasts into the README loops.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(path.resolve('package.json'));
const { chromium } = require('playwright-core');
const [origin = 'http://localhost:5173', outArg = 'capture-raw', onlyArg = ''] = process.argv.slice(2);
const out = path.resolve(outArg);
fs.mkdirSync(out, { recursive: true });
const want = (id) => !onlyArg || onlyArg.split(',').some((w) => id.startsWith(w));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

const WIDE = { tag: 'w', w: 1200, h: 800, dpr: 2, touch: false };
const PHONE = { tag: 'p', w: 390, h: 844, dpr: 2, touch: true };
const LOOP = { tag: 'l', w: 960, h: 640, dpr: 1, touch: false };
const ALL_SEEN = ['breath', 'spin', 'fire', 'jacks', 'tilt', 'marver'];
const FIELDS = ['blow', 'tilt', 'roll', 'jacks', 'marver', 'fire', 'done', 'flick'];

async function init(query) {
  const r = await fetch(`${origin}/api/init`, { headers: { referer: `${origin}/game.html?${query}` } });
  return r.json();
}

/** The master's log with a human's small misses: some breaths held a little long, some short. */
function humanise(log, seed = 3, amount = 6) {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const tr = [];
  for (let i = 0; i < log.ev.length; i += 3) tr.push([log.ev[i], log.ev[i + 1], log.ev[i + 2]]);
  for (const t of tr) if (FIELDS[t[1]] === 'blow' && t[2] === 0 && t[0] > 0) t[0] += Math.round((rnd() - 0.3) * amount);
  tr.sort((a, b) => a[0] - b[0]);
  return { ...log, ev: tr.flat() };
}

async function open(sz, query, { user, seen = ALL_SEEN, live = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: sz.w, height: sz.h }, deviceScaleFactor: sz.dpr, hasTouch: sz.touch, isMobile: sz.touch });
  await ctx.addInitScript(
    ({ seen, live }) => {
      if (sessionStorage.getItem('cap')) return;
      sessionStorage.setItem('cap', '1');
      localStorage.setItem('glowblown:apprentice', '1');
      localStorage.setItem('glowblown:seen', JSON.stringify(seen));
      if (live) localStorage.setItem('glowblown:live', JSON.stringify(live));
      else localStorage.removeItem('glowblown:live');
    },
    { seen, live }
  );
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${sz.tag}] pageerror`, e.message));
  await page.goto(`${origin}/game.html?user=${user}${query ? `&${query}` : ''}`);
  await page.waitForFunction(() => !!window.wk?.current?.session, null, { timeout: 40000 });
  await page.waitForFunction(() => !document.querySelector('.wk-poster'), null, { timeout: 20000 }).catch(() => {});
  await wait(2500);
  return { ctx, page };
}

const hideHud = (page) => page.addStyleTag({ content: '.wk > :not(.wk-canvas){visibility:hidden !important}' });

/** Plays a gesture log through the live workshop from the first tick. */
async function autopilot(page, log, quiet = '') {
  await page.evaluate(({ log, quiet }) => {
    const F = ['blow', 'tilt', 'roll', 'jacks', 'marver', 'fire', 'done', 'flick'];
    const wk = window.wk;
    const s = wk.current.session;
    const ev = log.ev;
    const cur = { blow: 0, tilt: 0, roll: 0, jacks: -1, marver: 0, fire: 0 };
    let k = 0;
    let flick = 0;
    let done = false;
    let salFire = false;
    const adv = () => {
      const t = s.state.tick;
      while (k + 2 < ev.length && ev[k] <= t) {
        const f = F[ev[k + 1]];
        const v = ev[k + 2];
        if (f === 'flick') flick += v;
        else if (f === 'done') done = true;
        else {
          // the coach hears the gestures a thumb would make (so Sal's hints behave as in play)
          const kind = f === 'blow' ? 'blow' : f;
          if (v > 0 && cur[f] <= 0 && kind !== quiet && kind !== 'fire') wk.coach?.saw(kind);
          cur[f] = v;
        }
        if (f === 'flick' && quiet !== 'spin') wk.coach?.saw('spin');
        k += 3;
      }
      // Sal's breath is drawn from the same window (he inhales a moment before)
      let soon = cur.fire > 0;
      for (let j = k; j + 2 < ev.length && ev[j] <= t + 20; j += 3) if (F[ev[j + 1]] === 'fire') soon = ev[j + 2] > 0;
      if (soon !== salFire) {
        salFire = soon;
        wk.onFire(soon);
      }
    };
    wk.input.intents = () => {
      adv();
      return { blow: cur.blow > 0, fire: cur.fire > 0, tilt: cur.tilt / 100, jacksMm: cur.jacks, marver: cur.marver > 0, done };
    };
    wk.input.takeFlick = () => {
      adv();
      const v = flick;
      flick = 0;
      return v;
    };
    const set = s.set.bind(s);
    s.set = (f, v) => set(f, f === 'fire' ? cur.fire : v);
    wk.arm();
  }, { log, quiet });
}

const tickOf = (page) => page.evaluate(() => window.wk.current.session.state.tick);
async function untilTick(page, t) {
  await page.waitForFunction((t) => (window.wk.current.session?.state.tick ?? 0) >= t, t, { timeout: 60000, polling: 16 });
}
async function shot(page, id) {
  await page.screenshot({ path: path.join(out, `${id}.png`) });
  console.log('shot', id, await tickOf(page).catch(() => ''));
}

/** CDP screencast into numbered JPEG frames with their timestamps. */
async function screencast(page, id) {
  const dir = path.join(out, id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const stamps = [];
  cdp.on('Page.screencastFrame', async (f) => {
    const n = stamps.length;
    stamps.push(f.metadata.timestamp);
    fs.writeFileSync(path.join(dir, `${String(n).padStart(5, '0')}.jpg`), Buffer.from(f.data, 'base64'));
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
  return async () => {
    await cdp.send('Page.stopScreencast').catch(() => {});
    fs.writeFileSync(path.join(dir, 'stamps.json'), JSON.stringify(stamps));
    console.log('cast', id, stamps.length, 'frames');
  };
}

let userN = 0;
const fresh = (p) => `${p}${Date.now() % 1e5}${userN++}`;

// 1. The first screen of a day: the drop, Sal and the order taped up big
for (const [day, sz] of [['2026-12-11', WIDE], ['2026-12-11', PHONE], ['2026-12-12', PHONE], ['2026-12-09', PHONE]]) {
  const id = `start-${day}-${sz.tag}`;
  if (!want(id)) continue;
  const { ctx, page } = await open(sz, `day=${day}`, { user: fresh('s') });
  await shot(page, id);
  await ctx.close();
}

// 2. A piece in progress, with the workshop's own words on paper and drawing lines
const PLAY = [
  ['2026-12-11', WIDE, [150, 280, 470, 720]],
  ['2026-12-11', PHONE, [150, 280, 470, 720]],
  ['2026-12-08', WIDE, [380, 860]],
  ['2026-12-08', PHONE, [380, 860]],
  ['2026-12-09', WIDE, [400]],
  ['2026-12-09', PHONE, [400]],
];
for (const [day, sz, ticks] of PLAY) {
  const id = `play-${day}-${sz.tag}`;
  if (!want(id)) continue;
  const j = await init(`day=${day}&user=x`);
  const { ctx, page } = await open(sz, `day=${day}`, { user: fresh('p') });
  await autopilot(page, j.order.master);
  for (const t of ticks) {
    await untilTick(page, t);
    await shot(page, `${id}-${t}`);
  }
  await ctx.close();
}

// 3. A technique the player meets for the first time: Sal's drawn hint shows the gesture
for (const [day, tech, sz, ticks] of [['2026-12-02', 'jacks', WIDE, [170, 205, 225]], ['2026-12-02', 'jacks', PHONE, [170, 205, 225]], ['2026-12-03', 'tilt', WIDE, [360, 400, 420]], ['2026-12-03', 'tilt', PHONE, [360, 400, 420]]]) {
  const id = `hint-${tech}-${sz.tag}`;
  if (!want(id)) continue;
  const j = await init(`day=${day}&user=x`);
  const { ctx, page } = await open(sz, `day=${day}`, { user: fresh('h'), seen: ALL_SEEN.filter((t) => t !== tech) });
  await autopilot(page, j.order.master, tech);
  for (const t of ticks) {
    await untilTick(page, t);
    await wait(30);
    await shot(page, `${id}-${t}`);
  }
  await ctx.close();
}

// 4. Clean frames of the glass near the end of each master run (the week, the ornaments, the cover)
const DAYS = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'];
for (const day of DAYS) {
  const id = `clean-${day}`;
  if (!want(id)) continue;
  const j = await init(`day=${day}&user=x`);
  const m = j.order.master;
  const live = { v: 1, day, ev: m.ev, tick: m.endTick - 1, finished: false, savedAt: Date.now() };
  const { ctx, page } = await open(WIDE, `day=${day}`, { user: fresh('c'), live });
  await hideHud(page);
  await wait(400);
  await shot(page, id);
  const g = await page.evaluate(() => window.wk.scene?.anchor?.('glass') ?? null);
  fs.writeFileSync(path.join(out, `${id}.json`), JSON.stringify({ glass: g, title: j.order.title, glassKind: j.order.glass, theme: j.order.theme }));
  await ctx.close();
}

// 5. Finished pieces cooled on the windowsill, one per sort of glass
const SILL = [['2026-12-05', 'hard'], ['2026-12-04', 'clear'], ['2026-12-03', 'cobalt'], ['2026-12-01', 'ruby'], ['2026-12-06', 'opal']];
for (const [day, kind] of SILL) {
  const id = `sill-${kind}`;
  if (!want(id)) continue;
  const j = await init(`day=${day}&user=x`);
  const m = j.order.master;
  const live = { v: 1, day, ev: m.ev, tick: m.endTick, finished: true, savedAt: Date.now() };
  const { ctx, page } = await open(WIDE, `day=${day}`, { user: fresh('k'), live });
  await wait(9000);
  await hideHud(page);
  await wait(300);
  await shot(page, id);
  await ctx.close();
}

// 6. One player's real days: ember blows the last two weeks (one day missed) through the API,
//    then plays today's order in the workshop for the result, the shelf and the log
if (want('ember')) {
  const today = (await init('user=x')).day;
  const dayKey = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).toISOString().slice(0, 10);
  const back = (n) => dayKey(new Date(Date.parse(`${today}T00:00:00Z`) - n * 864e5).toISOString());
  for (let n = 13; n >= 1; n--) {
    if (n === 4) continue;
    const day = back(n);
    const j = await init(`day=${day}&user=ember`);
    const log = humanise(j.order.master, n * 7 + 1, 10);
    const r = await fetch(`${origin}/api/attempt`, {
      method: 'POST',
      headers: { referer: `${origin}/game.html?day=${day}&user=ember`, 'content-type': 'application/json' },
      body: JSON.stringify({ log, client: { score: 0, hash: '' } }),
    }).then((r) => r.json());
    console.log('ember', day, j.order.title, r.ok ? `${r.result?.matchPm ?? r.piece?.matchPm ?? ''}` : JSON.stringify(r.error));
    await wait(3100);
  }
  // today's piece blown live in the workshop (with small misses), then the returned order
  for (const sz of [WIDE, PHONE]) {
    const j = await init(`user=ember`);
    const { ctx, page } = await open(sz, '', { user: 'ember' });
    await autopilot(page, humanise(j.order.master, sz === WIDE ? 5 : 9, 8));
    await untilTick(page, Math.round(j.order.master.endTick * 0.6));
    await shot(page, `ember-play-${sz.tag}`);
    await page.waitForSelector('text=Blow again', { timeout: 40000 }).catch(() => console.log('no result'));
    await wait(2500);
    await shot(page, `ember-result-${sz.tag}`);
    await page.getByRole('button', { name: /Your shelf/i }).first().click().catch(() => console.log('no shelf button'));
    await wait(2500);
    await shot(page, `ember-shelf-${sz.tag}`);
    await page.getByRole('button', { name: /Back to your piece/i }).first().click().catch(() => {});
    await wait(900);
    await page.getByRole('button', { name: /log/i }).first().click().catch(() => console.log('no log button'));
    await wait(2500);
    await shot(page, `ember-log-${sz.tag}`);
    await ctx.close();
    await wait(3100);
  }
}

// 7. A Challenge: the rival's run plays tick for tick on its own pipe beside yours
for (const sz of [WIDE, PHONE]) {
  const id = `race-${sz.tag}`;
  if (!want(id)) continue;
  const j = await init(`post=challenge&day=2026-12-04&user=x`);
  const { ctx, page } = await open(sz, 'post=challenge&day=2026-12-04', { user: fresh('r') });
  await shot(page, `${id}-start`);
  await autopilot(page, humanise(j.order.master, 11, 10));
  for (const t of [120, 230]) {
    await untilTick(page, t);
    await shot(page, `${id}-${t}`);
  }
  await page.waitForSelector('text=Blow again', { timeout: 40000 }).catch(() => {});
  await wait(2500);
  await shot(page, `${id}-result`);
  await ctx.close();
}

// 8. A community order: Sunday's ticket names the player who sent it in
for (const sz of [WIDE, PHONE]) {
  const id = `commission-${sz.tag}`;
  if (!want(id)) continue;
  const { ctx, page } = await open(sz, 'post=commission&day=2026-12-04', { user: fresh('m') });
  await shot(page, id);
  await ctx.close();
}

// 9. The post in the feed: today's order, a Challenge, and the post after you played
const FEED = [
  ['feed-daily-p', { width: 390, height: 512 }, 'user=newcomer'],
  ['feed-daily-w', { width: 880, height: 512 }, 'user=newcomer'],
  ['feed-challenge-p', { width: 390, height: 512 }, 'post=challenge&user=newcomer'],
  ['feed-commission-p', { width: 390, height: 512 }, 'post=commission&day=2026-12-04&user=newcomer'],
  ['feed-played-p', { width: 390, height: 512 }, 'user=ember'],
];
for (const [id, vp, q] of FEED) {
  if (!want(id)) continue;
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${origin}/splash.html?${q}`);
  await wait(5000);
  await shot(page, id);
  await ctx.close();
}

// 10. Moving loops for the README: a whole piece, and a Challenge race
for (const [id, q, user] of [['loop-piece', 'day=2026-12-04', fresh('v')], ['loop-race', 'post=challenge&day=2026-12-04', fresh('q')]]) {
  if (!want(id)) continue;
  const j = await init(`${q}&user=x`);
  const { ctx, page } = await open(LOOP, q, { user });
  const stop = await screencast(page, id);
  await wait(1200);
  await autopilot(page, id === 'loop-race' ? humanise(j.order.master, 11, 10) : j.order.master);
  await page.waitForFunction(() => window.wk.current.stage !== 'play', null, { timeout: 60000 });
  await wait(id === 'loop-race' ? 7000 : 6500);
  await stop();
  await ctx.close();
}

// 11. Close frames for the gallery cover: a hot drop on the pipe, and Sal's fire on it
const COVER = { tag: 'c', w: 1200, h: 800, dpr: 3, touch: false };
for (const [day, ticks] of [['2026-12-07', [40, 100, 170]], ['2026-12-14', [120, 230]], ['2026-12-11', [0, 60, 140]]]) {
  if (!want('cover-drop')) continue;
  const j = await init(`day=${day}&user=x`);
  for (const t of ticks) {
    const live = { v: 1, day, ev: j.order.master.ev, tick: t, finished: false, savedAt: Date.now() };
    const { ctx, page } = await open(COVER, `day=${day}`, { user: fresh('d'), live });
    await hideHud(page);
    await wait(500);
    await shot(page, `cover-drop-${day}-${t}`);
    const g = await page.evaluate(() => window.wk.scene?.anchor?.('glass') ?? null);
    fs.writeFileSync(path.join(out, `cover-drop-${day}-${t}.json`), JSON.stringify(g));
    await ctx.close();
  }
}
if (want('cover-fire')) {
  const j = await init('day=2026-12-08&user=x');
  const { ctx, page } = await open(COVER, 'day=2026-12-08', { user: fresh('f') });
  await hideHud(page);
  await autopilot(page, j.order.master);
  for (const t of [300, 340, 400]) {
    await untilTick(page, t);
    await shot(page, `cover-fire-${t}`);
  }
  await ctx.close();
}

// 12. Studio frames for the cover: the same scene drawn at full resolution (no pixel budget), the
//     order's outline hidden, and the camera's view cropped around the glass (setViewOffset), so the
//     close-up is rendered, not enlarged. Saved 2x supersampled; compose.mjs scales it down.
const STUDIO = { tag: 's', w: 1200, h: 800, dpr: 4, touch: false };
async function studio(page, zoom, dx = 0, dy = 0) {
  await page.evaluate(async ({ zoom, dx, dy }) => {
    const q = await import('/game/quality.ts');
    for (const t of Object.values(q.TIER_SETTINGS)) { t.dpr = 4; t.maxPixels = 1e8; }
    for (let i = 0; i < q.SCALE_STEPS.length; i++) q.SCALE_STEPS[i] = 1;
    window.dispatchEvent(new Event('resize'));
    const d = window.wk.scene._debug;
    d.ghost.visible = false;
    window.__frame = () => {
      // the anchor is projected through the camera: measure it on the full view
      d.camera.clearViewOffset();
      d.camera.updateMatrixWorld();
      const g = window.wk.scene.anchor('glass');
      const W = innerWidth, H = innerHeight, w = W / zoom, h = H / zoom;
      d.camera.setViewOffset(W, H, Math.max(0, Math.min(W - w, g.x + dx - w / 2)), Math.max(0, Math.min(H - h, g.y + dy - h / 2)), w, h);
    };
    window.__frame();
  }, { zoom, dx, dy });
  await wait(700);
}
const STUDIO_SHOTS = [
  // id, query, log: 'master' | 'finished' | 'idle', ticks or ms, zoom, dx, dy
  ['studio-bauble', 'day=2026-12-15', 'master', [470, 560, 640, 760], 2.4, 30, 10],
  ['studio-fire', 'day=2026-12-08', 'master', [330, 400, 820], 1.7, 120, -10],
  ['studio-cool', 'day=2026-12-04', 'finished', [300, 900, 1600, 2400], 2.3, 20, 10],
  ['studio-cooling', 'day=2026-12-04', 'cooling', [0, 250, 600, 1000], 2.2, 20, 10],
  ['studio-cooling-bauble', 'day=2026-12-15', 'cooling', [0, 250, 600, 1000], 2.3, 20, 10],
];
for (const [id, q, mode, marks, zoom, dx, dy] of STUDIO_SHOTS) {
  if (!want(id)) continue;
  const day = q.slice(4);
  const j = await init(`${q}&user=x`);
  const m = j.order.master;
  const live = mode === 'finished' ? { v: 1, day, ev: m.ev, tick: m.endTick, finished: true, savedAt: Date.now() } : null;
  const ctx = await browser.newContext({ viewport: { width: STUDIO.w, height: STUDIO.h }, deviceScaleFactor: STUDIO.dpr });
  await ctx.addInitScript(({ live }) => {
    localStorage.setItem('glowblown:apprentice', '1');
    localStorage.setItem('glowblown:seen', JSON.stringify(['breath', 'spin', 'fire', 'jacks', 'tilt', 'marver']));
    if (live) localStorage.setItem('glowblown:live', JSON.stringify(live));
  }, { live });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(`${origin}/game.html?user=${fresh('z')}&${q}`);
  await page.waitForFunction(() => !!window.wk?.current?.session && !!window.wk.scene, null, { timeout: 60000 });
  await hideHud(page);
  const t0 = Date.now();
  await studio(page, zoom, dx, dy);
  if (mode === 'master') {
    await autopilot(page, m);
    for (const t of marks) {
      await untilTick(page, t);
      await page.evaluate(() => window.__frame());
      await shot(page, `${id}-${t}`);
    }
  } else if (mode === 'cooling') {
    // the master's piece is finished live; the frames catch it between molten and clear
    await autopilot(page, m);
    await page.waitForFunction(() => window.wk.current.stage !== 'play', null, { timeout: 90000, polling: 16 });
    const t1 = Date.now();
    for (const ms of marks) {
      while (Date.now() - t1 < ms) await wait(10);
      await page.evaluate(() => window.__frame());
      await shot(page, `${id}-${ms}`);
    }
  } else {
    for (const ms of marks) {
      while (Date.now() - t0 < ms) await wait(20);
      await page.evaluate(() => window.__frame());
      await shot(page, `${id}-${ms}`);
    }
  }
  console.log(id, 'canvas', await page.evaluate(() => document.querySelector('canvas').width));
  await ctx.close();
}

await browser.close();
console.log('done');
