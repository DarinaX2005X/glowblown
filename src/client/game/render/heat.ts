// Glass incandescence for the 3D scene. The stops are the kit's curve (kit/src/object/heat.ts,
// DESIGN "Накал стекла"), so the post, the HUD and the shader glow the same colour at the same
// temperature. The kit colours carry brightness; here chroma and brightness are split: the shader
// takes the hue of each stop and drives brightness with a steep curve of its own (HDR, so the
// 1200 °C core blows out to white through the tone mapper instead of stepping).

const KIT_STOPS: ReadonlyArray<readonly [number, string]> = [
  [520, '#2b0703'],
  [600, '#5e1206'],
  [700, '#a1210b'],
  [800, '#d6420f'],
  [900, '#f4691b'],
  [1000, '#ff943a'],
  [1100, '#ffc06c'],
  [1200, '#ffe2aa'],
];

/** Below this glass gives no visible light (kit GLOW_START). */
export const GLOW_START = 480;

const toLin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

/** Stops as linear chroma (max channel 1). */
const STOPS: Array<{ t: number; c: [number, number, number] }> = KIT_STOPS.map(([t, hex]) => {
  const n = parseInt(hex.slice(1), 16);
  const lin: [number, number, number] = [toLin((n >> 16) & 255), toLin((n >> 8) & 255), toLin(n & 255)];
  const m = Math.max(lin[0], lin[1], lin[2]) || 1;
  return { t, c: [lin[0] / m, lin[1] / m, lin[2] / m] };
});

/** Linear chroma of the glow at t °C (no brightness). */
export function glowChroma(t: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const first = STOPS[0]!;
  const last = STOPS[STOPS.length - 1]!;
  if (t <= first.t) {
    out[0] = first.c[0];
    out[1] = first.c[1];
    out[2] = first.c[2];
    return out;
  }
  for (let i = 1; i < STOPS.length; i++) {
    const b = STOPS[i]!;
    if (t <= b.t) {
      const a = STOPS[i - 1]!;
      const k = (t - a.t) / (b.t - a.t);
      out[0] = a.c[0] + (b.c[0] - a.c[0]) * k;
      out[1] = a.c[1] + (b.c[1] - a.c[1]) * k;
      out[2] = a.c[2] + (b.c[2] - a.c[2]) * k;
      return out;
    }
  }
  out[0] = last.c[0];
  out[1] = last.c[1];
  out[2] = last.c[2];
  return out;
}

/** HDR brightness of glass at t °C: zero below GLOW_START, steep above. */
export function glowIntensity(t: number): number {
  const x = Math.min(1.45, Math.max(0, (t - GLOW_START) / 720));
  return Math.pow(x, 2.6) * 2.4;
}

/** 0 cold .. 1 fully incandescent (kit heatAmount). */
export function heatAmount(t: number): number {
  return Math.max(0, Math.min(1, (t - GLOW_START) / (1100 - GLOW_START)));
}

/** The same curve in GLSL: glowChroma(t) and glowIntensity(t). */
export function glslHeat(): string {
  const lines: string[] = [];
  lines.push('vec3 glowChroma(float t) {');
  const first = STOPS[0]!;
  lines.push(`  if (t <= ${first.t.toFixed(1)}) return vec3(${first.c.map((v) => v.toFixed(5)).join(', ')});`);
  for (let i = 1; i < STOPS.length; i++) {
    const a = STOPS[i - 1]!;
    const b = STOPS[i]!;
    lines.push(
      `  if (t <= ${b.t.toFixed(1)}) return mix(vec3(${a.c.map((v) => v.toFixed(5)).join(', ')}), vec3(${b.c
        .map((v) => v.toFixed(5))
        .join(', ')}), (t - ${a.t.toFixed(1)}) / ${(b.t - a.t).toFixed(1)});`
    );
  }
  const last = STOPS[STOPS.length - 1]!;
  lines.push(`  return vec3(${last.c.map((v) => v.toFixed(5)).join(', ')});`);
  lines.push('}');
  lines.push(`float glowIntensity(float t) { float x = clamp((t - ${GLOW_START.toFixed(1)}) / 720.0, 0.0, 1.45); return pow(x, 2.6) * 2.4; }`);
  return lines.join('\n');
}
