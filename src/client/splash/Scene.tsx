// The living part of the post: the baked workshop, the furnace breathing, Sal idling, and the
// piece drawn by the glass shader (or by the kit's SVG glass where WebGL is missing). One rAF loop
// at most 30 frames a second, stopped while the post is off screen or the tab is hidden.

import { useEffect, useMemo, useRef, useState } from 'react';
import { glassGroup } from '@kit/object/glass';
import { targetGroup } from '@kit/object/drawing';
import { GLASS } from '@kit/object/profiles';
import { createGlassRenderer, type GlassLook, type GlassRenderer } from './glass';
import type { Layout } from './layout';
import { SAL_FRAMES } from './baked';
import { blend, gather, reached, toKit, type Shape } from './profile';
import { beat, heatOf, still, type Loop } from './timeline';
import type { ColorKey, GlassId } from '../../shared/sim/types';
import { GLASS_INFO } from '../../shared/sim/types';

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function lookOf(glass: GlassId, stripes: { count: number; color: ColorKey } | null): GlassLook {
  const g = GLASS[GLASS_INFO[glass]?.color ?? 'clear'];
  return {
    tint: rgb(g.tint),
    deep: rgb(g.deep),
    body: g.body,
    stripes: stripes ? { count: stripes.count, color: rgb(GLASS[stripes.color].tint) } : null,
  };
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Local development only: ?at=<seconds> holds the loop at one moment, for screenshots. */
function heldAt(): number | null {
  if (typeof location === 'undefined' || location.hostname !== 'localhost') return null;
  const v = new URLSearchParams(location.search).get('at');
  return v === null ? null : Number(v) || 0;
}

type Props = {
  layout: Layout;
  /** The order's shape (the ghost and the loop's end). */
  target: Shape;
  /** The piece on show: the order on a loop, a challenger's piece, your own. */
  loop: Loop;
  piece: Shape;
  glass: GlassId;
  stripes: { count: number; color: ColorKey } | null;
};

export function Scene({ layout: L, target, loop, piece, glass, stripes }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glow = useRef<HTMLSpanElement>(null);
  const ghost = useRef<SVGGElement>(null);
  const [gl, setGl] = useState<'pending' | 'on' | 'off'>('pending');
  const [bgReady, setBgReady] = useState(false);

  // the ghost of the order at the piece's scale, mouth at the pipe end
  const angle = (Math.atan2(L.piece.axis.y, L.piece.axis.x) * 180) / Math.PI - 90;
  const kitTarget = useMemo(() => toKit(target), [target]);
  const ghostXf = `translate(${L.piece.mouth.x.toFixed(1)} ${L.piece.mouth.y.toFixed(1)}) rotate(${angle.toFixed(2)}) scale(${(L.piece.kr / L.piece.ka).toFixed(3)} 1)`;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const r: GlassRenderer | null = createGlassRenderer(el);
    if (!r) {
      setGl('off');
      return;
    }
    setGl('on');
    r.setLook(lookOf(glass, stripes));
    const st = L.stage;
    r.resize(st.w, st.h);
    // the workshop behind the glass, for refraction
    const img = new Image();
    let alive = true;
    img.onload = () => {
      if (!alive) return;
      const s = L.stage;
      r.setBackdrop(img, { originX: s.x, originY: s.y, scale: L.bg.scale, offsetX: L.bg.ox, offsetY: L.bg.oy, imgW: L.bg.imgW, imgH: L.bg.imgH });
      paint(performance.now());
    };
    img.src = L.bg.src;

    const held = heldAt();
    const reduced = reducedMotion() || held !== null;
    const work: Shape = { len: 0, r: new Float32Array(64), t: new Float32Array(64), solid: false };
    const from = gather();
    let litKey = '';
    const paint = (now: number) => {
      const b = held !== null ? beat(loop, held) : reduced ? still(loop) : beat(loop, now / 1000);
      const shape = loop === 'order' ? blend(from, piece, b.k, work) : piece;
      const s = L.stage;
      r.draw({
        shape,
        mouth: { x: L.piece.mouth.x - s.x, y: L.piece.mouth.y - s.y },
        axis: L.piece.axis,
        ka: L.piece.ka,
        kr: L.piece.kr,
        temp: b.temp,
        alpha: b.alpha,
        spin: b.spin,
        glint: b.glint,
      });
      if (glow.current) glow.current.style.opacity = (heatOf(b.temp) * b.alpha).toFixed(3);
      if (ghost.current) {
        const lit = loop === 'order' ? reached(shape, piece) : [];
        const key = `${lit.join(',')}`;
        if (key !== litKey) {
          litKey = key;
          ghost.current.innerHTML = targetGroup(kitTarget, L.piece.ka, lit);
        }
        ghost.current.style.opacity = b.ghost.toFixed(3);
      }
    };

    let raf = 0;
    let last = 0;
    let visible = true;
    const tick = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      if (now - last >= 32) {
        last = now;
        paint(now);
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (!raf && !reduced) raf = requestAnimationFrame(tick);
    };
    paint(performance.now());
    start();
    const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      if (visible) start();
    }) : null;
    io?.observe(el);
    const onVis = () => {
      if (!document.hidden) start();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      r.dispose();
    };
  }, [L, loop, piece, glass, stripes, kitTarget]);

  const centre = {
    x: L.piece.mouth.x + L.piece.axis.x * (piece.len * L.piece.ka) * 0.5,
    y: L.piece.mouth.y + L.piece.axis.y * (piece.len * L.piece.ka) * 0.5,
  };
  const glowR = Math.max(60, L.stage.w * 0.55);
  const salFrame = L.sal ? { width: L.sal.w, height: L.sal.h } : null;

  return (
    <>
      <img
        className={`sp-frame${bgReady ? ' is-ready' : ''}`}
        src={L.bg.src}
        alt=""
        decoding="async"
        onLoad={() => setBgReady(true)}
        style={{ width: L.bg.imgW * L.bg.scale, height: L.bg.imgH * L.bg.scale, transform: `translate(${L.bg.ox}px, ${L.bg.oy}px)` }}
      />
      {L.furnace && (
        <span className="sp-furnace" aria-hidden="true" style={{ left: L.furnace.x, top: L.furnace.y, width: L.furnace.r * 3, height: L.furnace.r * 3 }} />
      )}
      {L.sal && salFrame && (
        <span
          className="sp-sal"
          aria-hidden="true"
          style={{
            left: L.sal.x,
            top: L.sal.y,
            width: L.sal.w,
            height: L.sal.h,
            // his frames come after the backdrop: the first paint waits for nothing but the shop
            backgroundImage: bgReady ? `url(${L.sal.src})` : undefined,
            backgroundSize: `${SAL_FRAMES * 100}% 100%`,
            ['--sal-end' as string]: `-${(SAL_FRAMES - 1) * L.sal.w}px`,
          }}
        />
      )}
      {loop !== 'kept' && (
        <span ref={glow} className="sp-glow" aria-hidden="true" style={{ left: centre.x, top: centre.y, width: glowR * 2, height: glowR * 2 }} />
      )}
      <svg className="sp-ghost" aria-hidden="true" width={L.w} height={L.h} viewBox={`0 0 ${L.w} ${L.h}`}>
        {loop === 'order' && <g transform={ghostXf}><g ref={ghost} /></g>}
        {gl === 'off' && (
          <g
            transform={`translate(${L.piece.mouth.x.toFixed(1)} ${L.piece.mouth.y.toFixed(1)}) rotate(${angle.toFixed(2)})`}
            dangerouslySetInnerHTML={{ __html: glassGroup({ profile: toKit(piece), id: 'sp-piece', scale: L.piece.kr, glass: GLASS_INFO[glass]?.color ?? 'clear', temp: 20, shelf: loop !== 'order' }) }}
          />
        )}
      </svg>
      <canvas
        ref={canvas}
        className="sp-glass"
        aria-hidden="true"
        style={{ left: L.stage.x, top: L.stage.y, width: L.stage.w, height: L.stage.h, display: gl === 'off' ? 'none' : undefined }}
      />
    </>
  );
}
