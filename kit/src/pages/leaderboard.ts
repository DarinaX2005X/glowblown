// Today's leaderboard as a vitrine: the three best pieces stand lit on the display plank,
// the rest follow as rows, each with the player's real piece. The master's piece sits in the
// list where its fit falls. With nobody else yet, the master's piece is the one to beat.

import { glassSvg } from '../object/glass';
import { FORMS, FORM_NAMES, attempt } from '../object/profiles';
import { board, me, playersToday, today } from '../sample';
import { avatar, boardRow, esc, iconButton, tabs } from '../ui/components';

export function render(root: HTMLElement) {
  const empty = new URLSearchParams(location.search).get('s') === 'empty';
  const W = innerWidth;
  const wide = W >= 900;
  const top = board.slice(0, 3);
  const pw = wide ? 150 : 96, ph = wide ? 200 : 128;
  const vitrine = empty
    ? `<div class="vitrine vitrine--empty">
        <figure>${glassSvg({ profile: FORMS[today.form](), id: 'mst', width: pw, height: ph, shelf: true, pad: 6, label: "The master's piece" })}<figcaption><span class="t-label">Master's piece</span><b class="num">${(today.master.fit * 100).toFixed(1)}%</b></figcaption></figure>
        <figure class="is-you">${glassSvg({ profile: attempt(today.form, me.best.fit, 5), id: 'me0', width: pw, height: ph, shelf: true, pad: 6, label: 'Your piece' })}<figcaption><span class="t-label">You</span><b class="num">${(me.best.fit * 100).toFixed(1)}%</b></figcaption></figure>
      </div>
      <p class="board__empty t-body q2">Nobody else has blown this order yet. The master's piece is the one to beat.</p>`
    : `<ol class="vitrine" aria-label="Top three">${top.map((r, i) => `<li class="vitrine__item${i === 0 ? ' is-first' : ''}">
        ${glassSvg({ profile: attempt(today.form, r.fit, r.rank + 2), id: `v${i}`, width: pw, height: ph, shelf: true, pad: 6, label: `Piece by u/${esc(r.name)}` })}
        <div class="vitrine__cap"><span class="vitrine__rank num">${r.rank}</span>${avatar(r.name, r.tint)}<span class="t-label vitrine__name">u/${esc(r.name)}</span><b class="num">${(r.fit * 100).toFixed(1)}%</b></div>
      </li>`).join('')}</ol>`;
  const rows = board.slice(3).map((r) => boardRow(r, today.form, 'lb')).join('');
  const masterRow = `<li class="row row--master"><span class="row__rank" aria-hidden="true"></span><img src="/brand/mark-color.svg" width="30" height="30" alt=""><span class="row__name">Master's piece</span><span></span><span class="row__fit">${(today.master.fit * 100).toFixed(1)}%</span><span class="row__time">${today.master.time}</span></li>`;
  root.innerHTML = `<main class="screen screen--board" aria-labelledby="lb-title">
    <div class="board__light" aria-hidden="true"></div>
    <header class="topbar">${iconButton('back', 'Back')}<h1 id="lb-title" class="topbar__title t-title">Leaderboard</h1>${iconButton('soundOn', 'Sound on')}</header>
    <div class="board__head">
      <p class="t-label q2">${FORM_NAMES[today.form]}, order No. ${today.number}${empty ? '' : `<span class="q3">, <span class="num">${playersToday}</span> players</span>`}</p>
      ${tabs(['Today', 'This week'], 0, 'Period')}
    </div>
    ${vitrine}
    ${empty ? '' : `<ol class="board" start="4" aria-label="Places 4 and below">${rows}</ol>
    <ol class="board board--master" aria-label="Reference">${masterRow}</ol>`}
  </main>`;
  void FORMS;
}
