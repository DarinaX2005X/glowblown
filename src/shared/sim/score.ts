// Profiles, scoring and live fit. Pure and deterministic: the server's score comes from here.

import { quantize } from './codec';
import { clamp } from './detmath';
import { N, NB, pieceLength, stateHash, type SimState } from './kernel';
import {
  PROFILE_MAX_LENGTH,
  PROFILE_MAX_RADIUS,
  PROFILE_MAX_WALL,
  PROFILE_SAMPLES,
  SIM_VERSION,
  TICK_HZ,
  type Condition,
  type LiveFit,
  type Order,
  type Outcome,
  type QuantProfile,
  type ReplayResult,
} from './types';

const TWO_PI = 6.283185307179586;
/** The first half centimetre is the moil left on the pipe: not judged. */
const MOIL = 0.5;
const STEP = 0.1;

/** Widest outer radius at zq and the wall of the band that gives it (0, 0 outside the piece). */
function radiusWallAt(s: Pick<SimState, 'z' | 'r' | 'h'>, zq: number): [number, number] {
  const { z, r, h } = s;
  let best = 0;
  let wall = 0;
  for (let i = 0; i < N - 1; i++) {
    const a = z[i]!;
    const b = z[i + 1]!;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    if (zq < lo || zq > hi) continue;
    const f = hi - lo > 1e-9 ? (zq - a) / (b - a) : 0;
    const rv = r[i]! + (r[i + 1]! - r[i]!) * f;
    if (rv > best) {
      best = rv;
      wall = h[i < NB ? i : NB - 1]!;
    }
  }
  return [best, wall];
}

/** Quantized silhouette of the current piece, sampled along the axis. */
export function profileOf(s: SimState): QuantProfile {
  const len = quantize(pieceLength(s), PROFILE_MAX_LENGTH);
  const L = (len * PROFILE_MAX_LENGTH) / 255;
  const r: number[] = [];
  const h: number[] = [];
  for (let k = 0; k < PROFILE_SAMPLES; k++) {
    const [rv, hv] = radiusWallAt(s, (L * k) / (PROFILE_SAMPLES - 1));
    r.push(quantize(rv, PROFILE_MAX_RADIUS));
    h.push(quantize(hv, PROFILE_MAX_WALL));
  }
  return { len, r, h };
}

/** A profile in centimetres: z, outer radius and wall per sample. */
export function decodeTarget(p: QuantProfile): { length: number; z: number[]; r: number[]; h: number[] } {
  const length = (p.len * PROFILE_MAX_LENGTH) / 255;
  const z: number[] = [];
  const r: number[] = [];
  const h: number[] = [];
  for (let k = 0; k < PROFILE_SAMPLES; k++) {
    z.push((length * k) / (PROFILE_SAMPLES - 1));
    r.push(((p.r[k] ?? 0) * PROFILE_MAX_RADIUS) / 255);
    h.push(((p.h[k] ?? 0) * PROFILE_MAX_WALL) / 255);
  }
  return { length, z, r, h };
}

/** Outer radius of a quantized profile at zq, cm (linear between samples, 0 beyond the tip). */
export function profileRadiusAt(p: QuantProfile, zq: number): number {
  const L = (p.len * PROFILE_MAX_LENGTH) / 255;
  if (L <= 0 || zq < 0 || zq > L) return 0;
  const u = (zq / L) * (PROFILE_SAMPLES - 1);
  let k = Math.floor(u);
  if (k >= PROFILE_SAMPLES - 1) k = PROFILE_SAMPLES - 2;
  const f = u - k;
  const a = p.r[k] ?? 0;
  const b = p.r[k + 1] ?? 0;
  return ((a + (b - a) * f) * PROFILE_MAX_RADIUS) / 255;
}

/** Silhouette match of a piece with the target, permille (prototype metric, on profiles). */
export function matchProfiles(piece: QuantProfile, target: QuantProfile): number {
  const Lt = (target.len * PROFILE_MAX_LENGTH) / 255;
  if (Lt <= MOIL) return 0;
  const Lp = (piece.len * PROFILE_MAX_LENGTH) / 255;
  const L = Lp > Lt ? Lp : Lt;
  const K = Math.ceil(L / STEP);
  let acc = 0;
  let n = 0;
  for (let k = Math.round(MOIL / STEP); k <= K; k++) {
    const z = k * STEP;
    const rt = profileRadiusAt(target, z);
    const rp = profileRadiusAt(piece, z);
    const lo = rt < rp ? rt : rp;
    const hi = rt < rp ? rp : rt;
    acc += (lo + 0.35) / (hi + 0.35);
    n++;
  }
  // sharpen: 0.8 raw is a mediocre piece (0.6 after sharpening), a missing waist or neck shows
  const m = (acc / n - 0.5) / 0.5;
  return Math.round(1000 * clamp(m, 0, 1));
}

/**
 * How much of the order's solid the piece fills, minus what it spills: intersection over union
 * of the two bodies of revolution, permille. Starts around 300–500 for a fresh gather, rises as
 * the piece takes the shape, falls again when it is overblown or drawn too long.
 */
export function fillProfiles(piece: QuantProfile, target: QuantProfile): number {
  const Lt = (target.len * PROFILE_MAX_LENGTH) / 255;
  if (Lt <= MOIL) return 0;
  const Lp = (piece.len * PROFILE_MAX_LENGTH) / 255;
  const L = Lp > Lt ? Lp : Lt;
  const K = Math.ceil(L / STEP);
  let inter = 0;
  let union = 0;
  for (let k = Math.round(MOIL / STEP); k <= K; k++) {
    const z = k * STEP;
    const rt = profileRadiusAt(target, z);
    const rp = profileRadiusAt(piece, z);
    const lo = rt < rp ? rt : rp;
    const hi = rt < rp ? rp : rt;
    inter += lo * lo;
    union += hi * hi;
  }
  return union > 0 ? Math.round((1000 * inter) / union) : 0;
}

/** Glass outside the order's solid (overblown, too long), permille of the order's volume, capped at 1000. */
export function spillProfiles(piece: QuantProfile, target: QuantProfile): number {
  const Lt = (target.len * PROFILE_MAX_LENGTH) / 255;
  if (Lt <= MOIL) return 0;
  const Lp = (piece.len * PROFILE_MAX_LENGTH) / 255;
  const L = Lp > Lt ? Lp : Lt;
  const K = Math.ceil(L / STEP);
  let want = 0;
  let over = 0;
  for (let k = Math.round(MOIL / STEP); k <= K; k++) {
    const z = k * STEP;
    const rt = profileRadiusAt(target, z);
    const rp = profileRadiusAt(piece, z);
    want += rt * rt;
    if (rp > rt) over += rp * rp - rt * rt;
  }
  return want > 0 ? Math.min(1000, Math.round((1000 * over) / want)) : 0;
}

/** Share of the body's glass with a good wall (1.4–5.5 mm), permille; partial credit nearby. */
export function wallPmOf(s: SimState): number {
  const from = Math.floor(NB * 0.15);
  let good = 0;
  let tot = 0;
  for (let i = from; i < NB; i++) {
    const w = s.m[i]!;
    tot += w;
    const h = s.h[i]!;
    if (h >= 0.14 && h <= 0.55) good += w;
    else {
      const d = h < 0.14 ? 0.14 - h : h - 0.55;
      const c = 1 - d / 0.25;
      if (c > 0) good += w * c;
    }
  }
  return tot > 0 ? Math.round((1000 * good) / tot) : 0;
}

/** Mass-weighted mean wall of the body, cm. */
export function meanWall(s: SimState): number {
  const from = Math.floor(NB * 0.15);
  let a = 0;
  let w = 0;
  for (let i = from; i < NB; i++) {
    a += s.m[i]! * s.h[i]!;
    w += s.m[i]!;
  }
  return w > 0 ? a / w : 0;
}

/** Full turns of stripe twist along the piece. */
export function twistTurns(s: SimState): number {
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < N; i++) {
    const p = s.phi[i]!;
    if (p < lo) lo = p;
    if (p > hi) hi = p;
  }
  return (hi - lo) / TWO_PI;
}

/** Mass-weighted gold ruby strike of the body, permille. */
export function strikePm(s: SimState): number {
  const from = Math.floor(NB * 0.15);
  let a = 0;
  let w = 0;
  for (let i = from; i < NB; i++) {
    a += s.m[i]! * s.dose[i]!;
    w += s.m[i]!;
  }
  return w > 0 ? Math.round((1000 * a) / w) : 0;
}

export function conditionMet(cond: Condition, s: SimState): boolean {
  switch (cond.kind) {
    case 'maxReheats':
      return s.reheats <= cond.n;
    case 'maxTime':
      return s.tick <= cond.ticks;
    case 'maxWall':
      return meanWall(s) * 100 < cond.mm10;
    case 'minTwist':
      return twistTurns(s) >= cond.turns;
    case 'maxBreaths':
      return s.breaths <= cond.n;
    case 'minStrike':
      return strikePm(s) >= cond.pm;
  }
}

/** Short English text for the order ticket. */
export function conditionText(cond: Condition): string {
  switch (cond.kind) {
    case 'maxReheats':
      return cond.n === 0 ? 'No reheating' : cond.n === 1 ? 'One reheat at most' : `At most ${cond.n} reheats`;
    case 'maxTime':
      return `Under ${Math.round(cond.ticks / TICK_HZ)} s`;
    case 'maxWall':
      return `Walls under ${(cond.mm10 / 10).toFixed(1).replace(/\.0$/, '')} mm`;
    case 'minTwist':
      return cond.turns === 1 ? 'One full twist' : `${cond.turns} full twists`;
    case 'maxBreaths':
      return cond.n === 1 ? 'One breath' : `${cond.n} breaths at most`;
    case 'minStrike':
      return cond.pm >= 600 ? 'Deep ruby' : 'Ruby struck red';
  }
}

export function scoreOf(outcome: Outcome, matchPm: number, wallPm: number, stars: number, ticks: number): number {
  if (outcome !== 'intact') return matchPm * 10;
  const timeBonus = Math.floor(Math.max(0, 7200 - ticks) / 10);
  return stars * 100_000 + matchPm * 60 + wallPm * 10 + timeBonus;
}

export function evaluate(order: Pick<Order, 'target' | 'conditions'>, s: SimState): ReplayResult {
  const outcome: Outcome = s.outcome ?? 'unfinished';
  const profile = profileOf(s);
  const broken = outcome === 'burst' || outcome === 'dropped' || outcome === 'unfinished';
  const matchPm = broken ? 0 : matchProfiles(profile, order.target);
  const wallPm = broken ? 0 : wallPmOf(s);
  const conditions = order.conditions.map((c) => !broken && conditionMet(c, s));
  const intact = outcome === 'intact';
  const stars =
    (intact ? 1 : 0) + (intact && matchPm >= 900 ? 1 : 0) + (intact && conditions.every(Boolean) ? 1 : 0);
  return {
    v: SIM_VERSION,
    outcome,
    matchPm,
    wallPm,
    timeTicks: s.tick,
    reheats: s.reheats,
    conditions,
    stars,
    score: scoreOf(outcome, matchPm, wallPm, stars, s.tick),
    profile,
    hash: stateHash(s),
  };
}

/** Live comparison with the target for the HUD and the ghost. Cheap enough for every frame. */
export function liveFit(s: SimState, target: QuantProfile, out?: LiveFit): LiveFit {
  const fit: LiveFit = out ?? { fillPm: 0, overPm: 0, matchPm: 0, reached: new Uint8Array(PROFILE_SAMPLES) };
  const t = decodeTarget(target);
  for (let k = 0; k < PROFILE_SAMPLES; k++) {
    const rt = t.r[k]!;
    const [rp] = radiusWallAt(s, t.z[k]!);
    const q = rt > 0 ? (rp / rt - 0.8) / 0.16 : 0;
    fit.reached[k] = Math.round(255 * clamp(q, 0, 1));
  }
  const piece = profileOf(s);
  fit.fillPm = fillProfiles(piece, target);
  fit.overPm = spillProfiles(piece, target);
  fit.matchPm = matchProfiles(piece, target);
  return fit;
}
