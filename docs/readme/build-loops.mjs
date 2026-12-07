// Turns the screencasts recorded by capture.mjs into the README loops (animated WebP, needs ffmpeg).
//   node docs/readme/build-loops.mjs <rawDir> [loop-piece|loop-race]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const raw = path.resolve(process.argv[2] ?? 'capture-raw');
const only = process.argv[3] ?? '';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));

const LOOPS = [
  // id, from second, to second, speed, output
  ['loop-piece', 0.3, 21.9, 1.5, 'loop-piece.webp'],
  ['loop-race', 1.4, Infinity, 1.5, 'loop-race.webp'],
];

for (const [id, from, to, speed, file] of LOOPS) {
  const dir = path.join(raw, id);
  if ((only && id !== only) || !fs.existsSync(dir)) continue;
  const stamps = JSON.parse(fs.readFileSync(path.join(dir, 'stamps.json'), 'utf8'));
  const t0 = stamps[0];
  // the screencast sends a frame when the picture changes: each frame lasts until the next one
  const lines = ['ffconcat version 1.0'];
  let last = null;
  for (let i = 0; i < stamps.length; i++) {
    const t = stamps[i] - t0;
    if (t < from || t > to) continue;
    const next = i + 1 < stamps.length ? Math.min(stamps[i + 1] - t0, to) : t + 1 / 30;
    const name = `${String(i).padStart(5, '0')}.jpg`;
    lines.push(`file '${name}'`, `duration ${Math.max(0.001, next - t).toFixed(4)}`);
    last = name;
  }
  // hold the last frame a moment before the loop starts over
  lines.push(`file '${last}'`, 'duration 1.4', `file '${last}'`);
  const list = path.join(dir, 'list.ffconcat');
  fs.writeFileSync(list, lines.join('\n'));
  const out = path.join(here, file);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `setpts=PTS/${speed},fps=12,scale=720:-1:flags=lanczos`,
    '-loop', '0', '-c:v', 'libwebp_anim', '-quality', '72', '-compression_level', '6', out], { stdio: 'inherit' });
  console.log(file, Math.round(fs.statSync(out).size / 1024), 'KB');
}
