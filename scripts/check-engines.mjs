// Cross-engine determinism: the server replays attempts in Node (V8) while players run the same
// simulation in Chrome (V8), Safari and the iOS app (JavaScriptCore) or Firefox (SpiderMonkey).
// Bundles scripts/engines-entry.ts, runs it in Node and in every Playwright browser installed,
// and requires identical simulation fingerprints. Native Math is reported for information.
//   npm run check:engines
// Needs playwright-core (devDependency) and its browsers in the Playwright cache
// (npx playwright-core install webkit chromium firefox, if missing).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'gaffer-engines-'));

await build({
  configFile: false,
  logLevel: 'warn',
  root,
  build: {
    outDir: out,
    emptyOutDir: true,
    minify: false,
    lib: { entry: path.join(root, 'scripts/engines-entry.ts'), name: 'SimProbe', formats: ['iife'], fileName: () => 'probe.js' },
  },
});
const code = fs.readFileSync(path.join(out, 'probe.js'), 'utf8');
fs.rmSync(out, { recursive: true, force: true });

const results = {};
const sandbox = { btoa, atob, TextEncoder, URLSearchParams, DataView, ArrayBuffer };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
results[`node ${process.version}`] = vm.runInContext('SimProbe.runProbe()', sandbox);

let playwright;
try {
  playwright = await import('playwright-core');
} catch {
  console.warn('playwright-core is not installed: only Node was checked.');
}
if (playwright) {
  for (const name of ['webkit', 'chromium', 'firefox']) {
    let browser;
    try {
      browser = await playwright[name].launch();
    } catch (e) {
      console.warn(`skip ${name}: ${String(e.message).split('\n')[0]}`);
      continue;
    }
    try {
      const page = await browser.newPage();
      await page.setContent('<!doctype html><html><body></body></html>');
      await page.addScriptTag({ content: code });
      results[`${name} ${browser.version()}`] = await page.evaluate('SimProbe.runProbe()');
    } finally {
      await browser.close();
    }
  }
}

const names = Object.keys(results);
const ref = results[names[0]];
let failed = false;
console.log(`engines: ${names.join(', ')}\n`);
for (const n of names) {
  const r = results[n];
  const simSame = JSON.stringify(r.sim) === JSON.stringify(ref.sim);
  const detSame = r.detmath === ref.detmath;
  if (!simSame || !detSame) failed = true;
  const nativeDiff = Object.keys(r.native).filter((k) => r.native[k] !== ref.native[k]);
  console.log(
    `${n.padEnd(22)} sim ${simSame ? 'same' : 'DIFFERENT'} · detmath ${detSame ? 'same' : 'DIFFERENT'} · native Math differs in: ${nativeDiff.join(', ') || 'none'}`
  );
}
if (names.length < 2) {
  console.error('\nOnly one engine ran; nothing was compared.');
  process.exit(1);
}
console.log(failed ? '\nENGINES DISAGREE: server replay would not match players.' : '\nAll engines agree bit for bit.');
process.exit(failed ? 1 : 0);
