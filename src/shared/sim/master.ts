// The master gaffer: plays a program of techniques through a live session, exactly as a player
// would (the same set() calls, the same quantization), so its log is an ordinary gesture log.
// The generator builds the order of the day from what the master makes.

import { createSession, type Session } from './session';
import type { Order, Technique } from './types';

/** One technique with its parameters. Times in seconds, positions in cm from the pipe. */
export type Step =
  | { do: 'puff'; n: number; on: number; off: number }
  | { do: 'fire'; t: number }
  | { do: 'jacks'; from: number; to: number; t: number }
  | { do: 'tilt'; v: number; t: number; keep?: number }
  | { do: 'marver'; t: number }
  | { do: 'spin'; t: number; keep: number }
  | { do: 'rest'; t: number };

export type Program = Step[];

const TECH: Record<Step['do'], Technique | null> = {
  puff: 'breath',
  fire: 'fire',
  jacks: 'jacks',
  tilt: 'tilt',
  marver: 'marver',
  spin: 'spin',
  rest: null,
};

/** Technique a step stands for (a tilt held at a fast spin is a spin technique too). */
function stepTechniques(s: Step): Technique[] {
  const t = TECH[s.do];
  const out: Technique[] = t ? [t] : [];
  if (s.do === 'tilt' && (s.keep ?? KEEP) > KEEP) out.push('spin');
  return out;
}

/** The program without one technique: its steps are dropped, a fast spin falls back to the usual one. */
export function withoutTechnique(p: Program, tech: Technique): Program {
  const out: Program = [];
  for (const s of p) {
    if (TECH[s.do] === tech) continue;
    if (tech === 'spin' && s.do === 'tilt') out.push({ ...s, keep: KEEP });
    else out.push(s);
  }
  return out;
}

/** Technique signs of a program, in order of first use; spin is always part of the work. */
export function techniquesOf(p: Program): Technique[] {
  const out: Technique[] = [];
  for (const s of p) {
    for (const t of stepTechniques(s)) if (!out.includes(t)) out.push(t);
  }
  if (!out.includes('spin')) out.splice(out.includes('breath') ? 1 : 0, 0, 'spin');
  return out;
}

type Phase = {
  kind: 'blow' | 'rest' | 'fire' | 'jacks' | 'tilt' | 'marver' | 'spin';
  ticks: number;
  a?: number | undefined;
  b?: number | undefined;
};

function phasesOf(p: Program): Phase[] {
  const out: Phase[] = [];
  const sec = (x: number) => Math.max(1, Math.round(x * 60));
  for (const s of p) {
    switch (s.do) {
      case 'puff':
        for (let i = 0; i < s.n; i++) {
          out.push({ kind: 'blow', ticks: sec(s.on) });
          out.push({ kind: 'rest', ticks: sec(s.off) });
        }
        break;
      case 'fire':
        out.push({ kind: 'fire', ticks: sec(s.t) });
        out.push({ kind: 'rest', ticks: sec(0.3) });
        break;
      case 'jacks':
        out.push({ kind: 'jacks', ticks: sec(s.t), a: s.from, b: s.to });
        break;
      case 'tilt':
        out.push({ kind: 'tilt', ticks: sec(s.t), a: s.v, b: s.keep });
        break;
      case 'marver':
        out.push({ kind: 'marver', ticks: sec(s.t) });
        break;
      case 'spin':
        out.push({ kind: 'spin', ticks: sec(s.t), a: s.keep });
        break;
      case 'rest':
        out.push({ kind: 'rest', ticks: sec(s.t) });
        break;
    }
  }
  return out;
}

/** Spin the master keeps between techniques: a flick whenever the pipe slows below this. */
const KEEP = 4.5;

/** Plays a program on the order's physics. Returns the finished session. */
export function playProgram(order: Order, program: Program, maxSeconds = 150): Session {
  const run = createSession(order);
  const s = run.state;
  const ph = phasesOf(program);
  let pi = 0;
  let left = ph.length > 0 ? ph[0]!.ticks : 0;
  const maxTicks = maxSeconds * 60;
  while (!run.done() && s.tick < maxTicks) {
    const cur = pi < ph.length ? ph[pi]! : null;
    if (!cur) {
      run.set('blow', 0);
      run.set('fire', 0);
      run.set('jacks', -1);
      run.set('tilt', 0);
      run.set('marver', 0);
      run.set('done', 1);
      run.step();
      continue;
    }
    const keep = cur.kind === 'spin' ? (cur.a ?? KEEP) : cur.kind === 'tilt' ? (cur.b ?? KEEP) : KEEP;
    if (s.omega < keep) run.set('flick', keep > KEEP ? 255 : 150);
    run.set('blow', cur.kind === 'blow' ? 255 : 0);
    if (cur.kind === 'jacks') {
      const f = 1 - left / cur.ticks;
      const z = (cur.a ?? 1) + ((cur.b ?? cur.a ?? 1) - (cur.a ?? 1)) * f;
      run.set('jacks', z * 10);
    } else run.set('jacks', -1);
    run.set('fire', cur.kind === 'fire' ? 1 : 0);
    run.set('tilt', cur.kind === 'tilt' ? (cur.a ?? 0) : 0);
    run.set('marver', cur.kind === 'marver' ? 1 : 0);
    run.step();
    left--;
    if (left <= 0) {
      pi++;
      left = pi < ph.length ? ph[pi]!.ticks : 0;
    }
  }
  if (!run.done()) {
    run.set('done', 1);
    run.step();
  }
  return run;
}
