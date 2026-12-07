// The piece as the feed post draws it: radius and wall sampled evenly along the axis, in cm.
// From the post's quantized silhouette (sim contract units), the gather it starts from, and the
// shape part-way between them while the drop is blown into the order.

import { FORMS } from '@kit/object/profiles';
import type { Profile } from '@kit/object/profiles';
import { PROFILE_MAX_LENGTH, PROFILE_MAX_RADIUS, PROFILE_MAX_WALL, type QuantProfile } from '../../shared/sim/types';

export const SAMPLES = 64;

/** A body of revolution: `r` and `t` (wall) at SAMPLES even steps from the mouth (0) to the base (len). */
export type Shape = { len: number; r: Float32Array; t: Float32Array; solid: boolean };

function resample(len: number, at: (y: number) => { r: number; t: number }, solid: boolean): Shape {
  const r = new Float32Array(SAMPLES);
  const t = new Float32Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    const v = at((i / (SAMPLES - 1)) * len);
    r[i] = Math.max(0, v.r);
    t[i] = Math.max(0, Math.min(v.r, v.t));
  }
  return { len, r, t, solid };
}

/** Linear reading of a ring list at height y. */
function ringsAt(rings: ReadonlyArray<{ y: number; r: number; t: number }>, y: number): { r: number; t: number } {
  const n = rings.length;
  if (n === 0) return { r: 0, t: 0 };
  const first = rings[0]!;
  if (y <= first.y) return { r: first.r, t: first.t };
  for (let i = 1; i < n; i++) {
    const b = rings[i]!;
    if (y <= b.y) {
      const a = rings[i - 1]!;
      const k = b.y > a.y ? (y - a.y) / (b.y - a.y) : 0;
      return { r: a.r + (b.r - a.r) * k, t: a.t + (b.t - a.t) * k };
    }
  }
  const last = rings[n - 1]!;
  return { r: last.r, t: last.t };
}

/** The post's silhouette (encodeProfile units) as a shape; empty rings at the free end are dropped. */
export function fromQuant(q: QuantProfile): Shape {
  const n = q.r.length;
  let last = n - 1;
  while (last > 4 && (q.r[last] ?? 0) < 2) last--;
  const fullLen = Math.max(1, (q.len / 255) * PROFILE_MAX_LENGTH);
  const rings: Array<{ y: number; r: number; t: number }> = [];
  for (let k = 0; k <= last; k++) {
    rings.push({
      y: (fullLen * k) / Math.max(1, n - 1),
      r: ((q.r[k] ?? 0) / 255) * PROFILE_MAX_RADIUS,
      t: Math.max(0.12, ((q.h[k] ?? 0) / 255) * PROFILE_MAX_WALL),
    });
  }
  const len = Math.max(1, rings[rings.length - 1]?.y ?? fullLen);
  return resample(len, (y) => ringsAt(rings, y), false);
}

/** The kit's drawing profile of a shape (cm, mouth at y = 0), for the order drawing and the ghost. */
export function toKit(s: Shape): Profile {
  const rings = [];
  for (let i = 0; i < SAMPLES; i++) rings.push({ y: (i / (SAMPLES - 1)) * s.len, r: s.r[i] ?? 0, t: Math.max(0.12, s.t[i] ?? 0.12) });
  return { length: s.len, rings, solid: s.solid };
}

let gatherShape: Shape | null = null;
/** The hot gather wound onto the pipe end, solid glass. */
export function gather(): Shape {
  if (!gatherShape) {
    const p = FORMS.gather();
    gatherShape = resample(p.length, (y) => {
      const v = ringsAt(p.rings, y);
      return { r: v.r, t: v.r };
    }, true);
  }
  return gatherShape;
}

/**
 * The drop part-way to the order, k from 0 (gather) to 1 (the order). The free end swells first,
 * the way breath reaches the far, hotter glass before the glass by the pipe.
 */
export function blend(a: Shape, b: Shape, k: number, out?: Shape): Shape {
  const o = out ?? { len: 0, r: new Float32Array(SAMPLES), t: new Float32Array(SAMPLES), solid: false };
  const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  o.len = a.len + (b.len - a.len) * ease(k);
  for (let i = 0; i < SAMPLES; i++) {
    const u = i / (SAMPLES - 1);
    const ki = ease(k * 1.35 - (1 - u) * 0.35);
    const r = (a.r[i] ?? 0) + ((b.r[i] ?? 0) - (a.r[i] ?? 0)) * ki;
    const t = (a.t[i] ?? 0) + ((b.t[i] ?? 0) - (a.t[i] ?? 0)) * ki;
    o.r[i] = r;
    o.t[i] = Math.min(r, t);
  }
  o.solid = k < 0.02;
  return o;
}

export function maxRadius(s: Shape): number {
  let m = 0;
  for (let i = 0; i < SAMPLES; i++) m = Math.max(m, s.r[i] ?? 0);
  return m;
}

/** Which of the ghost's eight segments the glass has reached (radius within 8 % of the order's). */
export function reached(cur: Shape, target: Shape): number[] {
  const out: number[] = [];
  for (let k = 0; k < 8; k++) {
    const i = Math.min(SAMPLES - 1, Math.round(((k + 0.5) / 8) * (SAMPLES - 1)));
    const want = target.r[i] ?? 0;
    if (want > 0 && (cur.r[i] ?? 0) >= want * 0.92 && cur.len >= target.len * ((k + 0.5) / 8)) out.push(k);
  }
  return out;
}
