// PLACEHOLDER PHYSICS. The real glass model comes from the prototype (probe/gaffer,
// research/probe-gaffer.md) and replaces this file behind the same exports. What this stub
// already fixes and the real model must keep: fixed 60 Hz ticks, quantized integer controls
// applied before the tick they carry, only detmath functions, state in Float64Arrays, a cost per
// tick close to the real one (64 rings, two substeps) so the replay budget test means something.

import { clamp, cos, exp, hashFloats, sin, wrapAngle } from './detmath';
import { quantize } from './codec';
import {
  FIELD_INDEX,
  MAX_TICKS,
  PROFILE_MAX_RADIUS,
  PROFILE_MAX_WALL,
  RING_COUNT,
  SIM_VERSION,
  TICK_HZ,
  type GestureLog,
  type GlassId,
  type Order,
  type Outcome,
  type QuantProfile,
  type ReplayResult,
} from './types';

const SUBSTEPS = 2;
const DT = 1 / TICK_HZ / SUBSTEPS;
const T_AMBIENT = 300;
const T_FURNACE = 1350;
const T_FROZEN = 820;
const VFT_T0 = 500;
const VFT_B = 2000;
const VFT_REF = VFT_B / (1200 - VFT_T0);
const JACKS_SPAN_MM = 600;

type GlassParams = { cool: number; viscosity: number };

const GLASS: Record<GlassId, GlassParams> = {
  soft: { cool: 0.035, viscosity: 0.8 },
  hard: { cool: 0.06, viscosity: 1.15 },
};

/** Held controls, exactly the integers of the log. */
export type Controls = {
  blow: number;
  tilt: number;
  roll: number;
  jacks: number;
  marver: number;
  furnace: number;
  done: number;
};

export type SimState = {
  tick: number;
  angle: number;
  omega: number;
  pressure: number;
  reheats: number;
  c: Controls;
  outcome: Outcome | null;
  /** Outer radius per ring, metres. */
  r: Float64Array;
  /** Wall thickness per ring, metres. */
  h: Float64Array;
  /** Temperature per ring, kelvin. */
  T: Float64Array;
  /** Sag offset per ring in the glass frame, metres. */
  sx: Float64Array;
  sy: Float64Array;
  /** Glass volume per ring (r * h is kept constant). */
  vol: Float64Array;
};

export function initialState(): SimState {
  const r = new Float64Array(RING_COUNT);
  const h = new Float64Array(RING_COUNT);
  const T = new Float64Array(RING_COUNT);
  const vol = new Float64Array(RING_COUNT);
  for (let i = 0; i < RING_COUNT; i++) {
    const u = i / (RING_COUNT - 1);
    const bulb = sin(0.15 + u * 2.8);
    r[i] = 0.012 + 0.022 * (bulb > 0 ? bulb : 0);
    h[i] = 0.009;
    T[i] = 1250;
    vol[i] = r[i]! * h[i]!;
  }
  return {
    tick: 0,
    angle: 0,
    omega: 0,
    pressure: 0,
    reheats: 0,
    c: { blow: 0, tilt: 0, roll: 0, jacks: -1, marver: 0, furnace: 0, done: 0 },
    outcome: null,
    r,
    h,
    T,
    sx: new Float64Array(RING_COUNT),
    sy: new Float64Array(RING_COUNT),
    vol,
  };
}

/** Applies one logged change (field index, quantized value). */
export function applyChange(s: SimState, field: number, value: number): void {
  switch (field) {
    case FIELD_INDEX.blow:
      s.c.blow = value;
      break;
    case FIELD_INDEX.tilt:
      s.c.tilt = value;
      break;
    case FIELD_INDEX.roll:
      s.c.roll = value;
      break;
    case FIELD_INDEX.jacks:
      s.c.jacks = value;
      break;
    case FIELD_INDEX.marver:
      s.c.marver = value;
      break;
    case FIELD_INDEX.furnace:
      if (value === 1 && s.c.furnace === 0) s.reheats++;
      s.c.furnace = value;
      break;
    case FIELD_INDEX.done:
      s.c.done = value;
      break;
    case FIELD_INDEX.flick:
      s.omega = clamp(s.omega + (value / 255) * 8, 0, 40);
      break;
  }
}

/** Advances one tick. Sets s.outcome when the attempt ends. */
export function stepTick(s: SimState, glass: GlassId): void {
  if (s.outcome) return;
  const g = GLASS[glass];
  const c = s.c;
  const blowTarget = c.blow / 255;
  const tilt = c.tilt / 100;
  const pinchU = c.jacks < 0 ? 0 : c.jacks / JACKS_SPAN_MM;
  const pinchD = c.jacks < 0 ? 0 : 0.6;
  for (let sub = 0; sub < SUBSTEPS; sub++) {
    if (c.roll === 1) s.omega = s.omega + (6 - s.omega) * 0.02;
    s.omega *= 0.997;
    s.angle = wrapAngle(s.angle + s.omega * DT);
    const gx = -sin(s.angle);
    const gy = -cos(s.angle);
    s.pressure = s.pressure + (blowTarget - s.pressure) * 0.02;
    let rMean = 0;
    for (let i = 0; i < RING_COUNT; i++) rMean += s.r[i]!;
    rMean /= RING_COUNT;
    let frozenAll = true;
    for (let i = 0; i < RING_COUNT; i++) {
      const u = i / (RING_COUNT - 1);
      let T = s.T[i]!;
      if (c.furnace === 1) T += (T_FURNACE - T) * 0.6 * DT;
      else T -= (T - T_AMBIENT) * g.cool * DT;
      let pinch = 0;
      if (pinchD > 0) {
        const d = u - pinchU;
        pinch = exp(-(d * d) / 0.004) * pinchD;
        T -= pinch * 40 * DT;
      }
      s.T[i] = T;
      if (T < T_FROZEN) continue;
      frozenAll = false;
      const mobility = 1 / (g.viscosity * exp(VFT_B / (T - VFT_T0) - VFT_REF));
      const r = s.r[i]!;
      const h = s.h[i]!;
      const anchor = u < 0.08 ? u / 0.08 : 1;
      let dr = s.pressure * 0.0016 * (r / h) * mobility * anchor;
      dr -= pinch * 0.06 * mobility;
      if (c.marver === 1) dr += (rMean - r) * 0.8 * mobility;
      dr += tilt * 0.01 * (u - 0.5) * mobility;
      const rNew = clamp(r + dr * DT, 0.002, PROFILE_MAX_RADIUS);
      s.r[i] = rNew;
      s.h[i] = s.vol[i]! / rNew;
      const lever = 0.2 + u;
      s.sx[i] = s.sx[i]! + gx * lever * mobility * 0.01 * DT;
      s.sy[i] = s.sy[i]! + gy * lever * mobility * 0.01 * DT;
      if (s.h[i]! < 0.0004) {
        s.outcome = 'burst';
        return;
      }
      const sag = s.sx[i]! * s.sx[i]! + s.sy[i]! * s.sy[i]!;
      if (sag > 0.0009) {
        s.outcome = 'dropped';
        return;
      }
    }
    if (c.done === 1 || (frozenAll && s.tick > 0)) {
      s.outcome = anneal(s);
      return;
    }
  }
  s.tick++;
  if (s.tick >= MAX_TICKS) s.outcome = 'unfinished';
}

function anneal(s: SimState): Outcome {
  let mean = 0;
  for (let i = 0; i < RING_COUNT; i++) mean += s.h[i]!;
  mean /= RING_COUNT;
  let stress = 0;
  for (let i = 1; i < RING_COUNT; i++) stress += Math.abs(s.h[i]! - s.h[i - 1]!);
  stress /= mean;
  if (stress > 6) return 'shattered';
  if (stress > 3) return 'cracked';
  return 'intact';
}

export function profileOf(s: SimState): QuantProfile {
  const r: number[] = [];
  const h: number[] = [];
  for (let i = 0; i < RING_COUNT; i++) {
    r.push(quantize(s.r[i]!, PROFILE_MAX_RADIUS));
    h.push(quantize(s.h[i]!, PROFILE_MAX_WALL));
  }
  return { r, h };
}

export function evaluate(order: Pick<Order, 'target' | 'conditions'>, s: SimState): ReplayResult {
  const outcome: Outcome = s.outcome ?? 'unfinished';
  const profile = profileOf(s);
  let diff = 0;
  let total = 0;
  for (let i = 0; i < RING_COUNT; i++) {
    diff += Math.abs((profile.r[i] ?? 0) - (order.target.r[i] ?? 0));
    total += order.target.r[i] ?? 0;
  }
  const matchPm = total > 0 ? clamp(1000 - Math.round((1000 * diff) / total), 0, 1000) : 0;
  let mean = 0;
  for (let i = 0; i < RING_COUNT; i++) mean += s.h[i]!;
  mean /= RING_COUNT;
  let variance = 0;
  for (let i = 0; i < RING_COUNT; i++) variance += (s.h[i]! - mean) * (s.h[i]! - mean);
  const wallPm = clamp(1000 - Math.round((1000 * Math.sqrt(variance / RING_COUNT)) / mean), 0, 1000);
  const conditions = order.conditions.map((cond) => {
    switch (cond.kind) {
      case 'maxReheats':
        return s.reheats <= cond.n;
      case 'maxTime':
        return s.tick <= cond.ticks;
      case 'maxWall':
        return wallPm >= cond.pm;
      case 'mustStand':
        return (profile.r[RING_COUNT - 1] ?? 0) >= (profile.r[RING_COUNT - 2] ?? 0);
    }
  });
  const intact = outcome === 'intact';
  const stars =
    (intact ? 1 : 0) + (intact && matchPm >= 900 ? 1 : 0) + (intact && conditions.every(Boolean) ? 1 : 0);
  const timeBonus = Math.floor(Math.max(0, 7200 - s.tick) / 10);
  const score = intact ? stars * 100_000 + matchPm * 60 + wallPm * 10 + timeBonus : matchPm * 10;
  return {
    v: SIM_VERSION,
    outcome,
    matchPm,
    wallPm,
    timeTicks: s.tick,
    reheats: s.reheats,
    conditions,
    stars,
    score,
    profile,
    hash: hashFloats([s.r, s.h, s.T, s.sx, s.sy]),
  };
}

/** Runs a recorded log from the start. Pure: same order + same log = same result, bit for bit. */
export function runLog(
  order: Pick<Order, 'glass' | 'target' | 'conditions'>,
  log: Pick<GestureLog, 'ev' | 'endTick'>
): { state: SimState; result: ReplayResult } {
  const s = initialState();
  const ev = log.ev;
  let k = 0;
  while (!s.outcome && s.tick < log.endTick) {
    while (k < ev.length && ev[k]! <= s.tick) {
      applyChange(s, ev[k + 1]!, ev[k + 2]!);
      k += 3;
    }
    stepTick(s, order.glass);
  }
  return { state: s, result: evaluate(order, s) };
}
