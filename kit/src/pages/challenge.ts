// A Challenge post in the feed, made by a player from their result. Their piece stands on the sill
// (a frame of the real workshop) and glows and cools on a loop; beside it their note, written by
// hand on the shop's slip, with the same order to blow as its stub.

import { drawingSvg } from '../object/drawing';
import { attempt } from '../object/profiles';
import { challenge, day, me, today } from '../sample';
import { button, esc, letterhead, tag, tape } from '../ui/components';

function challengePost(o: { w: number; h: number; id: string; answered?: boolean }) {
  const tall = o.h >= 440;
  const narrow = o.w < 520;
  const frame = `/frames/sill-${narrow ? 'phone' : 'wide'}.jpg`;
  const pos = narrow ? '50% 18%' : '20% 40%';
  // where the piece stands in the frame, for its cooling glow
  const glow = narrow ? { l: 34, t: tall ? 8 : 2, w: 32 } : { l: 16, t: 26, w: 18 };
  const theirs = attempt(today.form, challenge.fit, 11);
  const mine = attempt(today.form, me.best.fit, 5);
  const better = me.best.fit >= challenge.fit;
  const body = o.answered
    ? `<h2 class="remark">${better ? 'You blew a better one' : 'Not better yet'}</h2>
       <div class="cpost__pair">
         <figure>${drawingSvg({ order: day.order, yours: theirs, width: 52, height: 66, pad: 2 })}<figcaption>${tag(`u/${challenge.from}`, { small: true, r: -2 })}<b class="num">${(challenge.fit * 100).toFixed(1)}%</b></figcaption></figure>
         <figure class="is-you">${drawingSvg({ order: day.order, yours: mine, width: 52, height: 66, pad: 2 })}<figcaption>${tag('You', { small: true, r: 1.5 })}<b class="num">${(me.best.fit * 100).toFixed(1)}%</b></figcaption></figure>
       </div>`
    : `<p class="cpost__from">${tag(`u/${challenge.from}`, { r: -2.5 })}</p>
       <h2 class="cpost__ask">Can you blow a better one?</h2>
       <p class="cpost__score"><span class="num">${(challenge.fit * 100).toFixed(1)}%</span> fit in <span class="num">${challenge.time}</span></p>`;
  return `<article class="cpost${narrow ? ' cpost--narrow' : ''}${tall ? ' cpost--tall' : ''}" style="width:${o.w}px;height:${o.h}px" aria-label="Challenge from u/${esc(challenge.from)}">
    <img class="post__frame" src="${frame}" alt="" style="object-position:${pos}">
    ${o.answered ? '' : `<span class="post__glow" aria-hidden="true" style="left:${glow.l}%;top:${glow.t}%;width:${glow.w}%;aspect-ratio:0.8"></span>`}
    <div class="post__sheet cpost__sheet"><article class="paper order" style="--tilt:1deg">
      ${tape('top')}
      ${letterhead(today.number)}
      ${body}
      ${button(o.answered ? 'Blow again' : `Blow a ${day.name.toLowerCase()}`, { stub: true })}
    </article></div>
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
}
