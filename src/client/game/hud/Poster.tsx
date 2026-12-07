// The first screen, shown while the order, three.js and the workshop load (long on a first visit).
// It says at once what this is: the Glowblown sign and one line about the game over the workshop
// itself, out of focus; today's order already taped where the live scene will show it; and a gather
// of glass on the pipe end, at the place and size of the live drop, that grows and heats up with
// the real loading stages (hud/loading.ts), its gauge a dimension line of the drawing. When the
// first frames are out the workshop comes into focus under it and the screen dissolves; the
// order stays where it is (the HUD's own copy sits exactly beneath).

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { Order } from '../../../shared/sim';
import { BAKED, type Family } from '../../splash/baked';
import { Intro } from './Hud';
import { glowColor } from './kit';
import { LOAD_STAGES, loadProgress, loadStageIndex, subscribeLoad } from './loading';
import { seenTechniques } from '../input/persist';

/**
 * The live working shot (render/camera.ts shotFor), measured from the scene's own anchors at a
 * phone (aspect 0.46), a tablet (0.75) and desktops (1.33 to 1.78): the pipe's end and Sal as
 * shares of the screen, the drop's radius as a share of the shorter side. If the camera's shot
 * changes, measure again (world.anchor('tip' | 'sal' | 'glass') at those sizes).
 */
const SHOT = {
  tall: [
    { a: 0.46, tip: [0.339, 0.317], sal: [0.901, 0.541], r: 0.216 },
    { a: 0.75, tip: [0.398, 0.346], sal: [0.712, 0.545], r: 0.101 },
  ],
  wide: [
    { a: 1.33, tip: [0.385, 0.434], sal: [0.808, 0.565], r: 0.092 },
    { a: 1.6, tip: [0.394, 0.434], sal: [0.747, 0.565], r: 0.092 },
    { a: 1.78, tip: [0.408, 0.439], sal: [0.704, 0.561], r: 0.1 },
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

/** Gauge share to the gather: it starts as a small dull-red gob and ends a full, bright drop. */
const tempAt = (p: number) => 560 + 560 * p;

export function Poster({ order, leaving }: { order: Order | null; leaving: boolean }) {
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
    const ang = Math.atan2(tip1[1] - tip0[1], tip1[0] - tip0[0]);
    return {
      src: `/splash/workshop-${family}.webp`,
      img: { left: ox, top: oy, width: bake.w * scale, height: bake.h * scale },
      tip: live.tip,
      r: live.r,
      ang,
      desktop: matchMedia('(pointer: fine)').matches,
      wide: w / h >= 1,
    };
  }, []);
  const seen = useMemo(() => seenTechniques(), []);
  const stage = useSyncExternalStore(subscribeLoad, loadStageIndex);
  const label = LOAD_STAGES[stage]!.label;
  const steps = LOAD_STAGES.length - 1;

  // the gauge and the gather follow the clock between stage changes: CSS variables, no renders
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const paint = () => {
      raf = requestAnimationFrame(paint);
      const el = root.current;
      if (!el) return;
      const p = loadProgress(performance.now());
      el.style.setProperty('--p', p.toFixed(4));
      el.style.setProperty('--gather', glowColor(tempAt(p)) ?? '#5e1206');
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, []);

  const R = view.r;
  return (
    <div ref={root} className={`wk-poster wk-load${leaving ? ' is-leaving' : ''}${view.wide ? ' is-wide' : ''}`} role="status" aria-live="polite">
      <img className="wk-poster__frame wk-load__frame" src={view.src} alt="" style={view.img} decoding="async" />
      <div className="wk-load__veil" aria-hidden="true" />
      <header className="wk-load__brand">
        <img className="wk-load__logo" src="/brand/logo-color.svg" alt="Glowblown" width={190} height={31} />
        <p className="wk-load__line">Blow a glass ornament with one finger. Sal the salamander keeps your glass hot.</p>
      </header>
      {/* the gather on the pipe end, where the live drop will be */}
      <div
        className="wk-load__pipe"
        aria-hidden="true"
        style={{ left: view.tip.x, top: view.tip.y, ['--R' as string]: `${R.toFixed(1)}px`, transform: `rotate(${view.ang}rad)` }}
      >
        <span className="wk-load__rod" />
        <span className="wk-load__drop">
          <i />
        </span>
        <span className="wk-load__embers">
          <i />
          <i />
          <i />
        </span>
      </div>
      <div className="wk-load__gauge" style={{ left: view.tip.x + R * 0.9, top: view.tip.y + R * 1.25 }}>
        {/* a dimension line of the drawing: one tick per real stage, the heat runs along it */}
        <div className="wk-load__ruler" aria-hidden="true">
          <span className="wk-load__fill" />
          {Array.from({ length: steps + 1 }, (_, i) => (
            <span key={i} className={`wk-load__tick${i <= stage ? ' is-done' : ''}`} style={{ left: `${(i * 100) / steps}%` }} />
          ))}
        </div>
        <p className="wk-load__stage">
          <span>{label}</span>
          <span className="num">{Math.min(stage + 1, steps)} of {steps}</span>
        </p>
      </div>
      {order && <Intro order={order} seen={seen} desktop={view.desktop} leaving={false} />}
    </div>
  );
}
