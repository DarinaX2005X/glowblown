// Orders. Inverse generation: the seed of the day picks the week's technique, a glass, colours and a
// master program (a short sequence of techniques with parameters). The master plays the program on
// the same simulation through an ordinary session; its piece becomes the target silhouette and its
// result becomes par. A candidate is rejected if the piece does not survive, if a whim of the
// customer is not met, or if the same program without the technique of the day would still earn
// full marks (the day must really need its technique). So every order is solvable by construction,
// its master log is the proof, and a day costs a handful of runs, not a search.

import { dayIndex, dayNumber, weekday, type DayKey } from '../day';
import { pieceLength, type SimState } from './kernel';
import { playProgram, techniquesOf, withoutTechnique, type Program, type Step } from './master';
import { hashString, rng } from './rng';
import { evaluate, meanWall, strikePm, twistTurns } from './score';
import { runLog } from './session';
import {
  GestureLogError,
  PROFILE_SAMPLES,
  SIM_VERSION,
  TICK_HZ,
  type Casing,
  type ColorKey,
  type Condition,
  type GestureLog,
  type GlassId,
  type Order,
  type QuantProfile,
  type ReplayResult,
  type ShapeId,
  type Stripes,
  type Technique,
  type Theme,
} from './types';

const SALT = 'glowblown-orders-v1';
const MAX_CANDIDATES = 10;

/** Monday first (day.ts weekday: 0 = Monday). */
const WEEK: readonly Theme[] = ['breath', 'fire', 'jacks', 'gravity', 'spin', 'master', 'commission'];
const DIFFICULTY: Record<Theme, number> = {
  breath: 1,
  fire: 2,
  jacks: 3,
  gravity: 3,
  spin: 4,
  master: 5,
  commission: 3,
  apprentice: 1,
  free: 1,
};

/** What the customer may add on top of the shape; turned into a condition from the master's own run. */
type Whim = 'reheats' | 'time' | 'wall' | 'twist' | 'breaths' | 'strike';

type Draft = {
  shape: ShapeId;
  title: string;
  glass: GlassId;
  stripes: Stripes | null;
  casing: Casing | null;
  program: Program;
  whims: Whim[];
  /** Techniques the day is about: without any of them the master's program must fail. */
  needs: Technique[];
};

type Rand = {
  next: () => number;
  range: (a: number, b: number) => number;
  int: (a: number, b: number) => number;
  chance: (p: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
};

function rand(seed: number): Rand {
  const next = rng(seed);
  const range = (a: number, b: number) => a + (b - a) * next();
  const int = (a: number, b: number) => a + Math.floor(next() * (b - a + 1));
  return {
    next,
    range,
    int,
    chance: (p) => next() < p,
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)] as T,
  };
}

/** Rounds program numbers so that orders stay readable and stable. */
const q = (x: number) => Math.round(x * 20) / 20;

const STRIPE_COLORS: readonly ColorKey[] = ['cobalt', 'amber', 'ruby', 'sea', 'smoke'];
const FESTIVE_COLORS: readonly ColorKey[] = ['ruby', 'sea', 'amber'];

function stripesFor(R: Rand, glass: GlassId, festive: boolean, p: number): Stripes | null {
  if (!festive && !R.chance(p)) return null;
  const own = glass === 'cobalt' ? 'cobalt' : glass === 'ruby' ? 'ruby' : null;
  const colors = (festive ? FESTIVE_COLORS : STRIPE_COLORS).filter((c) => c !== own);
  return { count: R.int(2, 6), color: R.pick(colors) };
}

function puff(R: Rand, n: [number, number], on: [number, number]): Step {
  return { do: 'puff', n: R.int(n[0], n[1]), on: q(R.range(on[0], on[1])), off: q(R.range(0.7, 1.0)) };
}

/** December 9..16 is ornament week (the judging days of the hackathon fall in it). */
export function isFestive(day: DayKey): boolean {
  const m = /^\d{4}-12-(\d{2})$/.exec(day);
  if (!m) return false;
  const d = Number(m[1]);
  return d >= 9 && d <= 16;
}

// ---------------------------------------------------------------------------------------------
// Drafts per technique of the week
// ---------------------------------------------------------------------------------------------

function breathDraft(R: Rand, festive: boolean): Draft {
  const glass = R.pick<GlassId>(['clear', 'clear', 'opal', 'hard']);
  if (R.chance(0.35)) {
    // one long breath: the customer wants it in a single go
    return {
      shape: festive ? 'ornament' : 'sphere',
      title: festive ? 'One-breath bauble' : 'One-breath bubble',
      glass,
      stripes: stripesFor(R, glass, festive, 0.5),
      casing: null,
      program: [{ do: 'rest', t: q(R.range(0.3, 1)) }, { do: 'puff', n: 1, on: q(R.range(2.4, 3.4)), off: 1 }],
      whims: ['breaths'],
      needs: ['breath'],
    };
  }
  return {
    shape: festive ? 'ornament' : 'sphere',
    title: festive ? 'Glass bauble' : glass === 'opal' ? 'Opal globe' : 'Round bubble',
    glass,
    stripes: stripesFor(R, glass, festive, 0.5),
    casing: !festive && R.chance(0.2) ? { color: R.pick<ColorKey>(['cobalt', 'amber', 'sea']), frac: 0.2 } : null,
    program: [puff(R, [4, 7], [0.7, 1.0])],
    whims: R.chance(0.3) ? ['time'] : R.chance(0.3) ? ['wall'] : R.chance(0.4) ? ['reheats'] : [],
    needs: ['breath'],
  };
}

function fireDraft(R: Rand, festive: boolean): Draft {
  const ruby = !festive && R.chance(0.35);
  const glass: GlassId = ruby ? 'ruby' : R.pick<GlassId>(['cobalt', 'cobalt', 'clear', 'hard']);
  const program: Program = [
    puff(R, [3, 4], [0.6, 0.8]),
    { do: 'fire', t: q(R.range(1.6, 2.6)) },
    puff(R, [3, 4], [0.7, 0.9]),
  ];
  if (R.chance(0.6)) {
    program.push({ do: 'fire', t: q(R.range(1.2, 2.2)) });
    program.push(puff(R, [2, 3], [0.7, 0.9]));
  }
  const title = festive
    ? 'Big bauble'
    : glass === 'ruby'
      ? 'Ruby lantern'
      : glass === 'cobalt'
        ? 'Cobalt lantern'
        : 'Wide lantern';
  return {
    shape: festive ? 'ornament' : 'lantern',
    title,
    glass,
    stripes: ruby ? null : stripesFor(R, glass, festive, 0.3),
    casing: null,
    program,
    whims: ruby ? ['strike', 'reheats'] : ['reheats'],
    needs: ['fire'],
  };
}

function jacksDraft(R: Rand, festive: boolean, alt: boolean): Draft {
  const glass = R.pick<GlassId>(['clear', 'clear', 'hard', 'opal']);
  // in ornament week the two Wednesdays get different pieces
  const gourd = festive ? !alt : R.chance(0.45);
  let program: Program;
  if (gourd) {
    const at = q(R.range(2.6, 3.6));
    program = [
      puff(R, [3, 4], [0.6, 0.8]),
      { do: 'jacks', from: at, to: at, t: q(R.range(1.4, 2.2)) },
      { do: 'fire', t: q(R.range(1.2, 2)) },
      puff(R, [2, 3], [0.7, 0.9]),
    ];
  } else {
    const from = q(R.range(0.6, 1.2));
    program = [
      puff(R, [3, 5], [0.55, 0.75]),
      { do: 'jacks', from, to: q(from + R.range(1.6, 2.8)), t: q(R.range(1.2, 1.8)) },
      { do: 'fire', t: q(R.range(1.2, 1.8)) },
      puff(R, [1, 3], [0.6, 0.8]),
    ];
  }
  return {
    shape: gourd ? 'gourd' : 'flask',
    title: gourd ? (festive ? 'Double bauble' : 'Double gourd') : festive ? 'Capped bauble' : 'Flask',
    glass,
    stripes: stripesFor(R, glass, festive, 0.35),
    casing: null,
    program,
    whims: R.chance(0.35) ? ['reheats'] : [],
    needs: ['jacks'],
  };
}

function gravityDraft(R: Rand, festive: boolean): Draft {
  const glass = R.pick<GlassId>(['clear', 'clear', 'hard', 'cobalt']);
  const neck = !festive && R.chance(0.5);
  let program: Program;
  if (neck) {
    program = [
      puff(R, [3, 4], [0.8, 1.0]),
      { do: 'jacks', from: 0.7, to: q(R.range(3.5, 5)), t: q(R.range(1.5, 2)) },
      { do: 'fire', t: q(R.range(1.6, 2.2)) },
      { do: 'tilt', v: 100, t: q(R.range(4, 8)) },
      puff(R, [1, 3], [0.8, 1.0]),
    ];
  } else {
    // teardrop / icicle: the tip hangs down from the hot gather
    program = [
      puff(R, [2, 3], [0.6, 0.9]),
      { do: 'fire', t: q(R.range(1.6, 2.4)) },
      { do: 'tilt', v: 100, t: q(R.range(3, 6)) },
      puff(R, [1, 2], [0.5, 0.8]),
    ];
  }
  return {
    shape: neck ? 'longneck' : festive ? 'icicle' : 'teardrop',
    title: neck ? 'Long-neck flask' : festive ? 'Icicle' : 'Teardrop',
    glass,
    stripes: stripesFor(R, glass, festive, 0.35),
    casing: null,
    program,
    whims: R.chance(0.3) ? ['time'] : [],
    needs: ['tilt'],
  };
}

function spinDraft(R: Rand, festive: boolean): Draft {
  const twist = festive || R.chance(0.5);
  const glass = R.pick<GlassId>(['clear', 'clear', 'opal', 'hard']);
  if (twist) {
    return {
      shape: 'bell',
      title: festive ? 'Candy-stripe bell' : 'Twisted-cane bell',
      glass: glass === 'opal' ? 'clear' : glass,
      stripes: { count: R.int(3, 6), color: R.pick(festive ? FESTIVE_COLORS : STRIPE_COLORS) },
      casing: null,
      program: [
        puff(R, [2, 3], [0.6, 0.9]),
        { do: 'fire', t: q(R.range(1.6, 2.4)) },
        { do: 'tilt', v: 100, t: q(R.range(2.5, 4.5)), keep: q(R.range(11, 14)) },
        puff(R, [1, 2], [0.6, 0.8]),
      ],
      whims: ['twist'],
      needs: ['spin'],
    };
  }
  return {
    shape: 'plate',
    title: 'Spun saucer',
    glass,
    stripes: stripesFor(R, glass, festive, 0.35),
    casing: null,
    program: [
      puff(R, [3, 5], [0.6, 0.8]),
      { do: 'fire', t: q(R.range(1.4, 2)) },
      { do: 'spin', t: q(R.range(2, 3.5)), keep: q(R.range(12, 15)) },
    ],
    whims: R.chance(0.3) ? ['wall'] : [],
    needs: ['spin'],
  };
}

function masterDraft(R: Rand, festive: boolean): Draft {
  const glass: GlassId = 'hard';
  const kind = R.int(0, 2);
  if (kind === 0) {
    // long neck drawn with the jacks and gravity
    return {
      shape: 'longneck',
      title: festive ? 'Tree-top finial' : 'Long-neck carafe',
      glass,
      stripes: stripesFor(R, glass, festive, 0.35),
      casing: null,
      program: [
        puff(R, [3, 4], [0.8, 1.0]),
        { do: 'jacks', from: 0.7, to: q(R.range(3.5, 5)), t: q(R.range(1.5, 2)) },
        { do: 'fire', t: q(R.range(1.8, 2.4)) },
        { do: 'tilt', v: 100, t: q(R.range(5, 8)) },
        puff(R, [2, 3], [0.8, 1.0]),
      ],
      whims: ['reheats'],
      needs: ['jacks', 'tilt'],
    };
  }
  if (kind === 1) {
    // gourd with a fired second gather
    const at = q(R.range(2.6, 3.4));
    return {
      shape: 'gourd',
      title: festive ? 'Twin bauble' : 'Hard-glass gourd',
      glass,
      stripes: stripesFor(R, glass, festive, 0.4),
      casing: null,
      program: [
        puff(R, [3, 4], [0.6, 0.8]),
        { do: 'jacks', from: at, to: at, t: q(R.range(1.4, 2)) },
        { do: 'fire', t: q(R.range(1.6, 2.2)) },
        puff(R, [3, 4], [0.8, 1.0]),
      ],
      whims: ['reheats'],
      needs: ['jacks', 'fire'],
    };
  }
  // twisted neck: jacks then a fast spin while the neck is drawn
  return {
    shape: 'longneck',
    title: festive ? 'Candy-cane finial' : 'Twisted-neck flask',
    glass,
    stripes: { count: R.int(3, 5), color: R.pick(festive ? FESTIVE_COLORS : STRIPE_COLORS) },
    casing: null,
    program: [
      puff(R, [3, 4], [0.8, 1.0]),
      { do: 'jacks', from: 0.7, to: q(R.range(3, 4.5)), t: q(R.range(1.5, 2)) },
      { do: 'fire', t: q(R.range(1.8, 2.4)) },
      { do: 'tilt', v: 100, t: q(R.range(3, 5)), keep: q(R.range(11, 14)) },
      puff(R, [1, 2], [0.8, 1.0]),
    ],
    whims: ['twist'],
    needs: ['jacks', 'spin'],
  };
}

/**
 * The Sunday house order of ornament week: a ruby bauble with gold bands. Ruby comes out of the
 * furnace pale and strikes red in Sal's fire, so the piece turns into a tree ornament as it is made.
 */
function houseBaubleDraft(R: Rand): Draft {
  return {
    shape: 'ornament',
    title: 'Ruby bauble',
    glass: 'ruby',
    stripes: { count: R.int(2, 4), color: 'amber' },
    casing: null,
    program: [
      puff(R, [3, 4], [0.6, 0.8]),
      { do: 'fire', t: q(R.range(1.8, 2.6)) },
      puff(R, [2, 3], [0.7, 0.9]),
      { do: 'fire', t: q(R.range(1.4, 2.2)) },
      puff(R, [1, 2], [0.7, 0.9]),
    ],
    whims: ['strike'],
    needs: [],
  };
}

function draftFor(theme: Theme, R: Rand, festive: boolean, alt: boolean): Draft {
  switch (theme) {
    case 'breath':
      return breathDraft(R, festive);
    case 'fire':
      return fireDraft(R, festive);
    case 'jacks':
      return jacksDraft(R, festive, alt);
    case 'gravity':
      return gravityDraft(R, festive);
    case 'spin':
      return spinDraft(R, festive);
    case 'master':
      return masterDraft(R, festive);
    default: {
      // Sunday without a community commission: the house order, no proof needed. In ornament week
      // it is the shop's own red bauble, a piece no other day of that week has.
      if (festive) return houseBaubleDraft(R);
      const d = draftFor(R.pick<Theme>(['breath', 'fire', 'jacks', 'gravity', 'spin']), R, festive, alt);
      return { ...d, needs: [] };
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Turning a master run into an order
// ---------------------------------------------------------------------------------------------

function conditionFor(whim: Whim, s: SimState): Condition | null {
  switch (whim) {
    case 'reheats':
      return { kind: 'maxReheats', n: s.reheats };
    case 'time':
      return { kind: 'maxTime', ticks: Math.ceil((s.tick * 1.5) / (5 * TICK_HZ)) * 5 * TICK_HZ };
    case 'wall': {
      const mm10 = Math.ceil((meanWall(s) * 100 * 1.15) / 5) * 5;
      return mm10 <= 60 ? { kind: 'maxWall', mm10 } : null;
    }
    case 'twist': {
      // the customer asks for most of the master's twist, not all of it
      const turns = Math.floor(twistTurns(s) * 0.7);
      return turns >= 1 ? { kind: 'minTwist', turns } : null;
    }
    case 'breaths':
      return { kind: 'maxBreaths', n: s.breaths };
    case 'strike': {
      const pm = Math.floor((strikePm(s) * 0.85) / 50) * 50;
      return pm >= 200 ? { kind: 'minStrike', pm } : null;
    }
  }
}

/** Full marks: intact, close match and every whim met. */
export function passes(r: ReplayResult): boolean {
  return r.outcome === 'intact' && r.matchPm >= 850 && r.conditions.every(Boolean);
}

/** Clearly short of the order: broken, far from the shape (under 800) or a whim missed. */
export function fallsShort(r: ReplayResult): boolean {
  return r.outcome !== 'intact' || r.matchPm < 800 || !r.conditions.every(Boolean);
}

function emptyProfile(): QuantProfile {
  return { len: 0, r: new Array<number>(PROFILE_SAMPLES).fill(0), h: new Array<number>(PROFILE_SAMPLES).fill(0) };
}

function shell(
  day: DayKey,
  seed: number,
  theme: Theme,
  d: Pick<Draft, 'shape' | 'title' | 'glass' | 'stripes' | 'casing'>
): Order {
  return {
    v: SIM_VERSION,
    kind: 'daily',
    day,
    dayNumber: dayNumber(day),
    seed,
    theme,
    shape: d.shape,
    glass: d.glass,
    stripes: d.stripes,
    casing: d.casing,
    forgiving: false,
    difficulty: DIFFICULTY[theme],
    title: d.title,
    festive: isFestive(day),
    techniques: [],
    target: emptyProfile(),
    conditions: [],
    par: { score: 0, timeTicks: 0, reheats: 0, matchPm: 0 },
    master: { v: SIM_VERSION, day, ev: [], endTick: 0 },
    author: null,
  };
}

/** A sane piece for an order: survived, has a body, fits the profile range. */
function usable(s: SimState): boolean {
  if (s.outcome !== 'intact') return false;
  let maxR = 0;
  for (let i = 0; i < s.r.length; i++) if (s.r[i]! > maxR) maxR = s.r[i]!;
  const len = pieceLength(s);
  return maxR > 2.2 && maxR < 11 && len > 4 && len < 40;
}

/** Plays the draft and, if it holds, returns the finished order and the runs that prove it. */
function realize(base: Order, d: Draft): { order: Order; ablated: ReplayResult[] } | null {
  const run = playProgram(base, d.program);
  const s = run.state;
  if (!usable(s)) return null;
  const conditions: Condition[] = [];
  for (const w of d.whims) {
    const c = conditionFor(w, s);
    if (!c) return null;
    conditions.push(c);
  }
  const order: Order = { ...base, techniques: techniquesOf(d.program), conditions, master: run.log() };
  order.target = evaluate({ target: emptyProfile(), conditions: [] }, s).profile;
  const res = evaluate(order, s);
  if (!passes(res)) return null;
  order.par = { score: res.score, timeTicks: res.timeTicks, reheats: res.reheats, matchPm: res.matchPm };
  const ablated: ReplayResult[] = [];
  for (const tech of d.needs) {
    const r = playProgram(order, withoutTechnique(d.program, tech)).result();
    if (!fallsShort(r)) return null;
    ablated.push(r);
  }
  return { order, ablated };
}

const FALLBACK: Program = [{ do: 'puff', n: 4, on: 0.7, off: 0.8 }];

/** The order of the day with the runs that prove its technique is needed (for tests and tools). */
export function generateOrderWithProof(day: DayKey): { order: Order; ablated: ReplayResult[]; candidate: number } {
  const seed = hashString(`${SALT}:${day}`);
  const theme = WEEK[weekday(day)] ?? 'breath';
  const festive = isFestive(day);
  for (let c = 0; c < MAX_CANDIDATES; c++) {
    const cs = (seed + c * 7919) >>> 0;
    const d = draftFor(theme, rand(cs), festive, weekOf(day) % 2 === 1);
    const made = realize(shell(day, cs, theme, d), d);
    if (made) return { ...made, candidate: c };
  }
  // The always-solvable fallback (a plain bubble), so no day is ever empty.
  const d: Draft = {
    shape: festive ? 'ornament' : 'sphere',
    title: festive ? 'Glass bauble' : 'Round bubble',
    glass: 'clear',
    stripes: null,
    casing: null,
    program: FALLBACK,
    whims: [],
    needs: [],
  };
  const made = realize(shell(day, seed, theme, d), d);
  if (!made) throw new Error(`No solvable order for ${day}`);
  return { ...made, candidate: MAX_CANDIDATES };
}

/** The order of the day: deterministic, the same on every client and the server. */
export function generateOrder(day: DayKey): Order {
  return generateOrderWithProof(day).order;
}

/**
 * The first piece of a new player: a forgiving bubble with two coloured stripes so the turning
 * is visible. About 30 s from the first touch to a whole piece.
 */
export function apprenticeOrder(day: DayKey): Order {
  const seed = hashString(`${SALT}:apprentice:${day}`);
  const R = rand(seed);
  const festive = isFestive(day);
  const d: Draft = {
    shape: festive ? 'ornament' : 'sphere',
    title: festive ? 'Your first bauble' : 'Your first bubble',
    glass: 'clear',
    stripes: { count: 2, color: R.pick(festive ? FESTIVE_COLORS : (['cobalt', 'amber', 'sea'] as const)) },
    casing: null,
    program: [
      { do: 'rest', t: 0.5 },
      { do: 'puff', n: 4, on: 0.7, off: 0.9 },
    ],
    whims: [],
    needs: [],
  };
  const base: Order = { ...shell(day, seed, 'apprentice', d), kind: 'apprentice', forgiving: true };
  const made = realize(base, d);
  if (!made) throw new Error(`Apprentice order failed for ${day}`);
  return made.order;
}

/** Free blow: no target, no whims; any piece can be commissioned afterwards. */
export function freeBlowOrder(day: DayKey): Order {
  const seed = hashString(`${SALT}:free:${day}`);
  const R = rand(seed);
  const festive = isFestive(day);
  return {
    ...shell(day, seed, 'free', {
      shape: 'free',
      title: 'Free blow',
      glass: 'clear',
      stripes: stripesFor(R, 'clear', festive, 0.7),
      casing: null,
    }),
    kind: 'free',
    techniques: ['breath', 'spin', 'fire', 'jacks', 'tilt', 'marver'],
  };
}

/** Which techniques a log uses (signs for a commission ticket). */
function techniquesOfLog(ev: number[]): Technique[] {
  const map: (Technique | null)[] = ['breath', 'tilt', 'spin', 'jacks', 'marver', 'fire', null, 'spin'];
  const used = new Set<Technique>();
  for (let i = 0; i < ev.length; i += 3) {
    const t = map[ev[i + 1]!];
    const v = ev[i + 2]!;
    if (t && v !== 0 && !(t === 'jacks' && v < 0)) used.add(t);
  }
  const all: Technique[] = ['breath', 'spin', 'fire', 'jacks', 'tilt', 'marver'];
  return all.filter((t) => used.has(t));
}

/**
 * A player's piece as an order for everybody ("Commission it"). The piece's own gesture log is the
 * proof that it can be made: it is replayed on the source order's physics and must come out whole.
 * The new order keeps the physics (seed, glass, colours) so the author's log replays exactly, and is
 * dated `day`. Throws GestureLogError if the log is not a whole piece of that source order.
 */
export function commissionOrder(source: Order, log: GestureLog, day: DayKey, author: string): Order {
  if (log.v !== SIM_VERSION) throw new GestureLogError('stale sim version');
  if (log.day !== source.day) throw new GestureLogError('log is for another order');
  const { state, result } = runLog({ ...source, target: emptyProfile(), conditions: [] }, log);
  if (!usable(state)) throw new GestureLogError('the piece did not come out whole');
  const order: Order = {
    ...source,
    kind: 'commission',
    theme: 'commission',
    day,
    dayNumber: dayNumber(day),
    difficulty: DIFFICULTY.commission,
    title: source.kind === 'free' ? 'Free-blown piece' : source.title,
    festive: isFestive(day),
    techniques: techniquesOfLog(log.ev),
    target: result.profile,
    conditions: [],
    master: { ...log, day, ev: log.ev.slice() },
    author,
  };
  const par = evaluate(order, state);
  order.par = { score: par.score, timeTicks: par.timeTicks, reheats: par.reheats, matchPm: par.matchPm };
  return order;
}

/** Monday-based week number (for grouping orders and commissions by week). */
export function weekOf(day: DayKey): number {
  return Math.floor((dayIndex(day) + 3) / 7);
}
