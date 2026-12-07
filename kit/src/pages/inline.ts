// The post in the feed. No WebGL in the feed: the backdrop is a frame of the real 3D workshop
// rendered ahead (here the captured frames in /frames), with today's work order taped on it.
// The order's stub is the action: tap it to step into the workshop. Tap only, never captures scroll.

import { drawingSvg } from '../object/drawing';
import { attempt } from '../object/profiles';
import { day, me, today } from '../sample';
import { button, esc, field, letterhead, tape } from '../ui/components';

export function inlinePost(o: { w: number; h: number; id: string; played?: boolean }) {
  const tall = (o.w < 520 && o.h >= 440) || o.w < 400;
  const short = o.h < 360;
  const frame = `/frames/${o.played ? 'sill' : 'workshop'}-${tall || o.w < 360 ? 'phone' : 'wide'}.jpg`;
  // the gather sits right of centre in the wide frame, high in the phone frame
  const pos = tall ? (o.played ? '50% 20%' : '30% 14%') : o.played ? '20% 40%' : short ? '0% 30%' : '30% 30%';
  const dw = 56, dh = 72;
  const body = o.played
    ? `<div class="mark"><span class="mark__value">${Math.round(me.best.fit * 100)}<small>%</small></span><span class="mark__caption">fit to the order</span></div>
       <p class="wk-rsheet__note">Better than ${me.best.percentile}% of today's players</p>`
    : `<div class="field"><span class="field__label">Form</span><h2 class="order__name">${esc(day.name)}</h2></div>
       <div class="order__body post__row">${field('Glass', `${day.glass.name}, ${day.glass.line.toLowerCase()}`)}
         <figure class="order__drawing">${drawingSvg({ order: day.order, width: dw, height: dh, pad: 2 })}</figure></div>`;
  const yours = o.played ? `<figure class="order__drawing" style="position:absolute;right:14px;top:34px">${drawingSvg({ order: day.order, yours: attempt(today.form, me.best.fit, 5), width: dw, height: dh, pad: 2 })}</figure>` : '';
  return `<article class="post${tall ? ' post--tall' : ''}${short ? ' post--short' : ''}" style="width:${o.w}px;height:${o.h}px" aria-label="Glowblown, order No. ${today.number}">
    <img class="post__frame" src="${frame}" alt="" style="object-position:${pos}">
    <div class="post__sheet"><article class="paper order" style="--tilt:-1.2deg">
      ${tape('tl')}${tape('tr')}
      ${letterhead(today.number)}
      ${body}${yours}
      ${button(o.played ? 'Blow again' : 'Start blowing', { stub: true })}
    </article></div>
  </article>`;
}

export function render(root: HTMLElement) {
  const frames: Array<[number, number, boolean, string]> = [
    [640, 512, false, 'Desktop feed, tall post'],
    [640, 320, false, 'Desktop feed, regular post'],
    [360, 512, false, 'Phone, tall post'],
    [360, 512, true, 'Phone, after playing'],
    [288, 320, false, 'Narrowest, regular post'],
    [640, 512, true, 'Desktop, after playing'],
  ];
  root.innerHTML = `<main class="feed">
    <h1 class="visually-hidden">Feed post previews</h1>
    ${frames.map(([w, h, played, label], i) => `<figure class="feed__item"><figcaption class="t-note q3">${label}, <span class="num">${w} × ${h}</span></figcaption>${inlinePost({ w, h, id: `p${i}`, played })}</figure>`).join('')}
  </main>`;
}
