// The post in the feed. HTML and SVG only (no WebGL), tap only, never captures scroll.
// One image carries it: today's gather glowing on its pipe inside the ghost of the order.

import { glassSvg } from '../object/glass';
import { FORMS, FORM_NAMES, GLASS, attempt } from '../object/profiles';
import { salamanderSvg } from '../object/salamander';
import { sceneHtml } from '../object/scene';
import { stageSvg } from '../object/stage';
import { me, today } from '../sample';
import { button, pct } from '../ui/components';

export function inlinePost(o: { w: number; h: number; id: string; played?: boolean }) {
  const order = FORMS[today.form]();
  const narrowTall = o.w < 520 && o.h >= 440;
  const stageW = narrowTall ? o.w : Math.round(o.w * (o.w < 520 ? 0.46 : 0.5));
  const stageH = narrowTall ? Math.round(o.h * 0.56) : o.h;
  const yours = attempt(today.form, me.best.fit, 5);
  const stage = o.played
    ? glassSvg({ profile: yours, id: `${o.id}-mine`, width: stageW, height: Math.round(stageH * 0.86), shelf: true, pad: 14, label: `Your ${FORM_NAMES[today.form].toLowerCase()}` })
    : stageSvg({ id: `${o.id}-st`, order, piece: FORMS.gather(), temp: 1060, width: stageW, height: stageH, tilt: narrowTall ? -10 : -24, sag: 0.7, crop: 0.28, alive: true, label: `A drop of molten glass inside the outline of today's ${FORM_NAMES[today.form].toLowerCase()}` });
  const g = GLASS[today.glass];
  const text = o.played
    ? `<p class="post__score"><span class="num">${pct(me.best.fit)}</span><small>% fit</small></p>
       <p class="post__meta t-label">Better than ${me.best.percentile}% of today's players</p>`
    : `<h2 class="post__form">${FORM_NAMES[today.form]}</h2>
       <p class="post__meta t-label"><i class="ticket__bead" style="background:${g.tint}"></i>${g.name} glass</p>`;
  return `<article class="post${narrowTall ? ' post--tall' : ''}${o.played ? ' is-played' : ''}" style="width:${o.w}px;height:${o.h}px" aria-label="Glowblown, order No. ${today.number}">
    ${sceneHtml({ id: `${o.id}-sc`, rails: false, sparks: !o.played, window: false })}
    <div class="post__head"><img src="/brand/logo-color.svg" alt="Glowblown" class="post__logo"><span class="post__no t-note">No. ${today.number}, ${today.weekday}</span></div>
    <div class="post__stage" style="width:${stageW}px;height:${stageH}px">${stage}</div>
    ${o.w >= 360 ? `<div class="post__sal">${salamanderSvg({ id: `${o.id}-sal`, mood: o.played ? 'delighted' : 'watch', look: [-0.8, -0.4], size: o.h >= 440 ? 84 : 64 })}</div>` : ''}
    <div class="post__text">${text}</div>
    <div class="post__action">${button(o.played ? 'Blow again' : 'Start blowing', { block: true })}</div>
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
