// 2D silhouette of a piece from its quantized profile, for the inline view and cards.
// No WebGL: the inline view must load in under a second.
// Profile units (sim contract): length len·48/255 cm along the axis, radius r·12/255 cm.

import { PROFILE_SAMPLES, type QuantProfile } from '../../shared/sim/types';

export type ProfileStyle = { fill: string; stroke: string; lineWidth?: number };

const lenCm = (p: QuantProfile) => Math.max(0.5, (p.len * 48) / 255);
const radiusCm = (v: number | undefined) => ((v ?? 0) * 12) / 255;

/** Pixels per centimetre that fit every given profile in the canvas, so a piece and its target share one scale. */
export function profileScale(ctx: CanvasRenderingContext2D, profiles: QuantProfile[]): number {
  const { width, height } = ctx.canvas;
  const pad = Math.min(width, height) * 0.08;
  let maxR = 0.5;
  let maxLen = 0.5;
  for (const p of profiles) {
    maxLen = Math.max(maxLen, lenCm(p));
    for (const v of p.r) maxR = Math.max(maxR, radiusCm(v));
  }
  return Math.min((width / 2 - pad) / maxR, (height - pad * 2) / maxLen);
}

/** Draws the piece standing upright, pipe end at the top, centred in the canvas. Pass `scale` from `profileScale` to draw several profiles at one scale. */
export function drawProfile(ctx: CanvasRenderingContext2D, p: QuantProfile, style: ProfileStyle, scale = profileScale(ctx, [p])): void {
  const { width, height } = ctx.canvas;
  const cx = width / 2;
  const len = lenCm(p) * scale;
  const top = (height - len) / 2;
  const y = (i: number) => top + (i / (PROFILE_SAMPLES - 1)) * len;
  ctx.beginPath();
  for (let i = 0; i < PROFILE_SAMPLES; i++) {
    const x = cx + radiusCm(p.r[i]) * scale;
    if (i === 0) ctx.moveTo(x, y(i));
    else ctx.lineTo(x, y(i));
  }
  for (let i = PROFILE_SAMPLES - 1; i >= 0; i--) ctx.lineTo(cx - radiusCm(p.r[i]) * scale, y(i));
  ctx.closePath();
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.lineWidth = style.lineWidth ?? 2;
  ctx.strokeStyle = style.stroke;
  ctx.stroke();
}

/** Canvas sized for the device pixel ratio. */
export function fitCanvas(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  return canvas.getContext('2d');
}
