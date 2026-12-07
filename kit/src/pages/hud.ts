// The workshop over the real 3D scene (a captured frame stands in for the live canvas).
// States: ?s=intro (the order before the first touch), work (default, blowing), danger
// (stiffening, too much pressure), cooling. Markup and CSS are the game's own (ui/workshop.ts,
// workshop.css).

import { bubble } from '../object/profiles';
import { day } from '../sample';
import { breathZone, heatCallout, introOrder, muteButton, pinnedOrder } from '../ui/workshop';

type S = 'intro' | 'work' | 'danger' | 'cooling';

export function render(root: HTMLElement, forced?: S) {
  const raw = new URLSearchParams(location.search).get('s');
  const s: S = forced ?? ((['intro', 'work', 'danger', 'cooling'] as const).includes(raw as S) ? (raw as S) : 'work');
  document.documentElement.style.setProperty('--heat', { intro: '0.85', work: '0.8', danger: '0.3', cooling: '0.05' }[s]);
  const draw = () => {
    const W = innerWidth, H = innerHeight;
    const wide = W >= 900 && W >= H;
    const frame = `/frames/${s === 'intro' ? 'workshop' : 'workshop-blown'}-${wide ? 'wide' : 'phone'}.jpg`;
    const top = Math.round(H * (wide ? 0.74 : 0.64));
    const yours = s === 'intro' ? undefined : bubble(s === 'danger' ? 5.6 : 4.2, 2.4);
    const stub = s === 'intro' ? 'hidden' : s === 'cooling' ? 'Cooling' : s === 'danger' ? 'hot' : 'paper';
    const sal = wide ? { x: W * 0.66, y: H * 0.52, r: H * 0.08 } : { x: W * 0.72, y: H * 0.42, r: W * 0.12 };
    root.innerHTML = `<main class="wk scene-host" aria-label="Workshop">
      <img class="wk-frame" src="${frame}" alt="">
      <div class="wk-hud is-${s === 'intro' ? 'play is-intro' : s === 'cooling' ? 'settling' : 'play'}${wide ? ' is-desk' : ''}">
        <header class="wk-top">${pinnedOrder(day, { yours, clock: s === 'intro' ? '0:00' : s === 'danger' ? '0:51' : '0:42', stub, wide })}${muteButton()}</header>
        ${s === 'intro' ? introOrder(day, wide) : ''}
        ${breathZone(s === 'danger' ? 0.93 : s === 'work' ? 0.52 : 0, s === 'danger' ? 'danger' : s === 'work' ? 'blowing' : 'idle', wide, top)}
        ${s === 'danger' ? heatCallout('Stiffening', 'reheat soon', sal) : ''}
        ${wide && s !== 'cooling' && s !== 'intro' ? `<span class="key wk-salkey" style="left:${Math.round(sal.x)}px;top:${Math.round(sal.y + sal.r * 0.9)}px" aria-hidden="true">F</span>` : ''}
      </div>
    </main>`;
  };
  draw();
  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = window.setTimeout(draw, 120); });
}
