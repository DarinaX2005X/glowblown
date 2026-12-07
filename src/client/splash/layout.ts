// Where everything stands in a feed post of a given size. The backdrop is a baked frame of the 3D
// workshop; the piece, Sal, the furnace light and the papers are placed over it in the frame's own
// coordinates, so the post reads as one shot of the shop at any size from 288 x 320 to 880 x 512.
//
// shop: the start. The drop on the pipe (blown into the order on a loop), Sal on his bench, the
//       work order taped on the floor below the pipe, the customer's note beside Sal when there is room.
// sill: after a piece exists (yours, or a challenger's). The piece stands on the windowsill,
//       the returned order hangs on the bricks beside it.

import { BAKED, type Family } from './baked';

export type Mode = 'shop' | 'sill';
export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };

export type Layout = {
  family: Family;
  mode: Mode;
  w: number;
  h: number;
  /** Backdrop: image px * scale + offset = post px. */
  bg: { src: string; imgW: number; imgH: number; scale: number; ox: number; oy: number };
  /** The piece: its mouth, the axis toward its free end, px per cm along and across. */
  piece: { mouth: Pt; axis: Pt; ka: number; kr: number };
  /** Room the piece may take (post px), the GL canvas covers it. */
  stage: Rect;
  sal: (Rect & { src: string }) | null;
  furnace: (Pt & { r: number }) | null;
  /** The paper: its box in post px (the paper sets its own height inside it, from the bottom). */
  sheet: Rect;
  /** The customer's note slip, when there is room for one. */
  note: Rect | null;
  /** The order's paper runs across the foot of the post (a narrow post), under Sal and the drop. */
  across: boolean;
  /** How much the paper can hold: xs only the name and the stub, s adds the glass, m adds the drawing and signs. */
  density: 'xs' | 's' | 'm';
};

/** Size of the piece in cm: the largest shape it takes in the loop (order or gather). */
export type PieceSize = { len: number; r: number };

export function familyOf(w: number, h: number): Family {
  const a = w / h;
  if (a >= 1.6) return 'wide';
  // a square post stacks the scene over the order like a tall one: it takes the tall frame
  if (a >= 1.1) return 'square';
  return 'tall';
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The shop as the feed post frames it: its own frame where the bake has one, else the game's shot. */
function postShop(family: Family) {
  const bake = BAKED[family];
  return 'post' in bake ? bake.post : bake.shop;
}

/** The backdrop of the shop for a post of this family (asked for before the post mounts). */
export function shopBackdrop(family: Family): string {
  return 'post' in BAKED[family] ? `/splash/workshop-post-${family}.webp` : `/splash/workshop-${family}.webp`;
}

/** Scale and offset so the image covers the post and `focus` lands as close as possible to `want`. */
function place(imgW: number, imgH: number, w: number, h: number, focus: Pt, want: Pt, zoom = 1) {
  const scale = Math.max(w / imgW, h / imgH) * zoom;
  const ox = clamp(want.x - focus.x * scale, w - imgW * scale, 0);
  const oy = clamp(want.y - focus.y * scale, h - imgH * scale, 0);
  return { scale, ox, oy };
}

/** What the paper can hold in its box: never more than the post's height allows. */
function densityFor(sheet: Rect, cap: Layout['density']): Layout['density'] {
  const fits: Layout['density'] = sheet.h >= 200 && sheet.w >= 210 ? 'm' : sheet.h >= 150 ? 's' : 'xs';
  const order = ['xs', 's', 'm'] as const;
  return order[Math.min(order.indexOf(fits), order.indexOf(cap))] ?? 'xs';
}

/** Height the order's paper takes (letterhead, name, glass, signs, stub, the count's tape above). */
function paperFor(across: boolean, density: Layout['density']): number {
  if (across) return density === 'm' ? 236 : density === 's' ? 196 : 158;
  return density === 'm' ? 200 : density === 's' ? 158 : 124;
}

const intersects =(a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * `paperH`: the order's paper as the post measured it (its height from the bottom of its box to the
 * top of its tape), so the scene above it is placed by the real paper. Without it an estimate is
 * used; the paper's contents (density) never depend on it, so measuring settles in one pass.
 */
export function layout(w: number, h: number, mode: Mode, size: PieceSize, paperH?: number): Layout {
  const family = familyOf(w, h);
  const bake = BAKED[family];
  const pad = w < 360 ? 10 : 14;
  const density: Layout['density'] = h < 360 ? (w < 360 ? 'xs' : 's') : 'm';

  if (mode === 'shop') {
    const shop = postShop(family);
    const tip0 = { x: shop.axis[0][0], y: shop.axis[0][1] };
    const sb = shop.salBox;
    const s0 = Math.max(w / bake.w, h / bake.h);
    let scale: number;
    let ox: number;
    let oy: number;
    // the camera comes closer than the game's working shot: the pipe end on the left third,
    // Sal whole at the right edge, the drop as large as that allows
    {
      const want = { x: w * (family === 'wide' ? 0.4 : 0.38), y: h * (family === 'wide' ? 0.4 : 0.37) };
      const span = sb.x + sb.w - tip0.x;
      const zoom = clamp((w - pad - want.x) / span / s0, 1, 1.6);
      ({ scale, ox, oy } = place(bake.w, bake.h, w, h, tip0, want, zoom));
    }
    // a narrow post has no room beside the pipe: the order runs across the foot there
    // (a short post keeps the order beside the pipe a little longer: across, it would take the height)
    const across = family === 'tall' || tip0.x * scale + ox - pad - 4 < (h < 400 ? 170 : 200);
    const estimate = paperFor(across, density);
    const paperNeed = Math.max(110, Math.min(h * 0.62, paperH ?? estimate));
    if (across) {
      // Sal is the face of a narrow post: he sits under the drop, his box near a third of the post high,
      // whole on the bench, his feet a little behind the top edge of the order across the foot
      const paperTop = h - pad - paperNeed;
      const down = sb.y + sb.h * 0.9 - tip0.y;
      const span = sb.x + sb.w - tip0.x;
      const s = Math.max(s0, Math.min((0.3 * h) / sb.h, (w - pad * 2) / span, (paperTop - pad - h * 0.1) / down));
      const tipX = Math.max(pad + 8, (w - span * s) / 2);
      const tipY = paperTop - down * s;
      const sx = clamp(tipX - tip0.x * s, w - bake.w * s, 0);
      const sy = clamp(tipY - tip0.y * s, h - bake.h * s, 0);
      // a short wide post has no height for both: there the drop keeps its place and Sal looks
      // over the paper's edge
      if (tip0.y * s + sy >= pad + h * 0.06) {
        scale = s;
        ox = sx;
        oy = sy;
      }
    }
    const P = (x: number, y: number): Pt => ({ x: x * scale + ox, y: y * scale + oy });
    const mouth = P(tip0.x, tip0.y);
    const a1 = P(shop.axis[1][0], shop.axis[1][1]);
    const dx = a1.x - mouth.x;
    const dy = a1.y - mouth.y;
    const dl = Math.hypot(dx, dy) || 1;
    const axis = { x: dx / dl, y: dy / dl };
    let ka = dl / 5;
    let kr = shop.rad[0] * scale;
    const sal = shop.sal;
    const salC = P(sal.x, sal.y);
    const salR = sal.r * scale;
    // his box from the baked 3D bounds, a little inside them (the bounds of a posed body are loose)
    const salBox: Rect = { x: sb.x * scale + ox + sb.w * scale * 0.06, y: sb.y * scale + oy + sb.h * scale * 0.08, w: sb.w * scale * 0.88, h: sb.h * scale * 0.86 };
    // the piece keeps clear of Sal and of the frame; on a narrow post also of the paper across the foot
    const maxD = across ? Math.min(h * 0.4, 2 * (h - pad - paperNeed - 8 - mouth.y)) : Math.min(h * 0.52, 2 * (mouth.y - pad), 2 * (h - pad - mouth.y));
    let f = clamp(maxD / (size.r * 2 * kr), 0.3, 1);
    const pieceBox = (k: number): Rect => {
      const L = size.len * ka * k;
      const R = size.r * kr * k;
      const end = { x: mouth.x + axis.x * L, y: mouth.y + axis.y * L };
      return { x: Math.min(mouth.x, end.x) - R * 0.2, y: Math.min(mouth.y, end.y) - R, w: Math.abs(end.x - mouth.x) + R * 0.4, h: Math.abs(end.y - mouth.y) + R * 2 };
    };
    const floor = across ? h - pad - paperNeed - 8 : h - pad;
    // beside the pipe the order's paper starts just under it; the piece keeps off its corner
    const paperTop = Math.min(h - paperNeed - pad, mouth.y + shop.rad[0] * scale * 1.3 + 20);
    const paperBox: Rect | null = across ? null : { x: pad, y: paperTop, w: clamp(mouth.x - pad - 4, h < 400 ? 170 : 214, Math.max(300, w * 0.26)), h: h - paperTop };
    // the glass is the subject and is never shrunk for the paper: the order lies nearer the camera
    // and may cover a corner of the glass by the pipe, which only puts the two at their depths
    const blocked = (b: Rect) => intersects(b, salBox) || b.x + b.w > w - pad || b.y + b.h > floor || b.y < pad;
    while (f > 0.3 && blocked(pieceBox(f))) f -= 0.03;
    ka *= f;
    kr *= f;
    const box = pieceBox(1);
    const margin = 24;
    const stage: Rect = { x: Math.floor(box.x - margin), y: Math.floor(box.y - margin), w: Math.ceil(box.w + margin * 2), h: Math.ceil(box.h + margin * 2) };
    const pieceBottom = box.y + box.h;
    // the order lies on the floor under the pipe, left of the glass; on a narrow post across the foot
    const sheet: Rect = across
      ? { x: pad, y: h - paperNeed - pad, w: w - pad * 2, h: 0 }
      : { x: pad, y: paperTop, w: paperBox?.w ?? 214, h: 0 };
    sheet.h = h - pad - sheet.y;
    const clip = shop.clip;
    const salRect = { x: clip.x * scale + ox, y: clip.y * scale + oy, w: clip.width * scale, h: clip.height * scale, src: `/splash/sal-${family}.webp` };
    // the note: on the floor in front of Sal's bench, if a slip fits there
    let note: Rect | null = null;
    if (!across && density === 'm') {
      const nx = Math.max(sheet.x + sheet.w + 16, salC.x - salR * 2.2);
      const ny = Math.max(salC.y + salR * 1.05, pieceBottom + 8);
      const nr: Rect = { x: nx, y: ny, w: Math.min(Math.max(300, w * 0.24), w - pad - nx), h: h - pad - ny };
      if (nr.w >= 210 && nr.h >= 104) note = nr;
    }
    const m = shop.mouth;
    return {
      family,
      mode,
      w,
      h,
      bg: { src: shopBackdrop(family), imgW: bake.w, imgH: bake.h, scale, ox, oy },
      piece: { mouth, axis, ka, kr },
      stage,
      sal: salRect,
      furnace: { ...P(m.x, m.y), r: m.r * scale },
      sheet,
      note,
      across,
      // what the paper holds is decided by the estimate, never by the measured paper
      density: densityFor(across ? { ...sheet, h: estimate } : sheet, density),
    };
  }

  // ---- the sill
  const sill = bake.sill;
  const base0 = { x: (sill.mouth[0] + sill.base[0]) / 2, y: sill.base[1] };
  // too narrow for the order beside the piece: it hangs across the foot under the sill
  const below = family === 'tall' || w < 460;
  // across the foot the sill stands just over the paper as measured (it is taller on a small post)
  const paperNeed = below && paperH !== undefined ? Math.min(h * 0.66, paperH) : null;
  const sillY = paperNeed === null ? h * 0.4 : Math.min(h * 0.4, h - pad - paperNeed - 12);
  const want = below ? { x: w * 0.5, y: sillY } : { x: w * (family === 'wide' ? 0.27 : 0.26), y: h * 0.62 };
  const { scale, ox, oy } = place(bake.w, bake.h, w, h, base0, want);
  const base = { x: base0.x * scale + ox, y: base0.y * scale + oy };
  let kr = sill.kr * scale;
  let ka = sill.ka * scale;
  const maxH = below ? Math.min(h * 0.36, base.y - pad) : Math.min(h * 0.5, base.y - pad);
  const maxW = below ? w * 0.6 : w * 0.38;
  // the piece is the subject here: a small one is brought closer, a large one kept in frame
  const f = Math.min(1.7, maxH / (size.len * ka), maxW / (size.r * 2 * kr));
  ka *= f;
  kr *= f;
  const L = size.len * ka;
  const R = size.r * kr;
  const mouth = { x: base.x, y: base.y - L };
  const margin = 24;
  const stage: Rect = { x: Math.floor(base.x - R - margin), y: Math.floor(mouth.y - margin), w: Math.ceil(R * 2 + margin * 2), h: Math.ceil(L + margin * 2) };
  let sheet: Rect;
  // what the paper holds is decided by the estimate, never by the measured paper
  let fitsSheet: Rect;
  if (below) {
    const guess = Math.min(h - 124 - pad, base0.y * scale + oy + 18);
    fitsSheet = { x: pad, y: guess, w: w - pad * 2, h: h - pad - guess };
    const top = paperNeed === null ? guess : h - pad - paperNeed;
    sheet = { x: pad, y: top, w: w - pad * 2, h: h - pad - top };
  } else {
    const left = Math.max(base.x + R + 24, w * 0.46);
    const sw = Math.min(Math.max(340, w * 0.26), w - pad - left);
    sheet = { x: w - pad - sw, y: pad, w: sw, h: h - pad * 2 };
    fitsSheet = sheet;
  }
  return {
    family,
    mode,
    w,
    h,
    bg: { src: `/splash/sill-${family}.webp`, imgW: bake.w, imgH: bake.h, scale, ox, oy },
    piece: { mouth, axis: { x: 0, y: 1 }, ka, kr },
    stage,
    sal: null,
    furnace: null,
    sheet,
    note: null,
    across: below,
    density: densityFor(fitsSheet, density),
  };
}
