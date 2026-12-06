// A Challenge post in the feed, made by a player from their result. Their piece glows and cools
// on a loop, standing where the furnace light falls; one tap opens the same order.

import { glassSvg } from '../object/glass';
import { FORM_NAMES, attempt } from '../object/profiles';
import { sceneHtml } from '../object/scene';
import { challenge, me, today } from '../sample';
import { avatar, button, esc, pct, ticket } from '../ui/components';

function challengePost(o: { w: number; h: number; id: string; answered?: boolean }) {
  const theirs = attempt(today.form, challenge.fit, 11);
  const mine = attempt(today.form, me.best.fit, 5);
  const tall = o.h >= 440;
  const narrow = o.w < 520;
  const pw = narrow ? (tall ? Math.round(o.w * 0.5) : Math.round(o.w * 0.42)) : Math.round(o.w * 0.34);
  const ph = tall ? Math.round(o.h * (narrow ? 0.5 : 0.7)) : Math.round(o.h * 0.62);
  const cooling = (id: string, p: typeof theirs) => `<div class="cooling-loop">${glassSvg({ profile: p, id: `${id}-c`, width: pw, height: ph, shelf: true, pad: 10 })}<div class="cooling-loop__hot">${glassSvg({ profile: p, id: `${id}-h`, temp: 1060, width: pw, height: ph, shelf: true, pad: 10 })}</div></div>`;
  const pieces = o.answered
    ? `<div class="cpost__pair">
        <figure>${glassSvg({ profile: theirs, id: `${o.id}-t`, width: Math.round(pw * 0.8), height: ph, shelf: true, pad: 8 })}<figcaption><span class="t-note q2">u/${esc(challenge.from)}</span><b class="num">${(challenge.fit * 100).toFixed(1)}%</b></figcaption></figure>
        <figure class="is-you">${glassSvg({ profile: mine, id: `${o.id}-m`, width: Math.round(pw * 0.8), height: ph, shelf: true, pad: 8 })}<figcaption><span class="t-note q2">You</span><b class="num">${(me.best.fit * 100).toFixed(1)}%</b></figcaption></figure>
      </div>`
    : cooling(o.id, theirs);
  return `<article class="cpost${narrow ? ' cpost--narrow' : ''}${tall ? ' cpost--tall' : ''}${o.answered ? ' is-answered' : ''}" style="width:${o.w}px;height:${o.h}px" aria-label="Challenge from u/${esc(challenge.from)}">
    ${sceneHtml({ id: `${o.id}-sc`, rails: false, sparks: false, window: false })}
    <div class="cpost__piece">${pieces}</div>
    <div class="cpost__text">
      <p class="cpost__who">${avatar(challenge.from, '#7fd8b8')}<span class="t-label">u/${esc(challenge.from)}</span></p>
      <h2 class="cpost__ask">${o.answered ? (me.best.fit >= challenge.fit ? 'You blew a better one' : 'Not better yet') : 'Can you blow a better one?'}</h2>
      ${o.answered ? '' : `<p class="cpost__score"><span class="num">${(challenge.fit * 100).toFixed(1)}</span><small>% fit in <span class="num">${challenge.time}</span></small></p>`}
      ${tall || !narrow ? ticket({ form: today.form, glass: today.glass, id: `${o.id}-tk`, mini: true }) : ''}
    </div>
    <div class="cpost__action">${button(o.answered ? 'Blow again' : `Blow a ${FORM_NAMES[today.form].toLowerCase()}`, { block: true })}</div>
  </article>`;
}

export function render(root: HTMLElement) {
  const frames: Array<[number, number, boolean, string]> = [
    [640, 512, false, 'Desktop feed'],
    [360, 512, false, 'Phone'],
    [640, 320, false, 'Desktop, regular height'],
    [360, 512, true, 'Phone, after answering'],
  ];
  root.innerHTML = `<main class="feed"><h1 class="visually-hidden">Challenge post previews</h1>${frames.map(([w, h, a, l], i) => `<figure class="feed__item"><figcaption class="t-note q3">${l}, <span class="num">${w} × ${h}</span></figcaption>${challengePost({ w, h, id: `c${i}`, answered: a })}</figure>`).join('')}</main>`;
  void pct;
}
