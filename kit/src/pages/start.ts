// Start of the expanded game: the order of the day as the subject, the gather waiting on its pipe.
// Same picture as the feed post, larger, so tapping Play feels like stepping into the post.

import { FORMS, FORM_NAMES, GLASS } from '../object/profiles';
import { salamanderSvg } from '../object/salamander';
import { sceneHtml } from '../object/scene';
import { stageSvg } from '../object/stage';
import { me, playersToday, today } from '../sample';
import { button, iconButton, streak } from '../ui/components';
import { icon } from '../ui/icons';

export function topBar(o: { title?: string; back?: boolean } = {}) {
  return `<header class="topbar">
    ${o.back ? iconButton('back', 'Back to the workshop') : '<img class="topbar__logo" src="/brand/logo-color.svg" alt="Glowblown">'}
    ${o.title ? `<h1 class="topbar__title t-title">${o.title}</h1>` : ''}
    <nav class="topbar__tools" aria-label="Game">${o.back ? '' : iconButton('shelf', 'Your shelf') + iconButton('board', "Today's leaderboard")}${iconButton('soundOn', 'Sound on')}</nav>
  </header>`;
}

export function render(root: HTMLElement) {
  const draw = () => {
    const W = innerWidth, H = innerHeight;
    const wide = W >= 900;
    const stageW = wide ? Math.min(W * 0.36, 520) : W;
    const stageH = wide ? H * 0.9 : Math.min(H * 0.46, 420);
    const g = GLASS[today.glass];
    root.innerHTML = `<main class="screen screen--start scene-host">
      ${sceneHtml({ id: 'st', rails: true, sparks: true, windowRight: wide })}
      ${topBar()}
      <div class="start__stage" style="width:${stageW}px;height:${stageH}px">
        ${stageSvg({ id: 'start', order: FORMS[today.form](), piece: FORMS.gather(), temp: 1070, width: stageW, height: stageH, tilt: wide ? -24 : -10, sag: 0.7, alive: true, crop: wide ? 0.12 : 0.22, pipeRoom: wide ? H * 0.1 : stageH * 0.12, label: `A drop of molten glass inside the outline of a ${FORM_NAMES[today.form].toLowerCase()}` })}
      </div>
      <div class="start__sal">${salamanderSvg({ id: 'st-sal', mood: 'watch', look: [-0.9, -0.5], size: wide ? 128 : 76 })}</div>
      <section class="start__order" aria-labelledby="order-name">
        <h2 id="order-name" class="start__name">${FORM_NAMES[today.form]}</h2>
        <ul class="start__facts">
          <li><i class="ticket__bead" style="background:${g.tint}"></i>${g.name} glass</li>
          <li>${icon.reheat()}${today.condition}</li>
        </ul>
        <p class="start__no t-label"><span>Order <b class="num">No. ${today.number}</b></span><span>${today.weekday}, ${today.date}</span></p>
        <div class="start__go">${button('Start blowing', { block: !wide })}<p class="t-note q3 start__count">${playersToday} people have blown this one today</p></div>
      </section>
      <section class="start__streak" aria-label="Your streak">${streak(me.streak, me.week, 'stw')}</section>
    </main>`;
  };
  draw();
  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(draw, 120); });
}
