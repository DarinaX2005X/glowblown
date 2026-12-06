// The one end screen. The piece, cooled, stands on the windowsill in moonlight: the answer to
// the start screen's glowing drop. Then how close it came (shown, not only counted) and what next.

import { drawingSvg } from '../object/drawing';
import { glassSvg } from '../object/glass';
import { FORMS, FORM_NAMES, attempt } from '../object/profiles';
import { salamanderSvg } from '../object/salamander';
import { sceneHtml, windowSvg } from '../object/scene';
import { me, today } from '../sample';
import { beads, button, iconButton, pct } from '../ui/components';
import { icon } from '../ui/icons';

export function render(root: HTMLElement) {
  const cracked = new URLSearchParams(location.search).get('s') === 'cracked';
  const draw = () => {
    const W = innerWidth, H = innerHeight;
    const wide = W >= 900;
    const mine = attempt(today.form, cracked ? 0.74 : me.best.fit, 5);
    const pieceH = wide ? H * 0.62 : Math.min(H * 0.34, 300);
    const pieceW = wide ? W * 0.3 : W * 0.6;
    const fit = cracked ? 0.74 : me.best.fit;
    root.innerHTML = `<main class="screen screen--result scene-host${cracked ? ' is-cracked' : ''}" aria-labelledby="res-title">
      ${sceneHtml({ id: 'res', rails: false, furnace: false, sparks: false, window: false })}
      <header class="topbar">${iconButton('close', 'Back to the start')}<span></span>${iconButton('soundOn', 'Sound on')}</header>
      <div class="result__stage">
        <div class="result__window" aria-hidden="true">${windowSvg('res-w')}</div>
        <div class="result__piece">${glassSvg({ profile: mine, id: 'res-p', width: Math.round(pieceW), height: Math.round(pieceH), shelf: true, cracked, pad: 16, label: `Your ${FORM_NAMES[today.form].toLowerCase()}${cracked ? ', cracked' : ''}` })}</div>
        <div class="result__sill" aria-hidden="true"></div>
        <div class="result__sal">${salamanderSvg({ id: 'res-sal', mood: cracked ? 'sad' : 'delighted', size: wide ? 120 : 74 })}</div>
      </div>
      <section class="result__panel">
        <h1 id="res-title" class="visually-hidden">${cracked ? 'Your piece cracked' : 'Your piece'}</h1>
        <div class="result__fit">
          <div class="figure"><span class="figure__value">${pct(fit)}<small>%</small></span><span class="figure__caption">${cracked ? 'fit before it cracked' : 'fit to the order'}</span></div>
          <figure class="result__compare">${drawingSvg({ order: FORMS[today.form](), yours: mine, width: 70, height: 96, pad: 4, theme: 'dark', label: 'Your piece on the left, the order on the right' })}<figcaption class="t-note q3"><span>You</span><span>Order</span></figcaption></figure>
        </div>
        ${beads([['Survived cooling', !cracked], ['Fit over 90%', fit >= 0.9], [today.condition, me.best.reheats <= 2]])}
        <dl class="result__facts">
          <div><dt>Master's piece</dt><dd class="num">${pct(today.master.fit)}%</dd></div>
          <div><dt>Today</dt><dd>better than <span class="num">${me.best.percentile}%</span></dd></div>
          <div><dt>Streak</dt><dd><span class="num">${me.streak}</span> days</dd></div>
        </dl>
        <div class="result__actions">
          ${button('Blow again', { block: true })}
          <div class="result__social">${button('Challenge', { kind: 'steel', icon: icon.challenge(), block: true })}${button('Comment', { kind: 'steel', icon: icon.comment(), block: true })}</div>
        </div>
      </section>
    </main>`;
  };
  draw();
  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(draw, 120); });
}
