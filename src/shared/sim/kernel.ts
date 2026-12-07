// Glass simulation: a hollow body of revolution on a blowpipe. Ported from the prototype
// (probe/gaffer/src/sim/glass.ts, research/probe-gaffer.md) and extended for the one-hand game:
// breath ramps with the hold, Sal's fire heats the drop in place, spin is signed and opens the
// piece when fast, coloured stripes twist when the glass is drawn while turning, gold ruby strikes
// in the fire. Units: cm, s, °C, cm³.
//
// Model: the meridian curve (pipe attachment -> tip on the axis) is RING_COUNT Lagrangian nodes;
// between nodes are bands, each carrying a fixed glass volume m and a temperature T. Wall
// thickness h = m / band area, so stretching thins the wall.
// - pressure moves nodes along the normal at P * Reff / (mu * h): hot thin spots go first
// - fast spin pushes the hot wall outwards (centrifugal), widest part first
// - gravity along the pipe axis stretches bands like a viscous thread (tension = weight beyond)
// - gravity across the axis bends the body (sag offsets in the rotating glass frame);
//   spinning rotates the gravity direction in that frame so sag averages out
// - jacks and marver push nodes inwards at a speed limited by viscosity and chill the glass
// - radiation cooling ~ T^4 / h, Sal's flame, conduction, pipe heat sink
//
// Determinism: only + - * / and Math.sqrt (exact everywhere) plus detmath. State in Float64Arrays.

import { clamp, cos, exp, hashFloats, sin, wrapAngle } from './detmath';
import {
  BAND_COUNT,
  FIELD_INDEX,
  HEAT,
  MAX_TICKS,
  PIPE_RADIUS,
  RING_COUNT,
  TICK_HZ,
  type GlassId,
  type Order,
  type Outcome,
  type SimEvent,
  type SimEventType,
} from './types';

export const N = RING_COUNT;
export const NB = BAND_COUNT;
const DT = 1 / TICK_HZ;
const PI = 3.141592653589793;
const TWO_PI = 6.283185307179586;
const LN10 = 2.302585092994046;

/** Model constants (prototype values unless noted). */
export const P = {
  B: 4500, // VFT B
  T_REF: 1100, // mu = 1 here
  K_P: 0.24, // pressure mobility
  Q_MAX: 90, // cm^3/s of breath at full blow
  LEVEL: 1.2, // viscous levelling of wall thickness
  V_MAX: 7, // cm/s clamp of pressure-driven wall speed
  C_G: 14, // axial (thread) stretch resistance (prototype 25: necks and icicles drew too little)
  C_S: 8, // bending resistance
  K_J: 5, // jacks push speed at mu*h = 1
  JACK_W: 0.55, // half width of jack blades along axis
  JACK_RATE: 0.55, // cm/s the blades close
  JACK_MIN: 0.26,
  MARV_RATE: 0.55,
  C_RAD: 3.2, // radiation cooling
  C_CONV: 0.004,
  C_FIRE: 28, // Sal's flame (new: heats in place, cooling goes on)
  T_FLAME: 1250,
  FIRE_UP: 0.15, // s for the flame to reach the glass
  FUEL_BURN: 0.25, // per s of fire
  FUEL_BACK: 0.07, // per s without fire
  FUEL_LIGHT: 0.15, // fuel needed to light the flame
  C_PIPE: 1.6,
  C_JACK: 70,
  C_MARV: 22,
  COND: 0.02,
  H_EFF: 0.45,
  SPIN_TAU: 6,
  SPIN_FRICTION: 0.08,
  SPIN_MAX: 16,
  FLICK_MAX: 10,
  ROLL_TARGET: 7,
  SPIN_FREE: 7.5, // rad/s: below this spin does not open the piece (new)
  K_C: 0.0006, // centrifugal mobility (new)
  V_C_MAX: 1.2, // cm/s cap of the centrifugal opening (new)
  K_TW: 0.3, // stripe twist per cm of axial draw at 6 rad/s, grows with spin squared (new)
  K_STRIKE: 0.16, // gold ruby strike per s in the flame at 1000 °C (new)
  TILT_MAX: 1.2,
  TILT_RATE: 2.6,
  P_UP: 0.14,
  P_DOWN: 0.32,
  BREATH_RAMP: 0.7, // s of holding to reach full breath (new)
  BREATH_START: 0.35, // share of the breath on the first tick of a hold (new)
  H_BURST: 0.065,
  PINCH_R: 0.3,
  R_MAX: 11.5, // cm: wider than this the piece flies apart (fits PROFILE_MAX_RADIUS)
  SING: 1.8, // wall sings below SING * H_BURST under pressure
};

/** Physics of one order: glass sort and forgiveness. */
export type Phys = {
  T0: number; // VFT T0
  cool: number; // cooling multiplier
  hBurst: number;
  crack: number;
  shatter: number;
  shock: boolean;
  strike: boolean;
  dropK: number; // sag share of the length that tears the gather off
  sagK: number; // sideways sag speed multiplier (forgiving: a newcomer has time to learn the swipe)
  startSpin: number;
  casing: number; // casing share of the wall (0 none)
};

const SORTS: Record<GlassId, { T0: number; cool: number }> = {
  clear: { T0: 250, cool: 0.85 },
  hard: { T0: 290, cool: 1.15 },
  cobalt: { T0: 255, cool: 1.3 },
  ruby: { T0: 255, cool: 0.95 },
  opal: { T0: 300, cool: 0.7 },
};

export function physicsOf(order: Pick<Order, 'glass' | 'forgiving' | 'casing'>): Phys {
  const g = SORTS[order.glass];
  const f = order.forgiving;
  return {
    T0: g.T0,
    cool: f ? g.cool * 0.8 : g.cool,
    hBurst: f ? P.H_BURST * 0.8 : P.H_BURST,
    crack: f ? 1.3 / 0.7 : 1.3,
    shatter: f ? 2.3 / 0.7 : 2.3,
    shock: !f,
    strike: order.glass === 'ruby',
    dropK: f ? 1.0 : 0.8,
    sagK: f ? 0.22 : 1,
    startSpin: f ? 0 : 2.5,
    casing: order.casing ? clamp(order.casing.frac, 0, 0.6) : 0,
  };
}

/** Held controls, exactly the integers of the log. */
export type Controls = {
  blow: number;
  tilt: number;
  roll: number;
  jacks: number;
  marver: number;
  fire: number;
  done: number;
};

export type SimState = {
  tick: number;
  phys: Phys;
  c: Controls;
  /** Node positions (z along the axis, r radius), cm. */
  z: Float64Array;
  r: Float64Array;
  /** Sag offset per node in the glass frame, cm. */
  sx: Float64Array;
  sy: Float64Array;
  /** Stripe twist phase per node, radians. */
  phi: Float64Array;
  /** Glass volume, temperature, chill marks and ruby strike per band. */
  m: Float64Array;
  T: Float64Array;
  chill: Float64Array;
  dose: Float64Array;
  /** Pressure 0..1, breath after the hold ramp, ticks the breath has been held. */
  P: number;
  breath: number;
  holdTicks: number;
  breaths: number;
  /** Spin: signed speed rad/s and angle (named angle for render). */
  omega: number;
  angle: number;
  tilt: number;
  pendingFlick: number;
  /** Sal's flame on the glass 0..1, the held control as last seen, flame lit by this press, fuel 0..1. */
  fire: number;
  fireWant: number;
  lit: boolean;
  fuel: number;
  reheats: number;
  jackOn: boolean;
  jackZ: number;
  jackR: number;
  marverOn: boolean;
  marverR: number;
  outcome: Outcome | null;
  failAt: number;
  stress: number;
  singing: boolean;
  stiff: boolean;
  // per-step outputs
  contact: number;
  growth: number;
  sagSpeed: number;
  /** Events are recorded only in live play (session); replay leaves this off. */
  record: boolean;
  events: SimEvent[];
  // scratch (derived each step)
  h: Float64Array;
  mu: Float64Array;
  nz: Float64Array;
  nr: Float64Array;
  vn: Float64Array;
  tmp: Float64Array;
  eps: Float64Array;
  dz0: Float64Array;
};

export function viscosity(T: number, T0: number): number {
  const t = T < T0 + 60 ? T0 + 60 : T;
  const lg = P.B / (t - T0) - P.B / (P.T_REF - T0);
  return exp((lg < 9 ? lg : 9) * LN10);
}

function k4(T: number): number {
  const x = (T + 273) / 1000;
  const x2 = x * x;
  return x2 * x2;
}

/** Small deterministic generator for the gather's natural unevenness (seeded by the order). */
function lcg(seed: number): () => number {
  let a = (seed ^ 0x5a17) >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

export function initialState(order: Pick<Order, 'seed' | 'glass' | 'forgiving' | 'casing'>): SimState {
  const phys = physicsOf(order);
  const rnd = lcg(order.seed);
  const range = (a: number, b: number) => a + (b - a) * rnd();
  const s: SimState = {
    tick: 0,
    phys,
    c: { blow: 0, tilt: 0, roll: 0, jacks: -1, marver: 0, fire: 0, done: 0 },
    z: new Float64Array(N),
    r: new Float64Array(N),
    sx: new Float64Array(N),
    sy: new Float64Array(N),
    phi: new Float64Array(N),
    m: new Float64Array(NB),
    T: new Float64Array(NB),
    chill: new Float64Array(NB),
    dose: new Float64Array(NB),
    P: 0,
    breath: 0,
    holdTicks: 0,
    breaths: 0,
    omega: phys.startSpin,
    angle: 0,
    tilt: 0,
    pendingFlick: 0,
    fire: 0,
    fireWant: 0,
    lit: false,
    fuel: 1,
    reheats: 0,
    jackOn: false,
    jackZ: 0,
    jackR: 9,
    marverOn: false,
    marverR: 9,
    outcome: null,
    failAt: -1,
    stress: 0,
    singing: false,
    stiff: false,
    contact: 0,
    growth: 0,
    sagSpeed: 0,
    record: false,
    events: [],
    h: new Float64Array(NB),
    mu: new Float64Array(NB),
    nz: new Float64Array(N),
    nr: new Float64Array(N),
    vn: new Float64Array(N),
    tmp: new Float64Array(N),
    eps: new Float64Array(N),
    dz0: new Float64Array(N),
  };
  // gather: half ellipse wrapped on the pipe end, dense sampling then uniform resample
  const a = 2.75 + range(-0.12, 0.12);
  const b = 2.15 + range(-0.08, 0.08);
  const p0 = PI - asinSmall(PIPE_RADIUS / b);
  const M = 400;
  const zz = new Float64Array(M + 1);
  const rr = new Float64Array(M + 1);
  for (let k = 0; k <= M; k++) {
    const ph = p0 * (1 - k / M);
    zz[k] = a * cos(ph);
    rr[k] = b * sin(ph);
  }
  const z0 = zz[0]!;
  for (let k = 0; k <= M; k++) zz[k] = zz[k]! - z0;
  rr[0] = PIPE_RADIUS;
  rr[M] = 0;
  const S = new Float64Array(M + 1);
  for (let k = 1; k <= M; k++) {
    const dz = zz[k]! - zz[k - 1]!;
    const dr = rr[k]! - rr[k - 1]!;
    S[k] = S[k - 1]! + Math.sqrt(dz * dz + dr * dr);
  }
  const tot = S[M]!;
  let j = 0;
  for (let i = 0; i < N; i++) {
    const si = (tot * i) / (N - 1);
    while (j < M - 1 && S[j + 1]! < si) j++;
    const f = (si - S[j]!) / (S[j + 1]! - S[j]! || 1);
    s.z[i] = zz[j]! + (zz[j + 1]! - zz[j]!) * f;
    s.r[i] = rr[j]! + (rr[j + 1]! - rr[j]!) * f;
  }
  s.r[0] = PIPE_RADIUS;
  s.z[0] = 0;
  s.r[N - 1] = 0;
  // wall: thick solid gather with a small first bubble
  for (let i = 0; i < NB; i++) {
    const len = segLen(s, i);
    const area = PI * (s.r[i]! + s.r[i + 1]!) * len;
    const u = i / (NB - 1);
    const h = 1.2 + 0.2 * (1 - u) + range(-0.05, 0.05);
    s.m[i] = h * area;
    s.T[i] = 1105 - 120 * (1 - u) * (1 - u) * (1 - u) + range(-10, 10);
  }
  derive(s, true);
  return s;
}

function asinSmall(x: number): number {
  let y = x;
  for (let k = 0; k < 30; k++) {
    const c = cos(y);
    y -= (sin(y) - x) / (c || 1e-9);
  }
  return y;
}

function segLen(s: SimState, i: number): number {
  const dz = s.z[i + 1]! - s.z[i]!;
  const dr = s.r[i + 1]! - s.r[i]!;
  const l = Math.sqrt(dz * dz + dr * dr);
  return l < 1e-5 ? 1e-5 : l;
}

/** Recompute h, normals and (optionally) viscosity. */
export function derive(s: SimState, withMu = false): void {
  const { z, r, m, h, mu, nz, nr, T } = s;
  const tz = s.tmp;
  const tr = s.eps;
  for (let i = 0; i < NB; i++) {
    const dz = z[i + 1]! - z[i]!;
    const dr = r[i + 1]! - r[i]!;
    let len = Math.sqrt(dz * dz + dr * dr);
    if (len < 1e-5) len = 1e-5;
    const area = PI * (r[i]! + r[i + 1]! + 0.02) * len;
    h[i] = m[i]! / area;
    if (withMu) mu[i] = viscosity(T[i]!, s.phys.T0);
    tz[i] = dz / len;
    tr[i] = dr / len;
  }
  nz[0] = 0;
  nr[0] = 1;
  for (let i = 1; i < N - 1; i++) {
    const az = -tr[i - 1]! - tr[i]!;
    const ar = tz[i - 1]! + tz[i]!;
    const l = Math.sqrt(az * az + ar * ar) || 1;
    nz[i] = az / l;
    nr[i] = ar / l;
  }
  nz[N - 1] = 1;
  nr[N - 1] = 0;
}

export function totalMass(s: SimState): number {
  let t = 0;
  for (let i = 0; i < NB; i++) t += s.m[i]!;
  return t;
}

function emit(s: SimState, type: SimEventType, ring = -1, value = 0): void {
  if (s.record) s.events.push({ type, tick: s.tick, ring, value });
}

/** Applies one logged change (field index, quantized value) before the tick is stepped. */
export function applyChange(s: SimState, field: number, value: number): void {
  const c = s.c;
  switch (field) {
    case FIELD_INDEX.blow:
      c.blow = value;
      break;
    case FIELD_INDEX.tilt:
      c.tilt = value;
      break;
    case FIELD_INDEX.roll:
      c.roll = value;
      break;
    case FIELD_INDEX.jacks:
      c.jacks = value;
      break;
    case FIELD_INDEX.marver:
      c.marver = value;
      break;
    case FIELD_INDEX.fire:
      c.fire = value;
      break;
    case FIELD_INDEX.done:
      c.done = value;
      break;
    case FIELD_INDEX.flick:
      s.pendingFlick = clamp(s.pendingFlick + value, -255, 255);
      break;
  }
}

function end(s: SimState, outcome: Outcome, at: number, type: SimEventType, value: number): void {
  s.outcome = outcome;
  s.failAt = at;
  s.P = 0;
  emit(s, type, at, value);
}

/** Advances one tick. Sets s.outcome when the attempt ends. */
export function stepTick(s: SimState): void {
  if (s.outcome) return;
  const dt = DT;
  const c = s.c;
  const ph = s.phys;
  const { z, r, m, T, h, mu, nz, nr, vn, sx, sy } = s;
  s.contact = 0;
  s.growth = 0;
  s.sagSpeed = 0;

  // ---------- spin ----------
  if (s.pendingFlick !== 0) {
    const d = (s.pendingFlick / 255) * P.FLICK_MAX;
    s.omega = clamp(s.omega + d, -P.SPIN_MAX, P.SPIN_MAX);
    s.pendingFlick = 0;
    emit(s, 'flick', -1, d);
  }
  const dir = s.omega < 0 ? -1 : 1;
  let spd = s.omega * dir;
  if (c.roll === 1 && spd < P.ROLL_TARGET) spd = Math.min(P.ROLL_TARGET, spd + 9 * dt);
  spd -= (spd / P.SPIN_TAU + P.SPIN_FRICTION) * dt;
  if (spd < 0) spd = 0;

  // ---------- Sal's fire ----------
  // The flame lights only on a fresh press with enough fuel; once the fuel runs out it stays out
  // until the player lets go of Sal and presses again (each lighting is one reheat).
  if (c.fire !== s.fireWant) {
    s.fireWant = c.fire;
    s.lit = false;
    if (c.fire === 1 && s.fuel >= P.FUEL_LIGHT) {
      s.lit = true;
      s.reheats++;
      let minT = 9999;
      let at = 0;
      for (let i = 2; i < NB; i++) {
        if (T[i]! < minT) {
          minT = T[i]!;
          at = i;
        }
      }
      emit(s, 'fireOn', at, minT);
      if (ph.shock && minT < HEAT.shock) {
        end(s, 'cracked', at, 'shock', minT);
        s.tick++;
        return;
      }
    } else if (c.fire === 0) emit(s, 'fireOff');
  }
  const flameWant = s.lit && c.fire === 1;
  s.fire = flameWant ? Math.min(1, s.fire + dt / P.FIRE_UP) : Math.max(0, s.fire - dt / P.FIRE_UP);
  if (s.fire > 0) {
    s.fuel -= P.FUEL_BURN * s.fire * dt;
    if (s.fuel <= 0) {
      s.fuel = 0;
      s.lit = false;
      emit(s, 'fuelOut');
    }
  } else if (s.fuel < 1) s.fuel = Math.min(1, s.fuel + P.FUEL_BACK * dt);

  // ---------- tilt ----------
  const tiltWant = (clamp(c.tilt, -100, 100) / 100) * P.TILT_MAX;
  s.tilt += clamp(tiltWant - s.tilt, -P.TILT_RATE * dt, P.TILT_RATE * dt);

  // ---------- breath and pressure ----------
  if (c.blow > 0) {
    if (s.holdTicks === 0) {
      s.breaths++;
      emit(s, 'breathOn');
    }
    s.holdTicks++;
    let u = (s.holdTicks * dt) / P.BREATH_RAMP;
    if (u > 1) u = 1;
    const ramp = P.BREATH_START + (1 - P.BREATH_START) * u * u * (3 - 2 * u);
    s.breath = (c.blow / 255) * ramp;
  } else {
    if (s.holdTicks > 0) emit(s, 'breathOff');
    s.holdTicks = 0;
    s.breath = 0;
  }
  s.P += (s.breath - s.P) * (dt / (s.breath > s.P ? P.P_UP : P.P_DOWN));

  // ---------- marver ----------
  const marv = c.marver === 1;
  if (marv && !s.marverOn) {
    let rmax = 0;
    for (let i = 0; i < N; i++) if (r[i]! > rmax) rmax = r[i]!;
    s.marverR = rmax + 0.02;
    emit(s, 'marverOn');
  } else if (!marv && s.marverOn) emit(s, 'marverOff');
  s.marverOn = marv;
  if (marv) {
    s.marverR = Math.max(1.05, s.marverR - P.MARV_RATE * dt);
    if (spd < 5) spd = Math.min(5, spd + 12 * dt); // rolling on the table turns it
  }
  s.omega = spd * dir;

  // ---------- jacks ----------
  const jacks = c.jacks >= 0;
  if (jacks) {
    const jz = c.jacks / 10;
    if (!s.jackOn) {
      s.jackR = radiusAt(s, jz) + 0.05;
      emit(s, 'jacksOn', bandAt(s, jz));
    }
    s.jackZ = jz;
    let rminZone = 99;
    for (let i = 1; i < N; i++) if (Math.abs(z[i]! - jz) < P.JACK_W && r[i]! < rminZone) rminZone = r[i]!;
    const floor = rminZone < 99 ? rminZone - 0.22 : s.jackR;
    s.jackR = Math.max(P.JACK_MIN, Math.max(floor, s.jackR - P.JACK_RATE * dt));
  } else if (s.jackOn) emit(s, 'jacksOff');
  s.jackOn = jacks;

  // ---------- pressure-driven wall motion ----------
  derive(s);
  let rmax = 0;
  for (let i = 0; i < N; i++) if (r[i]! > rmax) rmax = r[i]!;
  const rcap = 1.3 * rmax + 0.5;
  if (s.P > 0.001) {
    saveLengths(s);
    for (let i = 1; i < N; i++) {
      // wide kernel over 4 bands: thin single bands must not run away on their own
      const a = i - 2 < 0 ? 0 : i - 2;
      const b = i - 1;
      const c2 = i < NB ? i : NB - 1;
      const d = i + 1 < NB ? i + 1 : NB - 1;
      const bh = (h[a]! + 2 * h[b]! + 2 * h[c2]! + h[d]!) / 6;
      const bm = (mu[a]! + 2 * mu[b]! + 2 * mu[c2]! + mu[d]!) / 6;
      const reff = effRadius(s, i, rcap);
      let v = (P.K_P * s.P * reff) / (bm * (bh + 0.02));
      if (v > P.V_MAX) v = P.V_MAX;
      vn[i] = v;
    }
    vn[0] = 0;
    smoothVn(vn);
    // the gaffer's breath has a finite flow: big bubbles grow slower
    let dV = 0;
    for (let i = 1; i < N; i++) {
      const la = segLen(s, i - 1);
      const lb = segLen(s, i < NB ? i : NB - 1);
      dV += vn[i]! * PI * r[i]! * (la + lb);
    }
    const qMax = P.Q_MAX * s.P;
    if (dV > qMax && dV > 0) {
      const k = qMax / dV;
      for (let i = 1; i < N; i++) vn[i] = vn[i]! * k;
    }
    for (let i = 1; i < N; i++) {
      if (vn[i]! > s.growth) s.growth = vn[i]!;
      z[i] = z[i]! + vn[i]! * nz[i]! * dt;
      if (i < N - 1) r[i] = r[i]! + vn[i]! * nr[i]! * dt;
    }
    r[N - 1] = 0;
    sanitize(s);
    relaxAlong(s);
  }
  r[N - 1] = 0;
  sanitize(s);

  // ---------- fast spin opens the piece (centrifugal) ----------
  const w2 = spd * spd - P.SPIN_FREE * P.SPIN_FREE;
  if (w2 > 0) {
    derive(s);
    saveLengths(s);
    for (let i = 1; i < N - 1; i++) {
      const hb = 0.5 * (h[i - 1]! + h[i]!);
      const mb = 0.5 * (mu[i - 1]! + mu[i]!);
      let v = (P.K_C * w2 * r[i]! * nr[i]!) / (mb * (hb + 0.05));
      if (v > P.V_C_MAX) v = P.V_C_MAX;
      if (v > s.growth) s.growth = v;
      r[i] = r[i]! + v * dt;
    }
    sanitize(s);
    relaxAlong(s);
  }

  // ---------- tools ----------
  // axial extents before drawing (jacks, marver, gravity): drawing while turning twists the stripes
  const dz0 = s.dz0;
  for (let i = 0; i < NB; i++) dz0[i] = z[i + 1]! - z[i]!;
  let contact = 0;
  if (jacks) {
    derive(s);
    const area0 = s.eps;
    for (let i = 0; i < NB; i++) area0[i] = (r[i]! + r[i + 1]!) * segLen(s, i);
    // rounded jaws: the opening grows away from the blade centre
    for (let i = 1; i < N - 1; i++) {
      const d = (z[i]! - s.jackZ) / P.JACK_W;
      if (d > 2.6 || d < -2.6) continue;
      const target = s.jackR + 0.35 * d * d;
      if (r[i]! > target) {
        const w = 1 - 0.2 * d * d;
        const bh = 0.5 * (h[i - 1]! + h[i]!);
        const bm = Math.sqrt(mu[i - 1]! * mu[i]!);
        const lim = ((P.K_J * (w > 0.2 ? w : 0.2)) / (bm * (bh + 0.1))) * dt;
        const push = Math.min(r[i]! - target, lim);
        r[i] = r[i]! - push;
        contact += w > 0 ? w : 0;
        s.chill[i - 1] = s.chill[i - 1]! + 0.5 * dt;
        s.chill[i] = s.chill[i]! + 0.5 * dt;
      }
    }
    // squeezed glass is displaced along the axis: narrowed bands keep their area
    keepAreaAxially(s, area0, 1.03);
  }
  if (marv) {
    const area0 = s.tmp;
    for (let i = 0; i < NB; i++) area0[i] = (r[i]! + r[i + 1]!) * segLen(s, i);
    for (let i = 1; i < N - 1; i++) {
      if (r[i]! > s.marverR) {
        const bh = 0.5 * (h[i - 1]! + h[i]!);
        const bm = Math.sqrt(mu[i - 1]! * mu[i]!);
        const lim = (P.K_J / (bm * (bh + 0.1))) * dt;
        r[i] = r[i]! - Math.min(r[i]! - s.marverR, lim);
        contact += 0.5;
      }
    }
    keepAreaAxially(s, area0, 1.02);
    for (let i = 0; i < N; i++) {
      sx[i] = sx[i]! * (1 - 2.2 * dt);
      sy[i] = sy[i]! * (1 - 2.2 * dt);
    }
  }
  s.contact = contact;

  // ---------- gravity: axial stretch (viscous thread) ----------
  derive(s);
  const gAx = sin(s.tilt);
  if (gAx > 0.002 || gAx < -0.002) {
    const eps = s.eps;
    let beyond = 0;
    for (let i = NB - 1; i >= 0; i--) {
      beyond += m[i]!;
      const dz = z[i + 1]! - z[i]!;
      const len = segLen(s, i);
      const tz = dz / len;
      if (tz < 0.2) {
        eps[i] = 0;
        continue;
      }
      const rb = Math.max(0.2, 0.5 * (r[i]! + r[i + 1]!));
      const W = beyond - 0.5 * m[i]!;
      const e = (gAx * W * tz) / (P.C_G * mu[i]! * TWO_PI * rb * (h[i]! + 0.02));
      eps[i] = clamp(e, -0.5, 1.6);
    }
    let zc = 0;
    let prevZ = z[0]!;
    for (let i = 0; i < NB; i++) {
      const dz = z[i + 1]! - prevZ;
      prevZ = z[i + 1]!;
      zc += dz * (1 + eps[i]! * dt);
      z[i + 1] = zc;
    }
    for (let i = 1; i < N - 1; i++) {
      const e = 0.5 * (eps[i - 1]! + eps[i]!);
      r[i] = r[i]! * (1 - 0.5 * e * dt);
    }
  }

  // ---------- stripes twist where the glass was drawn while turning ----------
  if (s.omega !== 0) {
    // twist grows with the square of the spin: a fast turn twists, the usual turning barely does
    const tw = (s.omega * (s.omega < 0 ? -s.omega : s.omega)) / 6;
    let inc = 0;
    for (let i = 0; i < NB; i++) {
      const grow = z[i + 1]! - z[i]! - dz0[i]!;
      if (grow > 0) inc += P.K_TW * tw * grow;
      if (inc !== 0) s.phi[i + 1] = s.phi[i + 1]! + inc;
    }
  }

  // ---------- gravity: sideways sag (bending, rotating frame) ----------
  s.angle = wrapAngle(s.angle + s.omega * dt);
  const gPerp = cos(s.tilt);
  const gx = -sin(s.angle) * gPerp;
  const gy = -cos(s.angle) * gPerp;
  {
    const zmid = s.tmp;
    for (let i = 0; i < NB; i++) zmid[i] = 0.5 * (z[i]! + z[i + 1]!);
    // moment about each band mid from the glass beyond it, by suffix sums
    const rate = s.eps;
    let sumM = 0;
    let sumMz = 0;
    for (let j = NB - 1; j >= 0; j--) {
      const Mj = sumMz - zmid[j]! * sumM;
      sumM += m[j]!;
      sumMz += m[j]! * zmid[j]!;
      const rb = Math.max(0.3, 0.5 * (r[j]! + r[j + 1]!));
      const I = PI * rb * rb * rb * (h[j]! + 0.05);
      const len = z[j + 1]! - z[j]!;
      rate[j] = len > 0 ? ((ph.sagK * Mj) / (P.C_S * mu[j]! * I)) * len : 0;
    }
    // node offsets by prefix sums: v_i = sum_{j<i} rate_j (z_i - zmid_j)
    let maxV = 0;
    let sumR = 0;
    let sumRz = 0;
    for (let i = 1; i < N; i++) {
      sumR += rate[i - 1]!;
      sumRz += rate[i - 1]! * zmid[i - 1]!;
      let v = z[i]! * sumR - sumRz;
      if (v > 6) v = 6;
      sx[i] = sx[i]! + gx * v * dt;
      sy[i] = sy[i]! + gy * v * dt;
      if (v > maxV) maxV = v;
    }
    s.sagSpeed = maxV;
  }

  // ---------- temperature ----------
  derive(s);
  const amb = k4(25);
  const flameK = k4(P.T_FLAME);
  let rmaxT = 0;
  for (let i = 0; i < N; i++) if (r[i]! > rmaxT) rmaxT = r[i]!;
  for (let i = 0; i < NB; i++) {
    const he = h[i]! + P.H_EFF;
    const Ti = T[i]!;
    const k4T = k4(Ti);
    let d = -(ph.cool * (P.C_RAD * (k4T - amb) + P.C_CONV * (Ti - 25))) / he;
    if (s.fire > 0) {
      // the flame wraps the turning piece; the bulk that sticks out takes the most
      const w = s.fire * (0.55 + (0.45 * 0.5 * (r[i]! + r[i + 1]!)) / (rmaxT || 1));
      d += (w * P.C_FIRE * (flameK - k4T)) / he;
      if (ph.strike && Ti > 700) {
        const dd = s.dose[i]! + ((P.K_STRIKE * w * (Ti - 700)) / 300) * dt;
        s.dose[i] = dd > 1 ? 1 : dd;
      }
    }
    if (i < 3) d -= ((3 - i) / 3) * P.C_PIPE * (Ti - 380) * 0.012;
    const l = segLen(s, i);
    const tl = i > 0 ? T[i - 1]! : Ti;
    const tr = i < NB - 1 ? T[i + 1]! : Ti;
    d += (P.COND * (tl + tr - 2 * Ti)) / (l * l);
    s.eps[i] = d;
  }
  for (let i = 0; i < NB; i++) T[i] = T[i]! + s.eps[i]! * dt;
  if (jacks) {
    for (let i = 0; i < NB; i++) {
      const zm = 0.5 * (z[i]! + z[i + 1]!);
      const dd = Math.abs(zm - s.jackZ);
      const rb = 0.5 * (r[i]! + r[i + 1]!);
      if (dd < P.JACK_W && rb <= s.jackR + 0.08) {
        T[i] = T[i]! - ((P.C_JACK * (T[i]! - 200)) / 1000 / (h[i]! + P.H_EFF)) * dt;
      }
    }
  }
  if (marv) {
    for (let i = 0; i < NB; i++) {
      const rb = 0.5 * (r[i]! + r[i + 1]!);
      if (rb >= s.marverR - 0.08) T[i] = T[i]! - ((P.C_MARV * (T[i]! - 100)) / 1000 / (h[i]! + P.H_EFF)) * dt;
    }
  }

  // ---------- viscous levelling of the wall (hot glass evens out) ----------
  derive(s);
  const dose = s.dose;
  for (let i = 0; i < NB - 1; i++) {
    const dh = h[i]! - h[i + 1]!;
    const mob = 1 / (mu[i]! > mu[i + 1]! ? mu[i]! : mu[i + 1]!);
    const circ = PI * (r[i + 1]! + 0.3);
    let dm = P.LEVEL * dh * mob * circ * dt;
    const cap = 0.15 * (dm > 0 ? m[i]! : m[i + 1]!);
    if (dm > cap) dm = cap;
    if (dm < -cap) dm = -cap;
    if (dm > 0) {
      T[i + 1] = (T[i + 1]! * m[i + 1]! + T[i]! * dm) / (m[i + 1]! + dm);
      dose[i + 1] = (dose[i + 1]! * m[i + 1]! + dose[i]! * dm) / (m[i + 1]! + dm);
    } else if (dm < 0) {
      T[i] = (T[i]! * m[i]! - T[i + 1]! * dm) / (m[i]! - dm);
      dose[i] = (dose[i]! * m[i]! - dose[i + 1]! * dm) / (m[i]! - dm);
    }
    m[i] = m[i]! - dm;
    m[i + 1] = m[i + 1]! + dm;
  }

  // ---------- keep nodes evenly spread ----------
  maybeResample(s);
  derive(s, true);

  // ---------- failures ----------
  // burst: a wall too thin under pressure
  let hmin = 99;
  let hminAt = 2;
  for (let i = 2; i < NB; i++) {
    if (h[i]! < hmin) {
      hmin = h[i]!;
      hminAt = i;
    }
  }
  // under breath or a fast spin a too thin wall tears; a piece spun wider than the bench flies apart
  const loaded = s.P > 0.05 || w2 > 0;
  let rmaxNow = 0;
  let rmaxAt = 1;
  for (let i = 1; i < N - 1; i++) {
    if (r[i]! > rmaxNow) {
      rmaxNow = r[i]!;
      rmaxAt = i;
    }
  }
  if ((loaded && hmin < ph.hBurst) || rmaxNow > P.R_MAX) {
    const at = rmaxNow > P.R_MAX ? rmaxAt : hminAt;
    end(s, 'burst', at, 'burst', hmin);
    s.tick++;
    return;
  }
  const singing = loaded && hmin < ph.hBurst * P.SING;
  if (singing && !s.singing) emit(s, 'sing', hminAt, hmin);
  s.singing = singing;
  // pinch-off: a neck thinner than a thread with glass beyond it
  {
    let maxBeyond = 0;
    for (let i = N - 2; i >= 1; i--) {
      if (r[i + 1]! > maxBeyond) maxBeyond = r[i + 1]!;
      if (r[i]! < P.PINCH_R && maxBeyond > r[i]! + 0.8) {
        end(s, 'dropped', i, 'drop', r[i]!);
        s.tick++;
        return;
      }
    }
  }
  // slump: sag so strong that the gather folds off the pipe
  {
    const tip = N - 1;
    const off = Math.sqrt(sx[tip]! * sx[tip]! + sy[tip]! * sy[tip]!);
    if (off > ph.dropK * (z[tip]! + 1.5) || z[tip]! > 48) {
      end(s, 'dropped', 0, 'drop', off);
      s.tick++;
      return;
    }
  }
  // set: too cold to work any more -> finish
  let maxT = 0;
  for (let i = 2; i < NB; i++) if (T[i]! > maxT) maxT = T[i]!;
  const stiff = maxT < HEAT.stiff;
  if (stiff && !s.stiff) emit(s, 'stiff', -1, maxT);
  s.stiff = stiff;
  if (maxT < HEAT.set && s.fire === 0) {
    emit(s, 'set', -1, maxT);
    anneal(s);
    s.tick++;
    return;
  }
  if (c.done === 1) {
    anneal(s);
    s.tick++;
    return;
  }
  s.tick++;
  if (s.tick >= MAX_TICKS) end(s, 'unfinished', -1, 'set', 0);
}

function smoothVn(vn: Float64Array): void {
  // smoothing passes (membrane coupling); the tip mirrors its neighbour
  for (let pass = 0; pass < 3; pass++) {
    let prev = vn[0]!;
    for (let i = 1; i < N - 1; i++) {
      const cur = vn[i]!;
      vn[i] = 0.25 * prev + 0.5 * cur + 0.25 * vn[i + 1]!;
      prev = cur;
    }
    vn[N - 1] = 0.5 * vn[N - 1]! + 0.5 * prev;
  }
}

/** Crack the piece off the pipe and anneal: decide whether it survives. */
export function anneal(s: SimState): void {
  derive(s);
  const { h, T } = s;
  // body bands: skip the moil and the start of the neck, which are cracked off the pipe
  const from = Math.floor(NB * 0.15);
  let hmin = 99;
  let hmax = 0;
  let grad = 0;
  let tmin = 9999;
  let tmax = 0;
  let chill = 0;
  let worst = from;
  for (let i = from; i < NB - 1; i++) {
    if (h[i]! < hmin) hmin = h[i]!;
    if (h[i]! > hmax) hmax = h[i]!;
    const g = Math.abs(lnApprox(h[i]! / h[i + 1]!));
    if (g > grad) {
      grad = g;
      worst = i;
    }
    if (T[i]! < tmin) tmin = T[i]!;
    if (T[i]! > tmax) tmax = T[i]!;
    if (s.chill[i]! > chill) chill = s.chill[i]!;
  }
  const ratio = lnApprox(hmax / hmin);
  const stress =
    Math.max(0, ratio - 1.6) * 0.9 + grad * 2.2 + (tmax - tmin) / 450 + Math.max(0, chill - 1.2) * 0.25;
  s.stress = stress;
  const ph = s.phys;
  const outcome: Outcome = stress > ph.shatter ? 'shattered' : stress > ph.crack ? 'cracked' : 'intact';
  end(s, outcome, worst, 'done', stress);
}

/** Natural log by the atanh series; deterministic. */
export function lnApprox(x: number): number {
  if (x <= 0) return -50;
  let y = 0;
  let v = x;
  while (v > 2) {
    v *= 0.5;
    y += 0.6931471805599453;
  }
  while (v < 0.5) {
    v *= 2;
    y -= 0.6931471805599453;
  }
  const q = (v - 1) / (v + 1);
  const q2 = q * q;
  let t = q;
  let sum = 0;
  for (let k = 1; k < 40; k += 2) {
    sum += t / k;
    t *= q2;
  }
  return y + 2 * sum;
}

/** Effective bubble radius at node i: hoop radius on the sides, cap curvature near the tip. */
function effRadius(s: SimState, i: number, rcap: number): number {
  const { z, r, nr } = s;
  let hoop = 0;
  const n = i < N - 1 ? nr[i]! : 0;
  if (n > 0.05) hoop = r[i]! / n;
  if (n >= 0.6) return clamp(hoop, 0.35, rcap);
  const ax = z[i - 1]!;
  const ay = r[i - 1]!;
  const bx = z[i]!;
  const by = r[i]!;
  const cx = i < N - 1 ? z[i + 1]! : z[i - 1]!;
  const cy = i < N - 1 ? r[i + 1]! : -r[i - 1]!;
  const A = Math.sqrt((bx - cx) * (bx - cx) + (by - cy) * (by - cy));
  const B = Math.sqrt((ax - cx) * (ax - cx) + (ay - cy) * (ay - cy));
  const C = Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
  const cross = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  const circ = cross > 1e-9 ? (A * B * C) / (2 * cross) : rcap;
  const rc = clamp(circ, 0.35, rcap);
  if (n <= 0.3 || hoop === 0) return rc;
  const w = (n - 0.3) / 0.3;
  return clamp(w * hoop + (1 - w) * rc, 0.35, rcap);
}

const RL_LEN = new Float64Array(NB);
const RL_W = new Float64Array(NB);
const RL_C = new Float64Array(N);
const RL_Z = new Float64Array(N);
const RL_R = new Float64Array(N);
const RL_X = new Float64Array(N);
const RL_Y = new Float64Array(N);
const RL_P = new Float64Array(N);

/** Remember band lengths and stretch weights (mobility of the smoothed wall). */
function saveLengths(s: SimState): void {
  const { h, mu } = s;
  for (let i = 0; i < NB; i++) {
    RL_LEN[i] = segLen(s, i);
    const a = i > 0 ? i - 1 : 0;
    const b = i < NB - 1 ? i + 1 : NB - 1;
    const hs = 0.25 * h[a]! + 0.5 * h[i]! + 0.25 * h[b]!;
    const ms = 0.25 * mu[a]! + 0.5 * mu[i]! + 0.25 * mu[b]!;
    RL_W[i] = RL_LEN[i]! / (ms * (hs + 0.03));
  }
}

/**
 * Material bands slide along the new wall curve: the change of total meridian length is shared
 * between bands by mobility (hot thin glass stretches first), so thickness follows physics
 * instead of node geometry.
 */
function relaxAlong(s: SimState): void {
  const { z, r, sx, sy, phi } = s;
  RL_C[0] = 0;
  for (let i = 0; i < NB; i++) RL_C[i + 1] = RL_C[i]! + segLen(s, i);
  const S1 = RL_C[N - 1]!;
  let S0 = 0;
  let W = 0;
  for (let i = 0; i < NB; i++) {
    S0 += RL_LEN[i]!;
    W += RL_W[i]!;
  }
  const dS = S1 - S0;
  for (let i = 0; i < N; i++) {
    RL_Z[i] = z[i]!;
    RL_R[i] = r[i]!;
    RL_X[i] = sx[i]!;
    RL_Y[i] = sy[i]!;
    RL_P[i] = phi[i]!;
  }
  let acc = 0;
  let j = 0;
  for (let k = 1; k < N - 1; k++) {
    let L = RL_LEN[k - 1]! + (dS * RL_W[k - 1]!) / W;
    if (L < 0.25 * RL_LEN[k - 1]!) L = 0.25 * RL_LEN[k - 1]!;
    acc += L;
    const target = acc * (S1 / (S0 + dS || 1));
    while (j < NB - 1 && RL_C[j + 1]! < target) j++;
    const span = RL_C[j + 1]! - RL_C[j]!;
    let f = span > 1e-9 ? (target - RL_C[j]!) / span : 0;
    if (f < 0) f = 0;
    if (f > 1) f = 1;
    z[k] = RL_Z[j]! + (RL_Z[j + 1]! - RL_Z[j]!) * f;
    r[k] = RL_R[j]! + (RL_R[j + 1]! - RL_R[j]!) * f;
    sx[k] = RL_X[j]! + (RL_X[j + 1]! - RL_X[j]!) * f;
    sy[k] = RL_Y[j]! + (RL_Y[j + 1]! - RL_Y[j]!) * f;
    phi[k] = RL_P[j]! + (RL_P[j + 1]! - RL_P[j]!) * f;
  }
}

/** Bands that got narrower lengthen along the axis so their wall area (thickness) is kept. */
function keepAreaAxially(s: SimState, area0: Float64Array, maxGrow: number): void {
  const { z, r } = s;
  let zc = 0;
  let prevZ = z[0]!;
  for (let i = 0; i < NB; i++) {
    const dzOld = z[i + 1]! - prevZ;
    prevZ = z[i + 1]!;
    const dr = r[i + 1]! - r[i]!;
    let dz = dzOld;
    const sum = r[i]! + r[i + 1]!;
    if (dzOld > 0 && sum > 0.05) {
      const lenNeed = area0[i]! / sum;
      const want = lenNeed * lenNeed - dr * dr;
      if (want > dzOld * dzOld) dz = Math.min(Math.sqrt(want), dzOld * maxGrow);
    }
    zc += dz;
    z[i + 1] = zc;
  }
}

function sanitize(s: SimState): void {
  const { z, r } = s;
  for (let i = 1; i < N - 1; i++) if (r[i]! < 0.02) r[i] = 0.02;
  if (z[N - 1]! < z[N - 2]! + 0.01) z[N - 1] = z[N - 2]! + 0.01;
  r[0] = PIPE_RADIUS;
  z[0] = 0;
}

/** Widest radius of the piece at axial position zq (0 outside the piece). */
export function radiusAt(s: Pick<SimState, 'z' | 'r'>, zq: number): number {
  const { z, r } = s;
  let best = 0;
  for (let i = 0; i < N - 1; i++) {
    const a = z[i]!;
    const b = z[i + 1]!;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    if (zq >= lo && zq <= hi) {
      const f = hi - lo > 1e-6 ? (zq - a) / (b - a) : 0;
      const rv = r[i]! + (r[i + 1]! - r[i]!) * f;
      if (rv > best) best = rv;
    }
  }
  return best;
}

export function bandAt(s: Pick<SimState, 'z'>, zq: number): number {
  let best = 0;
  let bd = 1e9;
  for (let i = 0; i < NB; i++) {
    const d = Math.abs(0.5 * (s.z[i]! + s.z[i + 1]!) - zq);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

const RS_S = new Float64Array(N);
const RS_MC = new Float64Array(N);
const RS_HC = new Float64Array(N);
const RS_CC = new Float64Array(N);
const RS_DC = new Float64Array(N);
const RS_Z = new Float64Array(N);
const RS_R = new Float64Array(N);
const RS_X = new Float64Array(N);
const RS_Y = new Float64Array(N);
const RS_P = new Float64Array(N);
const RS_MA = new Float64Array(N);
const RS_HA = new Float64Array(N);
const RS_CA = new Float64Array(N);
const RS_DA = new Float64Array(N);

function maybeResample(s: SimState): void {
  const { z, r, m, T, sx, sy, chill, dose, phi } = s;
  let lmin = 1e9;
  let lmax = 0;
  RS_S[0] = 0;
  for (let i = 0; i < NB; i++) {
    const l = segLen(s, i);
    RS_S[i + 1] = RS_S[i]! + l;
    if (l < lmin) lmin = l;
    if (l > lmax) lmax = l;
  }
  if (lmax < 3.5 * lmin) return;
  RS_MC[0] = 0;
  RS_HC[0] = 0;
  RS_CC[0] = 0;
  RS_DC[0] = 0;
  for (let i = 0; i < NB; i++) {
    RS_MC[i + 1] = RS_MC[i]! + m[i]!;
    RS_HC[i + 1] = RS_HC[i]! + m[i]! * T[i]!;
    RS_CC[i + 1] = RS_CC[i]! + m[i]! * chill[i]!;
    RS_DC[i + 1] = RS_DC[i]! + m[i]! * dose[i]!;
  }
  const tot = RS_S[N - 1]!;
  let j = 0;
  for (let k = 0; k < N; k++) {
    const sk = (tot * k) / (N - 1);
    while (j < NB - 1 && RS_S[j + 1]! < sk) j++;
    const span = RS_S[j + 1]! - RS_S[j]!;
    let f = span > 0 ? (sk - RS_S[j]!) / span : 0;
    if (f < 0) f = 0;
    if (f > 1) f = 1;
    RS_Z[k] = z[j]! + (z[j + 1]! - z[j]!) * f;
    RS_R[k] = r[j]! + (r[j + 1]! - r[j]!) * f;
    RS_X[k] = sx[j]! + (sx[j + 1]! - sx[j]!) * f;
    RS_Y[k] = sy[j]! + (sy[j + 1]! - sy[j]!) * f;
    RS_P[k] = phi[j]! + (phi[j + 1]! - phi[j]!) * f;
    RS_MA[k] = RS_MC[j]! + m[j]! * f;
    RS_HA[k] = RS_HC[j]! + m[j]! * T[j]! * f;
    RS_CA[k] = RS_CC[j]! + m[j]! * chill[j]! * f;
    RS_DA[k] = RS_DC[j]! + m[j]! * dose[j]! * f;
  }
  RS_MA[0] = 0;
  RS_HA[0] = 0;
  RS_CA[0] = 0;
  RS_DA[0] = 0;
  RS_MA[N - 1] = RS_MC[NB]!;
  RS_HA[N - 1] = RS_HC[NB]!;
  RS_CA[N - 1] = RS_CC[NB]!;
  RS_DA[N - 1] = RS_DC[NB]!;
  for (let k = 1; k < N - 1; k++) {
    z[k] = RS_Z[k]!;
    r[k] = RS_R[k]!;
    sx[k] = RS_X[k]!;
    sy[k] = RS_Y[k]!;
    phi[k] = RS_P[k]!;
  }
  phi[N - 1] = RS_P[N - 1]!;
  for (let k = 0; k < NB; k++) {
    const mm = RS_MA[k + 1]! - RS_MA[k]!;
    m[k] = mm > 1e-6 ? mm : 1e-6;
    T[k] = mm > 1e-6 ? (RS_HA[k + 1]! - RS_HA[k]!) / mm : T[k]!;
    chill[k] = mm > 1e-6 ? (RS_CA[k + 1]! - RS_CA[k]!) / mm : 0;
    dose[k] = mm > 1e-6 ? (RS_DA[k + 1]! - RS_DA[k]!) / mm : 0;
  }
}

/** Length of the piece (furthest node from the pipe), cm. */
export function pieceLength(s: Pick<SimState, 'z'>): number {
  let m = 0;
  for (let i = 0; i < N; i++) if (s.z[i]! > m) m = s.z[i]!;
  return m;
}

/** FNV-1a over every float of the state that the physics carries. */
export function stateHash(s: SimState): string {
  const scalars = new Float64Array([
    s.tick,
    s.P,
    s.breath,
    s.omega,
    s.angle,
    s.tilt,
    s.fire,
    s.fuel,
    s.reheats,
    s.breaths,
    s.jackR,
    s.marverR,
    s.stress,
    s.failAt,
  ]);
  return hashFloats([s.z, s.r, s.sx, s.sy, s.phi, s.m, s.T, s.chill, s.dose, scalars]);
}
