// The one place that knows how the simulation hands out its state (SimView, shared/sim/types.ts).
// Everything else in the renderer reads a GlassFrame: centimetres, degrees Celsius, radians,
// in float32 arrays it owns (the view's arrays are reused by the simulation every tick).

import { decodeTarget, type ColorKey, type Order, type Outcome, type SimView } from '../../../shared/sim';

export const MAX_RINGS = 96;

export type GlassFrame = {
  /** Number of rings in use. Ring 0 sits at the pipe, the last ring is the closed far end. */
  n: number;
  z: Float32Array;
  r: Float32Array;
  h: Float32Array;
  T: Float32Array;
  sx: Float32Array;
  sy: Float32Array;
  twist: Float32Array;
  dose: Float32Array;
  angle: number;
  spin: number;
  tilt: number;
  pressure: number;
  jacksOn: boolean;
  jacksZ: number;
  jacksR: number;
  marver: boolean;
  fire: number;
  contact: number;
  outcome: Outcome | null;
  failAt: number;
  tick: number;
  /** Volume-weighted mean temperature, °C. */
  meanT: number;
  maxT: number;
  maxR: number;
  length: number;
  sag: number;
  thin: number;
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
    jacksR: 0,
    marver: false,
    fire: 0,
    contact: 0,
    outcome: null,
    failAt: -1,
    tick: 0,
    meanT: 25,
    maxT: 25,
    maxR: 0,
    length: 0,
    sag: 0,
    thin: 0,
  };
}

/** Copies the simulation's view into the frame. */
export function readSim(v: SimView, f: GlassFrame): GlassFrame {
  const n = Math.min(MAX_RINGS, v.r.length);
  f.n = n;
  let tSum = 0;
  let wSum = 0;
  for (let i = 0; i < n; i++) {
    f.z[i] = v.z[i]!;
    f.r[i] = v.r[i]!;
    f.h[i] = v.h[i]!;
    f.T[i] = v.T[i]!;
    f.sx[i] = v.sagX[i]!;
    f.sy[i] = v.sagY[i]!;
    f.twist[i] = v.twist[i]!;
    f.dose[i] = v.strike[i]!;
    if (i > 0) {
      const w = (v.r[i]! + v.r[i - 1]!) * (v.h[i]! + 1e-3) * Math.max(0.05, v.z[i]! - v.z[i - 1]!);
      tSum += v.T[i]! * w;
      wSum += w;
    }
  }
  f.meanT = wSum > 0 ? tSum / wSum : n > 0 ? v.T[0]! : 25;
  f.maxT = v.maxT;
  f.maxR = v.maxR;
  f.length = v.length;
  f.angle = v.angle;
  f.spin = v.omega;
  f.tilt = v.tilt;
  f.pressure = v.pressure;
  f.jacksOn = v.jacks.on;
  f.jacksZ = v.jacks.z;
  f.jacksR = v.jacks.r;
  f.marver = v.marver.on;
  f.fire = v.fire;
  f.contact = v.contact;
  f.outcome = v.outcome;
  f.failAt = v.failAt;
  f.tick = v.tick;
  f.sag = v.sag;
  f.thin = v.thin;
  return f;
}

export type Target = { z: Float32Array; r: Float32Array; n: number; length: number; maxR: number };

/** The order's silhouette in scene units. */
export function readTarget(order: Order): Target {
  const t = decodeTarget(order.target);
  const n = Math.min(MAX_RINGS, t.r.length);
  const z = new Float32Array(n);
  const r = new Float32Array(n);
  let maxR = 0;
  for (let i = 0; i < n; i++) {
    z[i] = t.z[i]!;
    r[i] = t.r[i]!;
    if (r[i]! > maxR) maxR = r[i]!;
  }
  return { z, r, n, length: t.length, maxR };
}

/** Glass colours (kit GLASS, sRGB). Opal is not in the kit yet: a milky near-white. */
export const GLASS_COLOR: Record<ColorKey, string> = {
  clear: '#cdeee2',
  sea: '#7fd8b8',
  cobalt: '#6f93ff',
  amber: '#f2a646',
  ruby: '#ff5d78',
  smoke: '#aeb4bf',
  opal: '#e8ece6',
};
