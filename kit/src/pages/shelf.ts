// The player's shelf: every day's best piece stands where it was made, a week to a plank.
// A missed day leaves only the ring on the plank. The chosen piece is lit and opened beside.

import { drawingSvg, targetSvg } from '../object/drawing';
import { glassSvg } from '../object/glass';
import { FORMS, FORM_NAMES, GLASS, attempt, type FormKey, type GlassKey } from '../object/profiles';
import { me, today } from '../sample';
import { iconButton, pct } from '../ui/components';

type Day = { day: string; state: 'done' | 'missed' | 'today' | 'future'; form?: FormKey; glass?: GlassKey; fit?: number; date?: string; no?: number };

const weeks: Array<{ label: string; days: Day[] }> = [
  { label: 'This week', days: me.week },
  { label: 'November 30 to December 6', days: me.lastWeek.map((d, i) => ({ ...d, date: `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}, ${['Nov 30', 'Dec 1', 'Dec 2', 'Dec 3', 'Dec 4', 'Dec 5', 'Dec 6'][i]}` })) },
];

export function render(root: HTMLElement) {
  const sel = { w: 1, d: 6 };
  const draw = () => {
    const W = innerWidth;
    const wide = W >= 900;
    const chosen = weeks[sel.w].days[sel.d];
    const p = attempt(chosen.form!, chosen.fit!, sel.d + 1);
    const g = GLASS[chosen.glass!];
    root.innerHTML = `<main class="screen screen--shelf" aria-labelledby="shelf-title">
      <div class="shelf__wall" aria-hidden="true"></div>
      <header class="topbar">${iconButton('back', 'Back')}<h1 id="shelf-title" class="topbar__title t-title">Your shelf</h1>${iconButton('soundOn', 'Sound on')}</header>
      <section class="shelf__detail" aria-live="polite">
        <div class="shelf__lit">${glassSvg({ profile: p, id: 'sel', glass: chosen.glass, width: wide ? 260 : 170, height: wide ? 320 : 200, shelf: true, pad: 12, label: FORM_NAMES[chosen.form!] })}</div>
        <div class="shelf__about">
          <p class="t-note q3">${chosen.date}</p>
          <h2 class="t-display shelf__name">${FORM_NAMES[chosen.form!]}</h2>
          <p class="t-label q2"><i class="ticket__bead" style="background:${g.tint}"></i>${g.name} glass</p>
          <div class="shelf__fit"><span class="figure__value" style="font-size:56px">${pct(chosen.fit!)}<small>%</small></span>${drawingSvg({ order: FORMS[chosen.form!](), yours: p, width: 52, height: 72, pad: 3, theme: 'dark', label: 'Your piece against the order' })}</div>
        </div>
      </section>
      <section class="shelf__planks" aria-label="Pieces by week">
        ${weeks.map((wk, wi) => `<div class="plank"><h3 class="t-label q3">${wk.label}</h3><ol class="plank__row">${wk.days.map((d, di) => {
          const on = wi === sel.w && di === sel.d;
          if (d.state === 'done') return `<li><button class="plank__slot${on ? ' is-selected' : ''}" type="button" data-w="${wi}" data-d="${di}" aria-pressed="${on}" aria-label="${FORM_NAMES[d.form!]}, ${pct(d.fit!)}% fit">${glassSvg({ profile: attempt(d.form!, d.fit!, di + 1), id: `pl-${wi}-${di}`, glass: d.glass, width: wide ? 96 : 42, height: wide ? 128 : 60, shelf: true, pad: 3, thumb: !wide })}</button><small>${d.day}</small></li>`;
          // today's place holds the ghost of today's order until a piece stands there
          if (d.state === 'today') return `<li><span class="plank__slot is-today" aria-label="Today, not blown yet">${targetSvg({ order: FORMS[today.form](), width: wide ? 96 : 42, height: wide ? 128 : 60, pad: 3 })}</span><small>${d.day}</small></li>`;
          return `<li><span class="plank__slot is-${d.state}" aria-label="${d.state === 'missed' ? 'Missed' : 'Still to come'}"></span><small>${d.day}</small></li>`;
        }).join('')}</ol></div>`).join('')}
      </section>
    </main>`;
    root.querySelectorAll<HTMLButtonElement>('.plank__slot[data-w]').forEach((b) => b.addEventListener('click', () => { sel.w = +b.dataset.w!; sel.d = +b.dataset.d!; draw(); }));
  };
  draw();
}
