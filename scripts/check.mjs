// One command that says whether the product is shippable: types, lint (including the
// simulation determinism rules), unit tests (sim golden, replay budget, API flows, TTL),
// production build, and the audit of what Reddit will receive. Exit code 0 = shippable.
//   node scripts/check.mjs          all steps, stops at the first failure
//   node scripts/check.mjs --quick  types, lint, tests (no build, no audit)

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit } from './audit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (p) => path.join(root, 'node_modules', p);
const quick = process.argv.includes('--quick');

const steps = [
  ['types', [bin('typescript/bin/tsc'), '--build']],
  ['lint', [bin('eslint/bin/eslint.js'), 'src', 'scripts']],
  ['tests', [bin('vitest/vitest.mjs'), 'run']],
  ...(quick ? [] : [['build', [bin('vite/bin/vite.js'), 'build']]]),
];

const started = Date.now();
for (const [name, args] of steps) {
  const t = Date.now();
  process.stdout.write(`\n== ${name} ==\n`);
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\nCHECK FAILED at step "${name}" (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    process.exit(1);
  }
  console.log(`-- ${name} ok (${((Date.now() - t) / 1000).toFixed(1)} s)`);
}

if (!quick) {
  process.stdout.write('\n== audit ==\n');
  const { problems, notes } = audit(root);
  for (const n of notes) console.log(`   ${n}`);
  if (problems.length) {
    for (const p of problems) console.error(` x ${p}`);
    console.error(`\nCHECK FAILED at step "audit" (${problems.length} problem${problems.length > 1 ? 's' : ''})`);
    process.exit(1);
  }
  console.log('-- audit ok');
}

console.log(`\nCHECK PASSED in ${((Date.now() - started) / 1000).toFixed(1)} s`);
