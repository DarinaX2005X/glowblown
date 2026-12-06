// Glass incandescence. One source of truth for CSS, SVG and the 3D shader.
// Temperatures are in °C. Below GLOW_START glass emits no visible light.

export const GLOW_START = 480;

/** Blackbody-like ramp tuned on photos of hot soda-lime glass. */
export const GLOW_STOPS: Array<[number, string]> = [
  [520, '#2b0703'],
  [600, '#5e1206'],
  [700, '#a1210b'],
  [800, '#d6420f'],
  [900, '#f4691b'],
  [1000, '#ff943a'],
  [1100, '#ffc06c'],
  [1200, '#ffe2aa'],
];

/** Words the HUD shows next to the heat gauge. Colour never carries the state alone. */
export const HEAT_STATES = [
  { min: 1050, word: 'Runny', hint: 'sags fast' },
  { min: 850, word: 'Workable', hint: '' },
  { min: 700, word: 'Stiffening', hint: 'reheat soon' },
  { min: -Infinity, word: 'Set', hint: 'too cold to shape' },
] as const;

export function heatState(t: number) {
  return HEAT_STATES.find((s) => t >= s.min)!;
}

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toLin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const toSrgb = (c: number) => { const v = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255); };

/** Mix in linear light so the ramp stays luminous between stops. */
function mix(a: string, b: string, k: number): string {
  const A = hexToRgb(a).map(toLin); const B = hexToRgb(b).map(toLin);
  const c = A.map((v, i) => toSrgb(v + (B[i] - v) * k));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Emitted colour at temperature t; null when glass is too cold to glow. */
export function glowColor(t: number): string | null {
  if (t < GLOW_START) return null;
  if (t <= GLOW_STOPS[0][0]) return GLOW_STOPS[0][1];
  for (let i = 1; i < GLOW_STOPS.length; i++) {
    const [t1, c1] = GLOW_STOPS[i];
    const [t0, c0] = GLOW_STOPS[i - 1];
    if (t <= t1) return mix(c0, c1, (t - t0) / (t1 - t0));
  }
  return GLOW_STOPS[GLOW_STOPS.length - 1][1];
}

/** 0 when cold, 1 when fully incandescent. Drives --heat for the interface light. */
export function heatAmount(t: number): number {
  const k = (t - GLOW_START) / (1100 - GLOW_START);
  return Math.max(0, Math.min(1, k));
}

export { mix as mixColor };
