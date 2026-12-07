// Today's leaderboard. The three best pieces stand in the light on the display plank, each with the
// maker's name on a strip of tape. Below them the annealer log: the shop's ruled form where every
// piece that went in today is written down, the maker's name by hand, the figures printed. Your
// line is run over with the molten highlighter; the master's piece closes the log.
// ?s=empty: nobody else yet, the master's piece is the one to beat.

import { glassSvg } from '../object/glass';
import { FORMS, attempt } from '../object/profiles';
import { board, day, me, today } from '../sample';
import { esc, iconButton, letterhead, logRow, tabs, tag } from '../ui/components';

export function render(root: HTMLElement) {
  const empty = new URLSearchParams(location.search).get('s') === 'empty';
  const wide = innerWidth >= 900;
  const pw = wide ? 150 : 96, ph = wide ? 200 : 128;
  const shown = empty
    ? [{ rank: '', name: "Master's piece", fit: today.master.fit, piece: FORMS[today.form](), master: true }, { rank: '', name: 'You', fit: me.best.fit, piece: attempt(today.form, me.best.fit, 5), master: false }]
    : board.slice(0, 3).map((r) => ({ rank: String(r.rank), name: `u/${r.name}`, fit: r.fit, piece: attempt(today.form, r.fit, r.rank + 2), master: false }));
  const vitrine = `<ol class="vitrine"${empty ? ' style="grid-template-columns:repeat(2,1fr);max-width:520px"' : ''} aria-label="${empty ? 'The piece to beat' : 'Top three'}">${shown.map((r, i) => `<li class="vitrine__item${i === 0 ? ' is-first' : ''}">
      ${glassSvg({ profile: r.piece, id: `v${i}`, width: pw, height: ph, shelf: true, pad: 6, label: `Piece by ${esc(r.name)}` })}
      <div class="vitrine__cap">${r.rank ? `<span class="vitrine__rank num">${r.rank}</span>` : ''}${tag(r.name, { small: !wide, r: [-2, 1.5, -1][i] ?? 0 })}<b class="num">${(r.fit * 100).toFixed(1)}%</b></div>
    </li>`).join('')}</ol>`;
  const rows = empty
    ? `<p class="board__empty">Nobody else has blown this order yet. The master's piece is the one to beat.</p>`
    : `<ol class="log" start="4" aria-label="Places 4 and below">${board.slice(3).map((r) => logRow({ rank: r.rank, name: `u/${r.name}`, fit: r.fit, time: r.time, you: r.you, piece: attempt(today.form, r.fit, r.rank + 2), order: day.order }, `lb-${r.rank}`)).join('')}
       ${logRow({ rank: '', name: "Master's piece", fit: today.master.fit, time: today.master.time, piece: FORMS[today.form](), order: day.order }, 'lb-master').replace('class="row"', 'class="row row--master"')}</ol>`;
  root.innerHTML = `<main class="screen screen--board" aria-labelledby="lb-title">
    <div class="board__light" aria-hidden="true"></div>
    <header class="topbar">${iconButton('back', 'Back')}<h1 id="lb-title" class="topbar__title">${esc(day.name)}</h1>${iconButton('soundOn', 'Sound on')}</header>
    ${vitrine}
    <section class="log-sheet" aria-label="Annealer log">
      <div class="log-sheet__tabs">${tabs(['Today', 'This week'], 0, 'Period')}</div>
      <article class="paper order">
        ${letterhead(today.number)}
        ${rows}
      </article>
    </section>
  </main>`;
}
