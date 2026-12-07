// 2D silhouette of a piece from its quantized profile, for the inline view and cards.
// No WebGL: the inline view must load in under a second.

import { RING_COUNT, type QuantProfile } from '../../shared/sim/types';

export type ProfileStyle = { fill: string; stroke: string; lineWidth?: number };

/** Draws the piece standing upright, ring 0 (pipe end) at the top, centred in the canvas. */
export function drawProfile(ctx: CanvasRenderingContext2D, p: QuantProfile, style: ProfileStyle): void {
  const { width, height } = ctx.canvas;
  const pad = Math.min(width, height) * 0.08;
  const cx = width / 2;
  const maxR = Math.max(1, ...p.r);
  const scaleX = (width / 2 - pad) / maxR;
  const step = (height - pad * 2) / (RING_COUNT - 1);
  const scale = Math.min(scaleX, step * 1.2);
  ctx.beginPath();
  for (let i = 0; i < RING_COUNT; i++) {
    const x = cx + (p.r[i] ?? 0) * scale;
    const y = pad + i * step;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = RING_COUNT - 1; i >= 0; i--) {
    ctx.lineTo(cx - (p.r[i] ?? 0) * scale, pad + i * step);
  }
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
