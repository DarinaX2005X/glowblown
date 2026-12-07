// The one end screen. The piece, cooled, stands on the windowsill in moonlight (the 3D scene; a
// captured frame here). Beside it the work order comes back, marked by the master: the drawing
// with your piece traced against the order, the fit written large, the boxes ticked by hand, the
// figures in a title block, and the stubs that say what next. ?s=cracked, ?s=first (apprentice).

import { attempt } from '../object/profiles';
import { day, me, today } from '../sample';
import { muteButton, resultSheet } from '../ui/workshop';

export function render(root: HTMLElement) {
  const raw = new URLSearchParams(location.search).get('s');
  const cracked = raw === 'cracked';
  const first = raw === 'first';
  document.documentElement.style.setProperty('--heat', '0');
  const draw = () => {
    const wide = innerWidth >= 900 && innerWidth >= innerHeight;
    const fit = cracked ? 0.74 : me.best.fit;
    const verdict = {
      remark: cracked ? 'Cracked as it cooled' : first ? 'Your first piece' : 'Whole and clear',
      fit,
      caption: cracked ? 'fit before it cracked' : 'fit to the order',
      yours: attempt(today.form, fit, 5),
      checks: [['Survived cooling', !cracked], ['Fit over 90%', !cracked && fit >= 0.9], [today.condition, !cracked]] as Array<[string, boolean]>,
      cells: first ? [] : ([['Your time', me.best.time], ['Master', today.master.time], ['Place', `No. ${me.best.rank}`], ['Streak', `${me.streak} days`]] as Array<[string, string]>),
      note: first ? '' : `Better than ${me.best.percentile}% of today's 214 glassblowers`,
      social: !first && !cracked,
    };
    root.innerHTML = `<main class="wk scene-host" aria-label="Your piece">
      <img class="wk-frame" src="/frames/sill-${wide ? 'wide' : 'phone'}.jpg" alt="">
      <div class="wk-hud is-done"><header class="wk-top"><span></span>${muteButton()}</header></div>
      ${resultSheet(day, verdict, wide)}
    </main>`;
  };
  draw();
  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(draw, 120); });
}
