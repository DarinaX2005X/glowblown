// Proves that `npm run check` catches broken builds. Copies the project to a temp folder, breaks
// it in one way at a time, runs the check there and expects it to fail. Exit 0 only if every
// breakage was caught. The real project is never modified.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Each mutation: a file, a text to find (must exist) and its replacement; `expect` = step that should fail. */
const MUTATIONS = [
  {
    name: 'type error in shared code',
    file: 'src/shared/day.ts',
    find: 'export const DAYS_KEPT = 30;',
    replace: "export const DAYS_KEPT: number = '30';",
    expect: 'types',
  },
  {
    name: 'engine-dependent math in the simulation',
    file: 'src/shared/sim/kernel.ts',
    find: 'pinch = exp(-(d * d) / 0.004) * pinchD;',
    replace: 'pinch = Math.exp(-(d * d) / 0.004) * pinchD;',
    expect: 'lint',
  },
  {
    name: 'physics drift without a version bump',
    file: 'src/shared/sim/kernel.ts',
    find: 's.omega *= 0.997;',
    replace: 's.omega *= 0.996;',
    expect: 'tests',
  },
  {
    name: 'Redis key written without TTL',
    file: 'src/server/core/posts.ts',
    find: "  await store.hSet(K.post(post.id), { kind: 'daily', day });\n  await store.expire(K.post(post.id), TTL_SEC);",
    replace: "  await store.hSet(K.post(post.id), { kind: 'daily', day });",
    expect: 'tests',
  },
  {
    name: 'three.js pulled into the inline view',
    file: 'src/client/splash/main.tsx',
    find: "import '../index.css';",
    replace: "import '../index.css';\nimport { WebGLRenderer } from 'three';\nconsole.log(new WebGLRenderer());",
    expect: 'audit',
  },
  {
    name: 'menu endpoint in devvit.json with no route',
    file: 'devvit.json',
    find: '"endpoint": "/internal/menu/date-post"',
    replace: '"endpoint": "/internal/menu/date-posts"',
    expect: 'audit',
  },
  {
    name: 'server code imported by the client',
    file: 'src/client/game/main.tsx',
    find: "import { runLoop, type Loop } from './loop';",
    replace: "import { runLoop, type Loop } from './loop';\nimport { createApp } from '../../server/app';\nconsole.log(createApp);",
    expect: 'types|build',
  },
  {
    name: 'devvit.json value outside the schema',
    file: 'devvit.json',
    find: '"height": "tall"',
    replace: '"height": "huge"',
    expect: 'build|audit',
  },
  {
    name: 'invalid devvit.json',
    file: 'devvit.json',
    find: '"name": "gaffer",',
    replace: '"name": "gaffer",,',
    expect: 'build|audit',
  },
];

const SKIP = new Set(['node_modules', 'dist', '.git']);

/** Fresh copy per run: a failed step (tsc emitting next to sources) must not leak into the next one. */
function withCopy(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gaffer-broken-'));
  const link = path.join(tmp, 'node_modules');
  fs.cpSync(root, tmp, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });
  fs.symlinkSync(path.join(root, 'node_modules'), link, 'junction');
  try {
    return fn(tmp);
  } finally {
    // Remove the node_modules link itself first, never its target.
    try {
      fs.unlinkSync(link);
    } catch {
      fs.rmdirSync(link);
    }
    if (fs.existsSync(link)) {
      console.error(`Could not unlink ${link}; remove ${tmp} by hand (unlink node_modules first).`);
      process.exitCode = 1;
    } else {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

function runCheck(dir) {
  const r = spawnSync(process.execPath, ['scripts/check.mjs'], { cwd: dir, encoding: 'utf8' });
  const out = `${r.stdout}\n${r.stderr}`;
  return { status: r.status, failedAt: /CHECK FAILED at step "(\w+)"/.exec(out)?.[1] ?? null, out };
}

function tail(text, lines = 12) {
  return text.split('\n').filter((l) => l.trim()).slice(-lines).map((l) => `    | ${l}`).join('\n');
}

// The untouched copy must pass, otherwise every "caught" below would be meaningless.
const baseline = withCopy(runCheck);
if (baseline.status !== 0) {
  console.error(`Baseline check fails at "${baseline.failedAt}". Fix the project first (npm run check).\n${tail(baseline.out)}`);
  process.exit(1);
}
console.log('baseline   untouched copy passes');

let missed = 0;
for (const m of MUTATIONS) {
  const [verdict, detail] = withCopy((dir) => {
    const file = path.join(dir, m.file);
    const original = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
    if (!original.includes(m.find)) return ['OUTDATED', `"${m.find.slice(0, 40)}..." not found in ${m.file}`];
    fs.writeFileSync(file, original.replace(m.find, m.replace));
    const { status, failedAt, out } = runCheck(dir);
    if (status === 0 || !failedAt) return ['NOT CAUGHT', `check passed\n${tail(out)}`];
    // Caught, but not by the guard meant for it: that guard may be broken.
    if (!new RegExp(`^(${m.expect})$`).test(failedAt)) return ['WRONG STEP', `failed at ${failedAt}, expected ${m.expect}\n${tail(out)}`];
    return ['caught', `at ${failedAt}`];
  });
  if (verdict !== 'caught') missed++;
  console.log(`${verdict.padEnd(10)} ${m.name}: ${detail}`);
}

console.log(`\n${MUTATIONS.length - missed}/${MUTATIONS.length} broken builds caught`);
process.exit(missed === 0 && !process.exitCode ? 0 : 1);
