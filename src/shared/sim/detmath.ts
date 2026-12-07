// Deterministic math for the simulation.
//
// JavaScript engines are free to approximate Math.exp, Math.sin, Math.pow and friends differently
// (V8 on the server, JavaScriptCore in the iOS Reddit app). One different last bit in a viscosity
// grows into a different piece after thousands of steps, and the server replay would disagree
// with what the player saw. The four basic operations and Math.sqrt are exactly rounded in every
// engine and JS never fuses multiply-add, so functions built only from them give bit-identical
// results everywhere. The sim uses only these; ESLint forbids the native ones inside src/shared/sim.

const LN2_HI = 6.93147180369123816490e-1;
const LN2_LO = 1.90821492927058770002e-10;
const INV_LN2 = 1.44269504088896338700;

const PIO2_HI = 1.57079632673412561417;
const PIO2_LO = 6.07710050650619224932e-11;
const INV_PIO2 = 6.36619772367581382433e-1;

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

/** 2^k for integer k, by exact doubling. */
function pow2(k: number): number {
  let v = 1;
  if (k > 0) {
    for (let i = 0; i < k; i++) v *= 2;
  } else {
    for (let i = 0; i < -k; i++) v *= 0.5;
  }
  return v;
}

/** e^x, relative error ~1e-15, clamped to |x| <= 80. */
export function exp(x: number): number {
  if (x !== x) return x;
  if (x > 80) x = 80;
  if (x < -80) x = -80;
  const k = Math.round(x * INV_LN2);
  const r = x - k * LN2_HI - k * LN2_LO;
  // Taylor series to r^12, |r| <= 0.347.
  let p = 1 / 479001600;
  p = p * r + 1 / 39916800;
  p = p * r + 1 / 3628800;
  p = p * r + 1 / 362880;
  p = p * r + 1 / 40320;
  p = p * r + 1 / 5040;
  p = p * r + 1 / 720;
  p = p * r + 1 / 120;
  p = p * r + 1 / 24;
  p = p * r + 1 / 6;
  p = p * r + 0.5;
  p = p * r + 1;
  p = p * r + 1;
  return p * pow2(k);
}

/** Natural log for x > 0. */
export function log(x: number): number {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  let k = 0;
  let m = x;
  while (m > 1.4142135623730951) {
    m *= 0.5;
    k++;
  }
  while (m < 0.7071067811865476) {
    m *= 2;
    k--;
  }
  // ln(m) = 2 atanh(s), s = (m-1)/(m+1), |s| <= 0.1716.
  const s = (m - 1) / (m + 1);
  const s2 = s * s;
  let p = 1 / 23;
  p = p * s2 + 1 / 21;
  p = p * s2 + 1 / 19;
  p = p * s2 + 1 / 17;
  p = p * s2 + 1 / 15;
  p = p * s2 + 1 / 13;
  p = p * s2 + 1 / 11;
  p = p * s2 + 1 / 9;
  p = p * s2 + 1 / 7;
  p = p * s2 + 1 / 5;
  p = p * s2 + 1 / 3;
  p = p * s2 + 1;
  return 2 * s * p + k * LN2_HI + k * LN2_LO;
}

/** x^y for x > 0. */
export function pow(x: number, y: number): number {
  return exp(y * log(x));
}

function sinPoly(r: number): number {
  const r2 = r * r;
  let p = -1 / 1307674368000;
  p = p * r2 + 1 / 6227020800;
  p = p * r2 - 1 / 39916800;
  p = p * r2 + 1 / 362880;
  p = p * r2 - 1 / 5040;
  p = p * r2 + 1 / 120;
  p = p * r2 - 1 / 6;
  p = p * r2 + 1;
  return r * p;
}

function cosPoly(r: number): number {
  const r2 = r * r;
  let p = 1 / 20922789888000;
  p = p * r2 - 1 / 87178291200;
  p = p * r2 + 1 / 479001600;
  p = p * r2 - 1 / 3628800;
  p = p * r2 + 1 / 40320;
  p = p * r2 - 1 / 720;
  p = p * r2 + 1 / 24;
  p = p * r2 - 0.5;
  p = p * r2 + 1;
  return p;
}

function reduce(x: number): { r: number; q: number } {
  const n = Math.round(x * INV_PIO2);
  const r = x - n * PIO2_HI - n * PIO2_LO;
  const q = ((n % 4) + 4) % 4;
  return { r, q };
}

export function sin(x: number): number {
  const { r, q } = reduce(x);
  if (q === 0) return sinPoly(r);
  if (q === 1) return cosPoly(r);
  if (q === 2) return -sinPoly(r);
  return -cosPoly(r);
}

export function cos(x: number): number {
  const { r, q } = reduce(x);
  if (q === 0) return cosPoly(r);
  if (q === 1) return -sinPoly(r);
  if (q === 2) return -cosPoly(r);
  return sinPoly(r);
}

export function tanh(x: number): number {
  const e = exp(2 * x);
  return (e - 1) / (e + 1);
}

/** Keeps an angle in [0, TAU) so the reduction stays accurate over long attempts. */
export function wrapAngle(a: number): number {
  if (a >= TAU || a < 0) {
    a = a - Math.floor(a / TAU) * TAU;
  }
  return a;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** FNV-1a over the exact bits of a list of float arrays, as 8 hex digits. */
export function hashFloats(arrays: ArrayLike<number>[]): string {
  const view = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  for (const arr of arrays) {
    for (let i = 0; i < arr.length; i++) {
      view.setFloat64(0, arr[i] ?? 0, true);
      for (let b = 0; b < 8; b++) {
        h ^= view.getUint8(b);
        h = Math.imul(h, 0x01000193) >>> 0;
      }
    }
  }
  return h.toString(16).padStart(8, '0');
}
