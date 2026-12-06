// The workshop HUD over the 3D scene. Here the 3D is stood in for by the painted hot shop
// and the SVG piece; in the game .hud__world holds the WebGL canvas and the HUD is unchanged.
// States: ?s=work (default), hint (first spin), danger (over-pressure, stiffening), cooling.

import { FORMS, blend, bubble } from '../object/profiles';
import { heatAmount, glowColor } from '../object/heat';
import { salamanderSvg } from '../object/salamander';
import { sceneHtml } from '../object/scene';
import { stageSvg } from '../object/stage';
import { today } from '../sample';
import { button, furnace, hintSwipe, iconButton, mouthpiece, ticket } from '../ui/components';

type S = 'work' | 'hint' | 'danger' | 'cooling';

export function render(root: HTMLElement) {
  const raw = new URLSearchParams(location.search).get('s');
  const s: S = (['work', 'hint', 'danger', 'cooling'] as const).includes(raw as S) ? (raw as S) : 'work';
  const temp = { work: 1000, hint: 1080, danger: 735, cooling: 520 }[s];
  const k = { work: 0.42, hint: 0.08, danger: 0.8, cooling: 0.97 }[s];
  const fit = { work: 0.63, hint: 0.18, danger: 0.81, cooling: 0.91 }[s];
  const fitSegs = { work: [0, 1], hint: [], danger: [0, 1, 2, 3, 6], cooling: [0, 1, 2, 3, 4, 5, 6, 7] }[s];
  document.documentElement.style.setProperty('--heat', heatAmount(temp).toFixed(2));
  document.documentElement.style.setProperty('--heat-color', glowColor(temp) ?? '#000');

  const draw = () => {
    const W = innerWidth, H = innerHeight;
    const wide = W >= 900;
    const stageW = wide ? Math.min(W * 0.5, 640) : W;
    const stageH = wide ? H * 0.86 : H * 0.68;
    // the piece in the hand: a gather, then a bubble that grows, then the order's shape
    const piece = s === 'hint' ? FORMS.gather() : s === 'cooling' ? blend(FORMS.gather(), FORMS[today.form](), k) : bubble(s === 'danger' ? 6.3 : 4.6, s === 'danger' ? 9 : 5);
    root.innerHTML = `<main class="screen screen--hud scene-host is-${s}" aria-label="Workshop">
      <div class="hud__world">
        ${sceneHtml({ id: 'hud', rails: true, sparks: s !== 'cooling' })}
        <div class="hud__stage" style="width:${stageW}px;height:${stageH}px">
          ${stageSvg({ id: 'hud', order: FORMS[today.form](), piece, temp, width: stageW, height: stageH, pipeRoom: stageH * 0.1, tilt: -6, sag: s === 'danger' ? 0.2 : 0.45, fitSegments: fitSegs, showTarget: s !== 'cooling', label: 'The piece on the blowpipe' })}
        </div>
      </div>
      <header class="hud__top">
        ${ticket({ form: today.form, glass: today.glass, id: 'hud-t', mini: true, fit })}
        <div class="clock" role="timer" aria-label="Time 0 minutes ${s === 'hint' ? 4 : 42} seconds"><span class="num">0:${s === 'hint' ? '04' : '42'}</span><small>par 1:04</small></div>
        <div class="hud__tools">${iconButton('soundOn', 'Sound on')}${iconButton('close', 'Leave the workshop')}</div>
      </header>
      ${s === 'hint' ? `<div class="hud__hint" style="top:${(stageH * 0.08).toFixed(0)}px">${hintSwipe(wide ? 220 : 170)}</div>` : ''}
      ${s === 'cooling' ? `<p class="hud__cooling t-title" aria-live="polite">Cooling</p>` : `
      <footer class="hud__controls">
        <div class="hud__furnace">
          <div class="hud__sal">${salamanderSvg({ id: 'hud-sal', mood: s === 'danger' ? 'worried' : 'watch', look: [0.7, -0.8], size: wide ? 92 : 70 })}</div>
          ${furnace(temp, false)}
          ${wide ? '<span class="key">R</span>' : ''}
        </div>
        <div class="hud__finish">${button('Finish', { kind: 'steel', small: true, disabled: s === 'hint' })}</div>
        <div class="hud__breath">
          ${mouthpiece(s === 'danger' ? 0.93 : s === 'work' ? 0.48 : 0, s === 'danger' ? 'danger' : s === 'work' ? 'blowing' : 'idle')}
          ${wide ? '<span class="key">Space</span>' : ''}
        </div>
      </footer>`}
    </main>`;
  };
  draw();
  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(draw, 120); });
}
