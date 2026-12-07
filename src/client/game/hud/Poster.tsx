// While three.js and the workshop load, the screen already shows the product's picture: the hot
// drop on its pipe inside the ghost of today's order, in the painted hot shop, the same image the
// post in the feed showed. The 3D scene takes its place when it is ready.

import { useMemo } from 'react';
import { createSession, type Order } from '../../../shared/sim';
import { esc, sceneHtml, stageSvg } from './kit';
import { orderProfile, pieceProfile } from './readout';

export function Poster({ order, leaving }: { order: Order; leaving: boolean }) {
  const html = useMemo(() => {
    const w = Math.min(window.innerWidth, 640);
    const h = Math.round(window.innerHeight * (window.innerWidth > window.innerHeight ? 0.86 : 0.62));
    const stage = stageSvg({
      id: 'poster',
      order: orderProfile(order),
      // the very gather the 3D drop starts from, so nothing jumps when the workshop takes over
      piece: pieceProfile(createSession(order)),
      temp: 1080,
      width: w,
      height: h,
      tilt: -24,
      sag: 0.35,
      crop: 0.1,
      alive: true,
      label: esc(`A hot drop on the blowpipe inside the outline of the order, ${order.title}`),
    });
    return `${sceneHtml({ id: 'poster', rails: true, sparks: true })}<div class="wk-poster__stage">${stage}</div>`;
  }, [order]);
  return <div className={`wk-poster${leaving ? ' is-leaving' : ''}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
