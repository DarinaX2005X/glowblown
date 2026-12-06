// The glass piece drawn from its real profile, at any temperature.
// Used wherever WebGL is not: the inline post, the Challenge post, the shelf,
// leaderboard rows, the result card fallback. The 3D workshop renders the same
// profile with a shader; the rules for both live in DESIGN.md "The glass".

import { glowColor, heatAmount } from './heat';
import { GLASS, type GlassKey, type Profile } from './profiles';

export interface GlassOpts {
  profile: Profile;
  id: string;
  temp?: number;          // °C; 20 = room temperature
  glass?: GlassKey;
  scale: number;          // px per cm
  pipe?: number;          // length of blowpipe above the mouth, in px (0 = none)
  shelf?: boolean;        // stands on a surface: contact shadow and caustic
  cracked?: boolean;
  thumb?: boolean;        // small sizes drop the softer layers
  sag?: number;           // sideways droop of the free end, px (hot glass only)
}

type Pt = [number, number];
const f = (n: number) => n.toFixed(2);

/** Catmull-Rom through points, as cubic segments (no leading M). */
function curve(pts: Pt[]): string {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

/** Closed outline around the axis. side: radius and height per ring, top to bottom;
 *  cs: the ring centres, shifted sideways when hot glass sags under its own weight. */
function mirrored(side: Pt[], cs: number[] = []): string {
  const c = (i: number) => cs[i] ?? 0;
  const right = side.map(([x, y], i) => [c(i) + x, y] as Pt);
  const left = side.map(([x, y], i) => [c(i) - x, y] as Pt).reverse();
  return `M${f(right[0][0])} ${f(right[0][1])}${curve(right)}L${f(left[0][0])} ${f(left[0][1])}${curve(left)}Z`;
}

/** A band that follows the silhouette between two fractions of the radius (for highlights). */
function band(side: Pt[], a: number, b: number, from: number, to: number, cs: number[] = []): string {
  const i0 = Math.floor(side.length * from);
  const seg = side.slice(i0, Math.ceil(side.length * to));
  const c = (i: number) => cs[i0 + i] ?? 0;
  const outer = seg.map(([x, y], i) => [c(i) + x * a, y] as Pt);
  const inner = seg.map(([x, y], i) => [c(i) + x * b, y] as Pt).reverse();
  return `M${f(outer[0][0])} ${f(outer[0][1])}${curve(outer)}L${f(inner[0][0])} ${f(inner[0][1])}${curve(inner)}Z`;
}

function rng(seed: string) {
  let s = 0; for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function profileMetrics(p: Profile) {
  const rmax = Math.max(...p.rings.map((r) => r.r));
  return { rmax, length: p.length };
}

/** SVG group with the mouth at (0,0) and the axis pointing down (base at y = length * scale). */
export function glassGroup(o: GlassOpts): string {
  const { profile: p, id, scale: s } = o;
  const T = o.temp ?? 20;
  const g = GLASS[o.glass ?? 'clear'];
  const hot = heatAmount(T);
  const hotK = Math.min(1, Math.max(0, (T - 480) / 300));
  const coldK = 1 - hotK * 0.9;
  const rmax = Math.max(...p.rings.map((r) => r.r)) * s;
  const L = p.length * s;
  const side: Pt[] = p.rings.map((r) => [Math.max(r.r * s, 0.01), r.y * s]);
  // hot glass sags: ring centres drift sideways, more toward the free end
  const cs = p.rings.map((r) => (o.sag ?? 0) * Math.pow(r.y / p.length, 2));
  const outer = mirrored(side, cs);
  const baseT = p.rings[p.rings.length - 1].t * s;
  const wallPx = Math.max(1.4, (p.rings.reduce((a, r) => a + Math.min(r.t, r.r), 0) / p.rings.length) * s);
  let inner = '';
  if (!p.solid) {
    const pts: Pt[] = p.rings
      .filter((r) => r.y * s < L - baseT)
      .map((r) => [Math.max(0.2, (r.r - r.t) * s), r.y * s]);
    if (pts.length > 2) inner = mirrored(pts, cs);
  }
  const r0 = side[0][0], rN = side[side.length - 1][0];
  const parts: string[] = [];
  const defs: string[] = [];
  const clip = `${id}-clip`;
  defs.push(`<clipPath id="${clip}"><path d="${outer}"/></clipPath>`);

  // the light the hot piece throws onto everything near it
  if (hotK > 0 && !o.thumb) {
    const c = glowColor(T)!;
    defs.push(`<radialGradient id="${id}-emit"><stop offset="0" stop-color="${c}" stop-opacity="${(0.5 * hotK).toFixed(2)}"/><stop offset="0.45" stop-color="${c}" stop-opacity="${(0.16 * hotK).toFixed(2)}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`);
    parts.push(`<ellipse cx="0" cy="${f(L * 0.58)}" rx="${f(rmax * 2.6 + 30)}" ry="${f(L * 0.9 + 30)}" fill="url(#${id}-emit)"/>`);
  }

  // shadow on the shelf; clear glass focuses light into a bright caustic inside its own shadow
  if (o.shelf) {
    const rx = Math.max(rN * 1.25, rmax * 0.95);
    defs.push(`<radialGradient id="${id}-shadow"><stop offset="0" stop-color="#050302" stop-opacity="0.75"/><stop offset="1" stop-color="#050302" stop-opacity="0"/></radialGradient>`);
    parts.push(`<ellipse cx="${f(rmax * 0.18)}" cy="${f(L + 1)}" rx="${f(rx)}" ry="${f(Math.max(3, rx * 0.16))}" fill="url(#${id}-shadow)"/>`);
    if (T < 300 && !o.thumb) {
      defs.push(`<radialGradient id="${id}-caustic"><stop offset="0" stop-color="${g.tint}" stop-opacity="0.75"/><stop offset="1" stop-color="${g.tint}" stop-opacity="0"/></radialGradient>`);
      parts.push(`<ellipse cx="${f(rmax * 0.42)}" cy="${f(L + 1.5)}" rx="${f(rx * 0.32)}" ry="${f(Math.max(1.5, rx * 0.05))}" fill="url(#${id}-caustic)"/>`);
    }
  }

  // the blowpipe: steel tube that enters the neck
  if (o.pipe) {
    const pw = Math.max(2.5, 0.55 * s);
    defs.push(`<linearGradient id="${id}-pipe" x1="0" x2="1"><stop offset="0" stop-color="#1a1c20"/><stop offset="0.28" stop-color="#8b9098"/><stop offset="0.4" stop-color="#4a4f57"/><stop offset="1" stop-color="#15171a"/></linearGradient>`);
    parts.push(`<rect x="${f(-pw)}" y="${f(-o.pipe)}" width="${f(pw * 2)}" height="${f(o.pipe + 0.8 * s)}" fill="url(#${id}-pipe)"/>`);
    if (hotK > 0) {
      defs.push(`<linearGradient id="${id}-pipeheat" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${glowColor(T)}" stop-opacity="${(0.9 * hotK).toFixed(2)}"/><stop offset="1" stop-color="${glowColor(T)}" stop-opacity="0"/></linearGradient>`);
      parts.push(`<rect x="${f(-pw)}" y="${f(-Math.min(o.pipe, 5 * s))}" width="${f(pw * 2)}" height="${f(Math.min(o.pipe, 5 * s) + 0.8 * s)}" fill="url(#${id}-pipeheat)" style="mix-blend-mode:screen"/>`);
    }
  }

  // ---- cold glass: transparent body, bright where we look through it at a grazing angle ----
  const cold: string[] = [];
  cold.push(`<path d="${outer}" fill="${g.tint}" fill-opacity="${g.body + 0.05}"/>`);
  if (inner) cold.push(`<path d="${inner}" fill="#05080a" fill-opacity="0.18"/>`);
  cold.push(`<path d="${outer}" fill="none" stroke="${g.tint}" stroke-opacity="${o.thumb ? 0.45 : 0.32}" stroke-width="${f(wallPx * 3.2)}" clip-path="url(#${clip})"/>`);
  if (inner && !o.thumb) cold.push(`<path d="${inner}" fill="none" stroke="${g.tint}" stroke-opacity="0.3" stroke-width="1"/>`);
  defs.push(`<linearGradient id="${id}-rim" x1="0" x2="1"><stop offset="0" stop-color="#eef3ff"/><stop offset="0.5" stop-color="${g.tint}" stop-opacity="0.55"/><stop offset="1" stop-color="#ffcf9e" stop-opacity="0.75"/></linearGradient>`);
  cold.push(`<path d="${outer}" fill="none" stroke="url(#${id}-rim)" stroke-width="${o.thumb ? 1 : 1.3}"/>`);
  // thick base reads deeper
  cold.push(`<ellipse cx="0" cy="${f(L - baseT * 0.6)}" rx="${f(rN * 0.96)}" ry="${f(Math.max(1.2, rN * 0.17))}" fill="${g.deep}" fill-opacity="0.45" stroke="${g.tint}" stroke-opacity="0.55" stroke-width="0.8"/>`);
  // the open mouth seen slightly from above
  if (!p.solid && r0 > 0.6 * s) cold.push(`<ellipse cx="0" cy="${f(side[0][1] + 0.5)}" rx="${f(r0)}" ry="${f(Math.max(1, r0 * 0.24))}" fill="none" stroke="#eef6f2" stroke-opacity="0.75" stroke-width="1"/>`);
  // window reflection follows the curvature, the furnace reflection on the other side is warm
  cold.push(`<path d="${band(side, -0.7, -0.52, 0.06, 0.93, cs)}" fill="#f2f6ff" fill-opacity="${o.thumb ? 0.55 : 0.62}"/>`);
  if (!o.thumb) cold.push(`<path d="${band(side, 0.56, 0.66, 0.2, 0.85, cs)}" fill="#ffb987" fill-opacity="0.22"/>`);
  parts.push(`<g opacity="${coldK.toFixed(2)}">${cold.join('')}</g>`);

  // ---- hot glass: emits its own light. The core (longest path through glass) is near white,
  // the surface skin cools first and goes deep red, the window still glints on it. ----
  if (hotK > 0) {
    const core = glowColor(T + 120)!, inside = glowColor(T + 30)!, mid = glowColor(T - 80)!, skin = glowColor(Math.max(520, T - 220))!;
    defs.push(`<radialGradient id="${id}-hot" cx="0.5" cy="0.6" r="0.72"><stop offset="0" stop-color="${core}"/><stop offset="0.5" stop-color="${inside}"/><stop offset="0.84" stop-color="${mid}"/><stop offset="1" stop-color="${skin}"/></radialGradient>`);
    defs.push(`<linearGradient id="${id}-hotrim" x1="0" x2="1" y1="0" y2="0.3"><stop offset="0" stop-color="#fff3dc" stop-opacity="0.9"/><stop offset="0.45" stop-color="${core}" stop-opacity="0.2"/><stop offset="1" stop-color="${core}" stop-opacity="0.5"/></linearGradient>`);
    const hotParts = [`<path d="${outer}" fill="url(#${id}-hot)"/>`];
    // thin hollow walls: looking through two walls at the centre is dimmer than along the wall at the edge
    if (inner) hotParts.push(`<path d="${inner}" fill="${skin}" fill-opacity="0.3"/>`);
    hotParts.push(`<path d="${outer}" fill="none" stroke="${skin}" stroke-opacity="0.75" stroke-width="${f(Math.max(1.2, wallPx * 1.2))}" clip-path="url(#${clip})"/>`);
    // a liquid surface reflects: a thin bright rim at grazing angles and one sharp glint of the window
    hotParts.push(`<path d="${outer}" fill="none" stroke="url(#${id}-hotrim)" stroke-width="${o.thumb ? 0.8 : 1.3}"/>`);
    if (!o.thumb) {
      hotParts.push(`<path d="${band(side, -0.74, -0.66, 0.18, 0.62, cs)}" fill="#fff8ec" fill-opacity="${(0.28 * hot).toFixed(2)}"/>`);
      const gi = Math.floor(side.length * (p.solid ? 0.42 : 0.55));
      const [gr, gy] = side[gi];
      hotParts.push(`<ellipse cx="${f(cs[gi] - gr * 0.5)}" cy="${f(gy - gr * 0.25)}" rx="${f(Math.max(1.5, gr * 0.1))}" ry="${f(Math.max(2.5, gr * 0.22))}" transform="rotate(18 ${f(cs[gi] - gr * 0.5)} ${f(gy - gr * 0.25)})" fill="#fffdf6" fill-opacity="${(0.85 * hot).toFixed(2)}"/>`);
    }
    parts.push(`<g opacity="${hotK.toFixed(2)}">${hotParts.join('')}</g>`);
  }

  if (o.cracked) {
    const r = rng(id);
    const lines: string[] = [];
    for (let k = 0; k < 5; k++) {
      const i = Math.floor(side.length * (0.35 + r() * 0.55));
      const sign = r() > 0.5 ? 1 : -1;
      let x = side[i][0] * sign * 0.98, y = side[i][1];
      let d = `M${f(x)} ${f(y)}`;
      const steps = 4 + Math.floor(r() * 4);
      for (let j = 0; j < steps; j++) {
        x += (-sign * (2 + r() * 6)) * (s / 6); y += (r() - 0.5) * 9 * (s / 6);
        d += `L${f(x)} ${f(y)}`;
      }
      lines.push(d);
    }
    parts.push(`<g clip-path="url(#${clip})" fill="none" stroke-linejoin="bevel">${lines.map((d) => `<path d="${d}" stroke="#000" stroke-opacity="0.55" stroke-width="2.2"/><path d="${d}" stroke="var(--c-crack, #f6f1ea)" stroke-width="1"/>`).join('')}</g>`);
  }

  return `<g class="glass-piece">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${parts.join('')}</g>`;
}

/** Whole <svg> fitted into a box. align 'base' stands the piece on the bottom edge. */
export function glassSvg(o: Omit<GlassOpts, 'scale'> & { width: number; height: number; pad?: number; align?: 'base' | 'center'; pipeRoom?: number; className?: string; label?: string }): string {
  const { rmax, length } = profileMetrics(o.profile);
  const pad = o.pad ?? 8;
  const top = o.pipeRoom ?? 0;
  const scale = Math.min((o.width - pad * 2) / (rmax * 2), (o.height - pad * 2 - top - (o.shelf ? 6 : 0)) / length);
  const L = length * scale;
  const y0 = o.align === 'center' ? (o.height - L) / 2 + top / 2 : o.height - pad - (o.shelf ? 6 : 0) - L;
  const g = glassGroup({ ...o, scale, pipe: o.pipe ? y0 + 2 : 0 });
  const a11y = o.label ? `role="img" aria-label="${o.label}"` : 'aria-hidden="true"';
  return `<svg class="${o.className ?? ''}" viewBox="0 0 ${o.width} ${o.height}" width="${o.width}" height="${o.height}" ${a11y} style="overflow:visible"><g transform="translate(${o.width / 2} ${f(y0)})">${g}</g></svg>`;
}
