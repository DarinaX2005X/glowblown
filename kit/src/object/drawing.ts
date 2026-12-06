// The work order drawing: a vessel drawn the way designers and archaeologists draw
// bodies of revolution. A dash-dot centre line (the blowpipe's axis), the outside on
// one half, the cut wall in solid on the other. Compare mode puts the player's piece
// on the left half and the order on the right, so any miss shows as asymmetry.

import type { Profile } from './profiles';

type Pt = [number, number];
const f = (n: number) => n.toFixed(2);

function curve(pts: Pt[]): string {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}
const line = (pts: Pt[]) => `M${f(pts[0][0])} ${f(pts[0][1])}${curve(pts)}`;

/** Right-half section of the wall (solid), dir = 1 right, -1 left. */
function section(p: Profile, s: number, dir: 1 | -1): string {
  const L = p.length * s;
  const outer: Pt[] = p.rings.map((r) => [dir * r.r * s, r.y * s]);
  if (p.solid) return `${line(outer)}L0 ${f(L)}L0 0Z`;
  const baseT = p.rings[p.rings.length - 1].t * s;
  const inner: Pt[] = p.rings.filter((r) => r.y * s < L - baseT).map((r) => [dir * Math.max(0.3, (r.r - r.t) * s), r.y * s]);
  inner.reverse();
  const last = inner[0];
  return `${line(outer)}L0 ${f(L)}L0 ${f(L - baseT)}L${f(last[0])} ${f(L - baseT)}${curve([[last[0], L - baseT], ...inner])}Z`;
}

function exterior(p: Profile, s: number, dir: 1 | -1): string {
  const pts: Pt[] = p.rings.map((r) => [dir * r.r * s, r.y * s]);
  const L = p.length * s;
  return `${line(pts)}L0 ${f(L)}`;
}

export interface DrawingOpts {
  order: Profile;
  yours?: Profile;
  width: number;
  height: number;
  pad?: number;
  theme?: 'paper' | 'dark';
  label?: string;
  className?: string;
}

export function drawingSvg(o: DrawingOpts): string {
  const pad = o.pad ?? 10;
  const ps = [o.order, ...(o.yours ? [o.yours] : [])];
  const rmax = Math.max(...ps.flatMap((p) => p.rings.map((r) => r.r)));
  const len = Math.max(...ps.map((p) => p.length));
  const s = Math.min((o.width - pad * 2) / (rmax * 2), (o.height - pad * 2) / len);
  const L = len * s;
  const ink = o.theme === 'dark' ? 'var(--c-text, #f4eee6)' : 'var(--c-ink, #221814)';
  const quiet = o.theme === 'dark' ? 'var(--c-text-quiet, #a0968b)' : 'var(--c-ink-quiet, #5e4c40)';
  const hot = 'var(--c-hot, #f4691b)';
  const ox = o.width / 2, oy = (o.height - L) / 2;
  const sw = o.width < 120 ? 1 : 1.4;
  const parts: string[] = [];
  parts.push(`<path d="M0 ${f(-pad * 0.6)}V${f(L + pad * 0.6)}" stroke="${quiet}" stroke-width="${sw * 0.7}" stroke-dasharray="${o.width < 120 ? '5 2 1 2' : '12 3 2 3'}" fill="none"/>`);
  if (!o.yours) {
    parts.push(`<path d="${section(o.order, s, 1)}" fill="${ink}"/>`);
    parts.push(`<path d="${exterior(o.order, s, -1)}" fill="none" stroke="${ink}" stroke-width="${sw}"/>`);
  } else {
    parts.push(`<path d="${section(o.order, s, 1)}" fill="${ink}" fill-opacity="0.9"/>`);
    parts.push(`<path d="${section(o.yours, s, -1)}" fill="${hot}"/>`);
    parts.push(`<path d="${exterior(o.order, s, -1)}" fill="none" stroke="${ink}" stroke-width="${sw}" stroke-dasharray="3 3"/>`);
  }
  const a11y = o.label ? `role="img" aria-label="${o.label}"` : 'aria-hidden="true"';
  return `<svg class="${o.className ?? ''}" viewBox="0 0 ${o.width} ${o.height}" width="${o.width}" height="${o.height}" ${a11y}><g transform="translate(${f(ox)} ${f(oy)})">${parts.join('')}</g></svg>`;
}

/** The order as a ghost in the workshop: where the glass should grow to. Lit segments fit. */
export function targetSvg(o: { order: Profile; width: number; height: number; pad?: number; fitSegments?: number[] }): string {
  const pad = o.pad ?? 10;
  const rmax = Math.max(...o.order.rings.map((r) => r.r));
  const s = Math.min((o.width - pad * 2) / (rmax * 2), (o.height - pad * 2) / o.order.length);
  const L = o.order.length * s;
  return `<svg viewBox="0 0 ${o.width} ${o.height}" width="${o.width}" height="${o.height}" aria-hidden="true" style="overflow:visible"><g transform="translate(${o.width / 2} ${f((o.height - L) / 2)})">${targetGroup(o.order, s, o.fitSegments)}</g></svg>`;
}

/** Ghost outline at a given scale, mouth at (0,0). Eight segments per side; fitted ones light up. */
export function targetGroup(order: Profile, s: number, fitSegments: number[] = []): string {
  const L = order.length * s;
  const right: Pt[] = order.rings.map((r) => [r.r * s, r.y * s]);
  const left: Pt[] = right.map(([x, y]) => [-x, y]);
  const fit = new Set(fitSegments);
  const seg = (pts: Pt[], a: number, b: number) => line(pts.slice(a, b + 1));
  const n = right.length;
  const chunks: string[] = [];
  for (let k = 0; k < 8; k++) {
    const a = Math.floor((k / 8) * (n - 1)), b = Math.floor(((k + 1) / 8) * (n - 1));
    const on = fit.has(k);
    for (const pts of [right, left]) {
      chunks.push(`<path d="${seg(pts, a, b)}" fill="none" stroke="${on ? 'var(--c-cold)' : 'var(--c-text)'}" stroke-opacity="${on ? 0.95 : 0.55}" stroke-width="${on ? 2 : 1.25}" stroke-dasharray="${on ? '' : '5 5'}" stroke-linecap="round"/>`);
    }
  }
  const baseY = f(L);
  chunks.push(`<path d="M${f(-right[n - 1][0])} ${baseY}H${f(right[n - 1][0])}" stroke="var(--c-text)" stroke-opacity="0.5" stroke-dasharray="5 5" stroke-width="1.25"/>`);
  return `<g class="target">${chunks.join('')}</g>`;
}
