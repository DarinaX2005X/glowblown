// Incandescence ramp for Sal's ember spots: the same stops as the glass (kit/src/object/heat.ts),
// so a spot at 1000 degrees is exactly the colour of glass at 1000 degrees.
// The kit is not reachable from the client build yet (no @kit alias); when it is, import GLOW_STOPS from there.

const GLOW_STOPS: Array<[number, string]> = [
  [520, '#2b0703'],
  [600, '#5e1206'],
  [700, '#a1210b'],
  [800, '#d6420f'],
  [900, '#f4691b'],
  [1000, '#ff943a'],
  [1100, '#ffc06c'],
  [1200, '#ffe2aa'],
];

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const LIN: Array<[number, number, number, number]> = GLOW_STOPS.map(([t, hex]) => {
  const n = parseInt(hex.slice(1), 16);
  return [t, toLin(((n >> 16) & 255) / 255), toLin(((n >> 8) & 255) / 255), toLin((n & 255) / 255)];
});

/** Linear-light colour of glass (and of Sal's spots) at t degrees C, written into out. */
export function heatLinear(t: number, out: { r: number; g: number; b: number }): void {
  const first = LIN[0]!;
  const last = LIN[LIN.length - 1]!;
  if (t <= first[0]) {
    out.r = first[1];
    out.g = first[2];
    out.b = first[3];
    return;
  }
  for (let i = 1; i < LIN.length; i++) {
    const b = LIN[i]!;
    if (t <= b[0]) {
      const a = LIN[i - 1]!;
      const k = (t - a[0]) / (b[0] - a[0]);
      out.r = a[1] + (b[1] - a[1]) * k;
      out.g = a[2] + (b[2] - a[2]) * k;
      out.b = a[3] + (b[3] - a[3]) * k;
      return;
    }
  }
  out.r = last[1];
  out.g = last[2];
  out.b = last[3];
}

/** 0 when cold, 1 when fully incandescent (same curve as the kit). */
export function heatAmount(t: number): number {
  return Math.max(0, Math.min(1, (t - 480) / (1100 - 480)));
}
