// The product's object as data: a body of revolution described by rings,
// the same shape the simulation keeps (radius, wall thickness, temperature per ring).
// Units are centimetres. y = 0 is the mouth where the blowpipe holds the piece,
// y = length is the base it will stand on.

export interface Ring { y: number; r: number; t: number }
export interface Profile { length: number; rings: Ring[]; solid?: boolean }

export type FormKey = 'gather' | 'flask' | 'longneck' | 'bowl' | 'plate' | 'gourd' | 'cylinder' | 'tumbler';

export const FORM_NAMES: Record<FormKey, string> = {
  gather: 'Gather',
  flask: 'Round flask',
  longneck: 'Long-neck flask',
  bowl: 'Open bowl',
  plate: 'Spun plate',
  gourd: 'Double gourd',
  cylinder: 'Tall cylinder',
  tumbler: 'Tumbler',
};

export type GlassKey = 'clear' | 'cobalt' | 'amber' | 'ruby' | 'smoke' | 'sea' | 'opal' | 'hard';
export const GLASS: Record<GlassKey, { name: string; tint: string; deep: string; body: number }> = {
  clear: { name: 'Clear', tint: '#cdeee2', deep: '#5fa892', body: 0.06 },
  sea: { name: 'Sea green', tint: '#7fd8b8', deep: '#2f7d68', body: 0.18 },
  cobalt: { name: 'Cobalt', tint: '#6f93ff', deep: '#1f3fb8', body: 0.34 },
  amber: { name: 'Amber', tint: '#f2a646', deep: '#9a4f0e', body: 0.3 },
  ruby: { name: 'Ruby', tint: '#ff5d78', deep: '#9c1230', body: 0.32 },
  smoke: { name: 'Smoke', tint: '#aeb4bf', deep: '#4b505a', body: 0.26 },
  opal: { name: 'Opal', tint: '#eef1f6', deep: '#9aa6bd', body: 0.62 },
  hard: { name: 'Hard', tint: '#d6e9f0', deep: '#6f93a6', body: 0.1 },
};

const N = 64;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const sphere = (y: number, c: number, R: number) => Math.sqrt(Math.max(0, R * R - (y - c) * (y - c)));
/** smooth maximum so a neck flows into a body instead of meeting it at a corner */
const smax = (a: number, b: number, k = 0.8) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return a * (1 - h) + b * h + k * h * (1 - h); };

function build(length: number, r: (y: number) => number, t: (y: number) => number, solid = false): Profile {
  const rings: Ring[] = [];
  for (let i = 0; i < N; i++) {
    const y = (i / (N - 1)) * length;
    rings.push({ y, r: Math.max(0, r(y)), t: t(y) });
  }
  return { length, rings, solid };
}

const wall = (base = 0.32, foot = 0.7) => (L: number) => (y: number) => base + smooth(L - 1.2, L, y) * (foot - base);

export const FORMS: Record<FormKey, () => Profile> = {
  // a teardrop of glass wound onto the pipe end: narrow where it grips, heavy at the free end
  gather: () => build(7.6, (y) => {
    const u = y / 7.6;
    const drop = 3.3 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.93 + 0.07)), 0.48) * (0.66 + 0.34 * u);
    return smax(0.85 * (1 - smooth(0, 0.3, u)), drop, 0.5);
  }, () => 99, true),
  // spheres reach past the base plane, so the base is cut flat and the piece can stand
  flask: () => { const L = 17; return build(L, (y) => {
    const neck = 1.55 + (1 - smooth(0, 0.7, y)) * 0.3;
    return smax(neck, sphere(y, 10.3, 7.0), 0.9);
  }, wall()(L)); },
  longneck: () => { const L = 24; return build(L, (y) => {
    const neck = 1.25 + (1 - smooth(0, 1.2, y)) * 0.45;
    return smax(neck, sphere(y, 18.2, 6.4), 1.1);
  }, wall(0.3, 0.75)(L)); },
  bowl: () => { const L = 8.5; return build(L, (y) => {
    const u = y / L;
    return Math.max(3.0, 8.6 * Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.4))));
  }, wall(0.34, 0.8)(L)); },
  plate: () => { const L = 3.2; return build(L, (y) => {
    const u = y / L;
    return 12.5 - 7.5 * Math.pow(u, 1.8) + smooth(0.85, 1, u) * 0.6;
  }, (y) => 0.32 + smooth(2.4, 3.2, y) * 0.4); },
  gourd: () => { const L = 22; return build(L, (y) => {
    const top = sphere(y, 6.8, 4.1);
    const low = sphere(y, 15.6, 6.8);
    return smax(smax(1.4, top, 0.9), low, 1.0);
  }, wall()(L)); },
  cylinder: () => { const L = 20; return build(L, (y) => {
    const shoulder = smooth(1.2, 3.6, y);
    return 1.7 + shoulder * 2.9 - smooth(L - 0.3, L, y) * 0.3;
  }, wall(0.34, 0.9)(L)); },
  tumbler: () => { const L = 11; return build(L, (y) => 4.1 - (y / L) * 0.7 - smooth(L - 0.25, L, y) * 0.25, wall(0.3, 1.0)(L)); },
};

/** A player's attempt: the order with believable faults (a sag to one side is not modelled
 *  in 2D; here: a fatter belly, a shorter neck, a thin spot). seed keeps it repeatable. */
export function attempt(form: FormKey, fit: number, seed = 1): Profile {
  const p = FORMS[form]();
  const err = 1 - fit;
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const a = (rnd() - 0.5) * 2, b = (rnd() - 0.5) * 2, c = rnd();
  const rings = p.rings.map((ring, i) => {
    const u = i / (p.rings.length - 1);
    const belly = Math.sin(Math.PI * clamp((u - 0.35) / 0.65, 0, 1));
    const r = ring.r * (1 + err * (a * 0.9 * belly + b * 0.5 * Math.sin(u * 7 + c * 3)));
    const t = ring.t * (1 + err * 1.2 * Math.sin(u * 11 + c * 5));
    return { y: ring.y * (1 + err * b * 0.12), r: Math.max(0, r), t: Math.max(0.12, t) };
  });
  return { length: rings[rings.length - 1].y, rings };
}

/** A bubble being blown: a short neck on the pipe and a round body, still closed at the free end. */
export function bubble(R: number, neck = 2.2, wallT = 0.45): Profile {
  const L = neck + R * 2;
  return build(L, (y) => smax(1.15, sphere(y, neck + R, R), 0.9), (y) => wallT + (y < neck ? 0.4 : 0), false);
}

/** A piece part-way from one shape to another (the gather being blown toward the order). */
export function blend(a: Profile, b: Profile, k: number): Profile {
  const rings = a.rings.map((ra, i) => {
    const rb = b.rings[i];
    const r = ra.r + (rb.r - ra.r) * k;
    const ta = Math.min(ra.t, ra.r);
    return { y: ra.y + (rb.y - ra.y) * k, r, t: Math.min(r, ta + (rb.t - ta) * k) };
  });
  return { length: rings[rings.length - 1].y, rings, solid: k < 0.15 };
}

/** Quantised profile as it travels inside a Challenge post (fits postData easily). */
export function encodeProfile(p: Profile): string {
  const q = p.rings.map((r) => [Math.round(r.r * 20), Math.round(r.t * 40)].join(',')).join(';');
  return `${Math.round(p.length * 10)}|${q}`;
}
