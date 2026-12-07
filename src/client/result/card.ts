// The picture that goes with a comment, a challenge or a commission: the piece as it stands on the
// sill in the 3D workshop, and beside it the shop's label with the order and the fit. 1200 x 800
// (3:2, the size Reddit previews), JPEG well under the server's 600 KB.
//
// The 3D canvas does not keep its picture between frames, so the copy is taken inside a frame,
// right after the workshop has drawn it. When that copy comes out empty (no WebGL, a lost context)
// or the piece on the sill is not the one being posted, the piece is drawn from its profile with
// the kit's glass instead.

import { glassSvg } from '@kit/object/glass';
import type { GlassKey, Profile } from '@kit/object/profiles';

const W = 1200;
const H = 800;

export type CardText = {
  /** "Glowblown No. 5"; empty before the first numbered day. */
  number: string;
  title: string;
  fit: string;
  caption: string;
  by: string | null;
};

/** One frame of the workshop canvas, copied right after it is drawn. Null if it is blank. */
export function grabFrame(canvas: HTMLCanvasElement | null): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve) => {
    if (!canvas || canvas.width < 64 || canvas.height < 64) return resolve(null);
    // the workshop requested its frame first, so this callback runs after it has drawn
    requestAnimationFrame(() => {
      try {
        const copy = document.createElement('canvas');
        copy.width = canvas.width;
        copy.height = canvas.height;
        const ctx = copy.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(canvas, 0, 0);
        resolve(blank(ctx, copy.width, copy.height) ? null : copy);
      } catch {
        resolve(null);
      }
    });
  });
}

function blank(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const px = ctx.getImageData(Math.floor(w * 0.25), Math.floor(h * 0.25), Math.floor(w * 0.5), Math.floor(h * 0.5)).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 64) sum += (px[i] ?? 0) + (px[i + 1] ?? 0) + (px[i + 2] ?? 0);
  return sum / (px.length / 64) < 6;
}

/**
 * The part of the frame the piece stands in: the frame without the quiet zone the returned order
 * covers (the right third on a wide screen, the lower part on a phone), cut to 3:2.
 */
function pieceWindow(frame: HTMLCanvasElement, wide: boolean): [number, number, number, number] {
  const fw = frame.width;
  const fh = frame.height;
  const areaW = wide ? fw * 0.64 : fw;
  const areaH = wide ? fh : fh * 0.56;
  let w = areaW;
  let h = w / 1.5;
  if (h > areaH) {
    h = areaH;
    w = h * 1.5;
  }
  // a phone frame is narrow: widen the window by the height it can still take, centred on the piece
  const x = Math.max(0, (areaW - w) / 2);
  const y = Math.max(0, (areaH - h) / 2 + (wide ? 0 : fh * 0.02));
  return [x, y, w, h];
}

function svgImage(svg: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}`;
  });
}

/** The moonlit sill drawn flat, for a piece drawn from its profile. */
function paintSill(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#16100e';
  ctx.fillRect(0, 0, W, H);
  // the window: cold light from the upper left
  const moon = ctx.createRadialGradient(W * 0.3, H * 0.05, 20, W * 0.3, H * 0.2, W * 0.7);
  moon.addColorStop(0, 'rgba(143,180,255,0.42)');
  moon.addColorStop(1, 'rgba(143,180,255,0)');
  ctx.fillStyle = moon;
  ctx.fillRect(0, 0, W, H);
  // the furnace low on the right
  const fire = ctx.createRadialGradient(W * 1.02, H * 1.05, 10, W * 1.02, H * 1.05, W * 0.6);
  fire.addColorStop(0, 'rgba(255,122,48,0.34)');
  fire.addColorStop(1, 'rgba(255,122,48,0)');
  ctx.fillStyle = fire;
  ctx.fillRect(0, 0, W, H);
  // the sill
  const sill = ctx.createLinearGradient(0, H * 0.74, 0, H);
  sill.addColorStop(0, '#3b4459');
  sill.addColorStop(0.06, '#262a35');
  sill.addColorStop(1, '#120d0b');
  ctx.fillStyle = sill;
  ctx.fillRect(0, H * 0.74, W, H * 0.26);
}

function paper(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.shadowColor = 'rgba(5,3,2,0.8)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 14;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#d8c8aa');
  g.addColorStop(1, '#c0ad8d');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  // tape at the two top corners
  ctx.fillStyle = 'rgba(222,206,164,0.92)';
  for (const [tx, rot] of [
    [x + 6, -0.6],
    [x + w - 6, 0.6],
  ] as const) {
    ctx.save();
    ctx.translate(tx, y + 4);
    ctx.rotate(rot);
    ctx.fillRect(-42, -12, 84, 24);
    ctx.restore();
  }
}

function fonts(): Promise<unknown> {
  const f = document.fonts;
  if (!f) return Promise.resolve();
  return Promise.all([f.load('640 72px Shantell'), f.load('560 24px Bricolage'), f.load('700 22px Bricolage')]).catch(() => undefined);
}

/**
 * Builds the card. `frame` is a copy of the workshop with the piece on the sill (grabFrame) or null;
 * then `piece` is drawn from its profile.
 */
export async function makeCard(o: {
  frame: HTMLCanvasElement | null;
  wide: boolean;
  piece: Profile;
  glass: GlassKey;
  cracked: boolean;
  text: CardText;
}): Promise<string | null> {
  try {
    await fonts();
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const labelW = 400;
    if (o.frame) {
      const [sx, sy, sw, sh] = pieceWindow(o.frame, o.wide);
      // the piece sits a little left of centre, leaving the right side for the label
      ctx.drawImage(o.frame, sx, sy, sw, sh, -labelW * 0.32, 0, W + labelW * 0.32, H);
    } else {
      paintSill(ctx);
      const svg = glassSvg({ profile: o.piece, id: 'card', glass: o.glass, width: 460, height: 560, shelf: true, pad: 24, cracked: o.cracked });
      const img = await svgImage(svg);
      if (img) ctx.drawImage(img, 150, H * 0.76 - 560 + 24, 460, 560);
    }
    // the label leans in the quiet side, the way the order is taped up in the shop
    const t = o.text;
    const px = W - labelW - 56;
    const py = 150;
    const ph = 470;
    ctx.save();
    ctx.translate(px + labelW / 2, py + ph / 2);
    ctx.rotate(0.016);
    ctx.translate(-(px + labelW / 2), -(py + ph / 2));
    paper(ctx, px, py, labelW, ph);
    const ink = '#221814';
    const quiet = '#4a3b31';
    const left = px + 32;
    ctx.fillStyle = quiet;
    ctx.font = '520 22px Bricolage, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Glowblown hot shop', left, py + 52);
    if (t.number) {
      ctx.fillStyle = ink;
      ctx.font = '700 22px Bricolage, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(t.number, px + labelW - 32, py + 52);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = ink;
    ctx.fillRect(left, py + 66, labelW - 64, 2);
    ctx.font = '600 50px Shantell, sans-serif';
    wrap(ctx, t.title, left, py + 132, labelW - 64, 54, 2);
    ctx.font = '640 132px Shantell, sans-serif';
    ctx.fillText(t.fit, left - 4, py + 330);
    ctx.fillStyle = quiet;
    ctx.font = '560 26px Bricolage, sans-serif';
    ctx.fillText(t.caption, left, py + 374);
    if (t.by) {
      ctx.fillStyle = ink;
      ctx.font = '540 30px Shantell, sans-serif';
      ctx.fillText(`u/${t.by}`, left, py + 432);
    }
    ctx.restore();
    return out.toDataURL('image/jpeg', 0.86);
  } catch {
    return null;
  }
}

/** Writes text in at most `lines` lines; whatever does not fit goes on the last one. */
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number, lines: number): void {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > max && line && out.length < lines - 1) {
      out.push(line);
      line = w;
    } else line = next;
  }
  out.push(line);
  out.forEach((l, i) => ctx.fillText(l, x, y + i * lh, max));
}
