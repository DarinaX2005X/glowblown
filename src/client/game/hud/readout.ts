// Live readings of the glass for the HUD, Sal, the coach and the sound, from the session's own
// view() and fit() (src/shared/sim contract). Display only: nothing here feeds the simulation.
// While the sim still runs the scaffold kernel (no view/fit), the readings come from its rings.

import {
  PROFILE_MAX_LENGTH,
  PROFILE_MAX_RADIUS,
  PROFILE_MAX_WALL,
  RING_COUNT,
  type LiveFit,
  type Order,
  type QuantProfile,
  type Session,
  type SimEvent,
  type SimView,
} from '../../../shared/sim';

export type Readout = {
  /** How much of the order's form the glass fills, 0..1. */
  fill: number;
  /** Glass pokes outside the order somewhere. */
  over: boolean;
  /** Hottest glass of the body, degrees C (interface light and sound follow it). */
  maxC: number;
  /**
   * How hot the glass looks, degrees C: its surface averaged by area, a thin wall counted cooler
   * because it glows less (the shader's emission). A big thin bubble reads dark while the gather
   * at the pipe is still hot; the heat word and Sal's call for fire follow this, not maxC.
   */
  glowC: number;
  /** Breath pressure inside, 0..1 (mouthpiece ring). */
  pressure: number;
  /** Thinnest wall close to bursting, 0..1. */
  danger: number;
  /** Pipe spin, 0..1 (0 = the drop is sliding down). */
  spin: number;
  /** Drop sliding off, 0..1. */
  sag: number;
  /** Sal's fire as ember spots: left of total. */
  charges: { left: number; total: number };
};

type LiveApi = { view(): SimView; fit(): LiveFit; drain(): SimEvent[] };

function liveApi(session: Session): Partial<LiveApi> {
  return session as Session & Partial<LiveApi>;
}

/** Spin that reads as fully turning, rad/s. */
const SPIN_FULL = 5;
/** Ember spots on Sal's back when the order sets no limit. */
const SPOTS = 3;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function readout(order: Order, session: Session): Readout {
  const api = liveApi(session);
  if (!api.view || !api.fit) return scaffoldReadout(order, session);
  const v = api.view();
  const f = api.fit();
  const cap = order.conditions.find((c) => c.kind === 'maxReheats');
  const charges =
    cap && cap.kind === 'maxReheats'
      ? { left: v.fuel > 0.02 ? Math.max(0, cap.n - v.reheats) : 0, total: cap.n }
      : { left: Math.ceil(clamp01(v.fuel) * SPOTS - 0.001), total: SPOTS };
  return {
    fill: f.fillPm / 1000,
    over: f.overPm > 40,
    maxC: v.maxT,
    glowC: lookC(v),
    pressure: clamp01(v.pressure),
    danger: clamp01(v.thin),
    spin: clamp01(Math.abs(v.omega) / SPIN_FULL),
    sag: clamp01(v.sag),
    charges,
  };
}

/**
 * The temperature the glass shows: outer surface weighted by area (r·dz), each ring shifted the
 * way the glass shader shifts it (a thin wall emits less and reads cooler, a thick one hotter).
 */
function lookC(v: SimView): number {
  const n = v.r.length;
  let sum = 0;
  let w = 0;
  for (let i = 0; i < n; i++) {
    const r = v.r[i] ?? 0;
    if (r < 0.05) continue;
    const dz = i === 0 ? (v.z[1] ?? 0) - (v.z[0] ?? 0) : (v.z[i] ?? 0) - (v.z[i - 1] ?? 0);
    const a = r * Math.max(0.01, Math.abs(dz));
    const h = Math.max(0, v.h[i] ?? 0);
    const t = (v.T[i] ?? 25) + 70 * (1 - Math.exp(-0.5 * h)) - 90 * Math.exp(-1.6 * h);
    sum += t * a;
    w += a;
  }
  return w > 0 ? Math.min(v.maxT, sum / w) : v.maxT;
}

/** Events since the last call; empty while the sim has no drain(). Must be called every frame. */
export function drainEvents(session: Session): SimEvent[] {
  const api = liveApi(session);
  return api.drain ? api.drain() : [];
}

// ---- the scaffold kernel: metres and kelvin on uniform rings --------------------------------

type ScaffoldState = { r: Float64Array; h: Float64Array; T: Float64Array; sx: Float64Array; sy: Float64Array; pressure: number; omega: number };

function scaffoldReadout(order: Order, session: Session): Readout {
  const s = session.state as unknown as ScaffoldState;
  let inside = 0;
  let outside = 0;
  let total = 0;
  let tMax = -Infinity;
  let hMin = Infinity;
  let sagMax = 0;
  for (let i = 0; i < RING_COUNT; i++) {
    const r = (s.r[i] ?? 0) * 100;
    const rt = ((order.target.r[i] ?? 0) / 255) * PROFILE_MAX_RADIUS;
    const m = Math.min(r, rt);
    inside += m * m;
    const o = Math.max(0, r - rt);
    outside += o * o;
    total += rt * rt;
    tMax = Math.max(tMax, (s.T[i] ?? 0) - 273.15);
    if (i > 2) hMin = Math.min(hMin, s.h[i] ?? 1);
    sagMax = Math.max(sagMax, (s.sx[i] ?? 0) ** 2 + (s.sy[i] ?? 0) ** 2);
  }
  const pressure = clamp01(s.pressure);
  return {
    fill: total > 0 ? inside / total : 0,
    over: total > 0 && outside / total > 0.04,
    maxC: tMax,
    glowC: tMax,
    pressure,
    danger: clamp01((0.0016 - hMin) / 0.0012) * clamp01(pressure * 2.5),
    spin: clamp01(Math.abs(s.omega) / 6),
    sag: clamp01(Math.sqrt(sagMax) / 0.03),
    charges: { left: SPOTS, total: SPOTS },
  };
}

// ---- profiles for the paper ticket drawing (kit drawingSvg: cm, mouth at y = 0) ---------------

export type DrawRing = { y: number; r: number; t: number };
export type DrawProfile = { length: number; rings: DrawRing[]; solid?: boolean };

export function orderProfile(order: Order): DrawProfile {
  return quantDraw(order.target);
}

/** A quantized silhouette (order target, finished piece) as a drawing profile. */
export function quantDraw(target: QuantProfile): DrawProfile {
  const q = target as { len?: number; r: number[]; h: number[] };
  const n = q.r.length;
  const len = q.len !== undefined ? (q.len / 255) * PROFILE_MAX_LENGTH : n * 0.4;
  const rings: DrawRing[] = [];
  for (let k = 0; k < n; k++) {
    rings.push({
      y: (len * k) / Math.max(1, n - 1),
      r: ((q.r[k] ?? 0) / 255) * PROFILE_MAX_RADIUS,
      t: Math.max(0.12, ((q.h[k] ?? 0) / 255) * PROFILE_MAX_WALL),
    });
  }
  return trimTail({ length: len, rings });
}

/** The live piece in the same units, from the session's view (or the scaffold rings). */
export function pieceProfile(session: Session): DrawProfile {
  const api = liveApi(session);
  const rings: DrawRing[] = [];
  if (api.view) {
    const v = api.view();
    for (let i = 0; i < RING_COUNT; i++) rings.push({ y: v.z[i] ?? 0, r: v.r[i] ?? 0, t: Math.max(0.12, v.h[i] ?? 0) });
  } else {
    const s = session.state as unknown as ScaffoldState;
    for (let i = 0; i < RING_COUNT; i++) rings.push({ y: i * 0.4, r: (s.r[i] ?? 0) * 100, t: Math.max(0.12, (s.h[i] ?? 0) * 100) });
  }
  return trimTail({ length: rings[rings.length - 1]?.y ?? 0, rings });
}

/** Drops empty rings at the free end so the drawing fills its frame. */
function trimTail(p: DrawProfile): DrawProfile {
  let last = p.rings.length - 1;
  while (last > 4 && (p.rings[last]?.r ?? 0) < 0.05) last--;
  const rings = p.rings.slice(0, last + 1);
  return { length: Math.max(0.5, rings[rings.length - 1]?.y ?? p.length), rings };
}
