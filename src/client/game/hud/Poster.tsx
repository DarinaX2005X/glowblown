// While three.js and the workshop load, the screen already shows the workshop itself: a baked frame
// of the same 3D scene (the one the feed post stands on), placed so the pipe's end and Sal land
// where the live camera will put them, with the hot drop drawn on the pipe at its live size. When
// the scene's first frames are out the poster fades and nothing in the shot moves.

import { useMemo } from 'react';
import { createSession, type Order } from '../../../shared/sim';
import { BAKED, type Family } from '../../splash/baked';
import { esc, glassGroup } from './kit';
import { pieceProfile } from './readout';

/**
 * The live working shot (render/camera.ts shotFor), measured from the scene's own anchors at a
 * phone (aspect 0.46), a tablet (0.75) and desktops (1.33 to 1.78): the pipe's end and Sal as
 * shares of the screen, the drop's radius as a share of the shorter side. If the camera's shot
 * changes, measure again (world.anchor('tip' | 'sal' | 'glass') at those sizes).
 */
const SHOT = {
  tall: [
    { a: 0.46, tip: [0.353, 0.346], sal: [0.837, 0.534], r: 0.157 },
    { a: 0.75, tip: [0.398, 0.346], sal: [0.712, 0.545], r: 0.102 },
  ],
  wide: [
    { a: 1.33, tip: [0.385, 0.434], sal: [0.808, 0.565], r: 0.093 },
    { a: 1.6, tip: [0.394, 0.434], sal: [0.747, 0.565], r: 0.093 },
    { a: 1.78, tip: [0.399, 0.434], sal: [0.717, 0.565], r: 0.093 },
  ],
} as const;

type Pt = { x: number; y: number };

/** The live shot at this aspect, between the measured ones. */
function liveShot(w: number, h: number): { tip: Pt; sal: Pt; r: number } {
  const a = w / h;
  const list = a < 1 ? SHOT.tall : SHOT.wide;
  let i = 0;
  while (i < list.length - 2 && a > list[i + 1]!.a) i++;
  const p = list[i]!;
  const q = list[Math.min(i + 1, list.length - 1)]!;
  const k = q.a === p.a ? 0 : Math.max(0, Math.min(1, (a - p.a) / (q.a - p.a)));
  const mix = (u: number, v: number) => u + (v - u) * k;
  return {
    tip: { x: mix(p.tip[0], q.tip[0]) * w, y: mix(p.tip[1], q.tip[1]) * h },
    sal: { x: mix(p.sal[0], q.sal[0]) * w, y: mix(p.sal[1], q.sal[1]) * h },
    r: mix(p.r, q.r) * Math.min(w, h),
  };
}

function familyOf(w: number, h: number): Family {
  const a = w / h;
  return a >= 1.6 ? 'wide' : a >= 1 ? 'square' : 'tall';
}

export function Poster({ order, leaving }: { order: Order; leaving: boolean }) {
  const view = useMemo(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const family = familyOf(w, h);
    const bake = BAKED[family];
    const shop = bake.shop;
    const live = liveShot(w, h);
    const tip0 = shop.axis[0]!;
    const tip1 = shop.axis[1]!;
    // the frame is scaled so its pipe end and Sal stand as far apart as the live ones (at least
    // covering the screen's height), then slid so the pipe ends meet
    const dLive = Math.hypot(live.sal.x - live.tip.x, live.sal.y - live.tip.y);
    const dBake = Math.hypot(shop.sal.x - tip0[0], shop.sal.y - tip0[1]);
    const scale = Math.max(dLive / dBake, h / bake.h);
    const ox = Math.min(0, live.tip.x - tip0[0] * scale);
    const oy = Math.min(0, live.tip.y - tip0[1] * scale);
    const mouth = { x: tip0[0] * scale + ox, y: tip0[1] * scale + oy };
    // the drop lies along the pipe toward its free end, as large as the live one
    const ang = (Math.atan2(tip1[1] - tip0[1], tip1[0] - tip0[0]) * 180) / Math.PI - 90;
    const piece = pieceProfile(createSession(order));
    const kr = live.r / Math.max(0.5, ...piece.rings.map((r) => r.r));
    const drop = glassGroup({ profile: piece, id: 'poster', temp: 1080, scale: kr, pipe: 0, sag: -kr * 0.2 });
    const svg = `<svg class="wk-poster__drop" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(`A hot drop on the blowpipe, ready for ${order.title}`)}"><g transform="translate(${mouth.x.toFixed(1)} ${mouth.y.toFixed(1)}) rotate(${ang.toFixed(1)})">${drop}</g></svg>`;
    return {
      src: `/splash/workshop-${family}.webp`,
      img: { left: ox, top: oy, width: bake.w * scale, height: bake.h * scale },
      svg,
    };
  }, [order]);
  return (
    <div className={`wk-poster${leaving ? ' is-leaving' : ''}`}>
      <img className="wk-poster__frame" src={view.src} alt="" style={view.img} decoding="async" />
      <div className="wk-poster__stage" dangerouslySetInnerHTML={{ __html: view.svg }} />
    </div>
  );
}
