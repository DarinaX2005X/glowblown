// The one place that knows how the simulation stores its state. Everything else in the renderer
// reads a GlassFrame in scene units: centimetres along and across the pipe, degrees Celsius.
// When the simulation's contract changes, only this file follows it.

import {
  PROFILE_MAX_RADIUS,
  RING_COUNT,
  type Order,
  type Outcome,
  type SimState,
} from '../../../shared/sim';

export const MAX_RINGS = 96;

export type GlassFrame = {
  /** Number of rings in use. Ring 0 sits at the pipe, the last ring is the closed far end. */
  n: number;
  /** Axial position of each ring, cm from the pipe tip. */
  z: Float32Array;
  /** Outer radius, cm. */
  r: Float32Array;
  /** Wall thickness, cm. */
  h: Float32Array;
  /** Temperature, °C. */
  T: Float32Array;
  /** Sag offset in the turning glass frame, cm. */
  sx: Float32Array;
  sy: Float32Array;
  /** Twist of the colour canes on each ring, radians (0 when the glass has no canes). */
  twist: Float32Array;
  /** Gold ruby strike dose 0..1 per ring (0 when not ruby). */
  dose: Float32Array;
  /** Pipe turn, radians. */
  angle: number;
  /** Spin speed, rad/s. */
  spin: number;
  /** Pipe tilt, radians, + is tip down. */
  tilt: number;
  /** Breath pressure 0..1. */
  pressure: number;
  /** Jacks bite: axial position cm and whether the jaws are on the glass. */
  jacksOn: boolean;
  jacksZ: number;
  marver: boolean;
  /** Heat source on the glass (Sal's fire), 0..1. */
  fire: number;
  outcome: Outcome | null;
  /** Ring where a failure happened (burst, crack, break-off); -1 when unknown. */
  failAt: number;
  tick: number;
  /** Mass-weighted mean temperature, °C. */
  meanT: number;
  maxR: number;
  length: number;
  /** Sideways sag of the far end relative to its length, 0..1. */
  sag: number;
};

export function createFrame(): GlassFrame {
  const a = () => new Float32Array(MAX_RINGS);
  return {
    n: 0,
    z: a(),
    r: a(),
    h: a(),
    T: a(),
    sx: a(),
    sy: a(),
    twist: a(),
    dose: a(),
    angle: 0,
    spin: 0,
    tilt: 0,
    pressure: 0,
    jacksOn: false,
    jacksZ: 0,
    marver: false,
    fire: 0,
    outcome: null,
    failAt: -1,
    tick: 0,
    meanT: 25,
    maxR: 0,
    length: 0,
    sag: 0,
  };
}

// --- the scaffold's placeholder model (src/shared/sim/kernel.ts): metres, kelvin, even ring step.
const STUB_RING_STEP_CM = 0.4;
const K = 273.15;
const MAX_TILT_RAD = 0.55;

type Loose = Record<string, unknown>;

function arr(s: Loose, key: string): ArrayLike<number> | null {
  const v = s[key];
  return v && typeof v === 'object' && 'length' in (v as object) ? (v as ArrayLike<number>) : null;
}
function num(s: Loose, key: string, d = 0): number {
  const v = s[key];
  return typeof v === 'number' ? v : d;
}

/** Reads the simulation state into scene units. */
export function readSim(state: SimState, f: GlassFrame): GlassFrame {
  const s = state as unknown as Loose;
  const r = arr(s, 'r');
  const h = arr(s, 'h');
  const T = arr(s, 'T');
  const n = Math.min(MAX_RINGS, r ? r.length : 0);
  const zArr = arr(s, 'z');
  const sx = arr(s, 'sx');
  const sy = arr(s, 'sy');
  const twist = arr(s, 'twist');
  const dose = arr(s, 'dose');
  // Units: the placeholder keeps metres and kelvin. A model in cm/°C (like the prototype) has radii
  // above half a centimetre; its temperatures are already Celsius.
  let rMax = 0;
  if (r) for (let i = 0; i < n; i++) rMax = Math.max(rMax, r[i]!);
  const metres = rMax < 0.5;
  const L = metres ? 100 : 1;
  const tOff = metres ? -K : 0;
  f.n = n;
  let tSum = 0;
  let wSum = 0;
  let maxR = 0;
  for (let i = 0; i < n; i++) {
    f.z[i] = zArr ? zArr[i]! * L : i * STUB_RING_STEP_CM;
    const ri = r ? r[i]! * L : 0;
    f.r[i] = ri;
    const hi = h ? h[Math.min(i, h.length - 1)]! * L : 0.3;
    f.h[i] = hi;
    const ti = T ? T[Math.min(i, T.length - 1)]! + tOff : 25;
    f.T[i] = ti;
    f.sx[i] = sx ? sx[i]! * L : 0;
    f.sy[i] = sy ? sy[i]! * L : 0;
    f.twist[i] = twist ? twist[i]! : 0;
    f.dose[i] = dose ? dose[i]! : 0;
    const w = ri * hi + 1e-4;
    tSum += ti * w;
    wSum += w;
    if (ri > maxR) maxR = ri;
  }
  f.meanT = wSum > 0 ? tSum / wSum : 25;
  f.maxR = maxR;
  f.length = n > 0 ? f.z[n - 1]! : 0;
  const c = (s['c'] ?? {}) as Loose;
  f.angle = num(s, 'angle', num(s, 'theta'));
  f.spin = num(s, 'omega');
  const tiltRaw = num(c, 'tilt', 0);
  f.tilt = (tiltRaw / 100) * MAX_TILT_RAD;
  f.pressure = Math.max(0, Math.min(1, num(s, 'pressure', num(s, 'P'))));
  const jacks = num(c, 'jacks', -1);
  f.jacksOn = jacks >= 0;
  f.jacksZ = jacks >= 0 ? jacks / 10 : 0;
  f.marver = num(c, 'marver') === 1;
  f.fire = Math.max(num(c, 'furnace'), num(c, 'fire'));
  f.outcome = (s['outcome'] as Outcome | null | undefined) ?? null;
  f.failAt = num(s, 'failAt', -1);
  f.tick = num(s, 'tick');
  const last = n - 1;
  if (last > 0 && f.length > 0) {
    const d = Math.hypot(f.sx[last]!, f.sy[last]!);
    f.sag = Math.min(1, d / Math.max(2, f.length * 0.5));
  } else f.sag = 0;
  return f;
}

/** The order's silhouette in scene units, on the same rings as the simulation. */
export function readTarget(order: Order): { z: Float32Array; r: Float32Array; n: number; length: number; maxR: number } {
  const q = order.target.r;
  const n = Math.min(MAX_RINGS, q.length || RING_COUNT);
  const z = new Float32Array(n);
  const r = new Float32Array(n);
  const tz = (order as unknown as Loose)['targetZ'];
  const zq = Array.isArray(tz) ? (tz as number[]) : null;
  let maxR = 0;
  for (let i = 0; i < n; i++) {
    z[i] = zq ? zq[i]! : i * STUB_RING_STEP_CM;
    r[i] = ((q[i] ?? 0) / 255) * PROFILE_MAX_RADIUS * 100;
    if (r[i]! > maxR) maxR = r[i]!;
  }
  return { z, r, n, length: n > 0 ? z[n - 1]! : 0, maxR };
}
