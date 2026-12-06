import { drawingSvg, targetSvg } from '../object/drawing';
import { glassSvg } from '../object/glass';
import { GLOW_STOPS, heatState } from '../object/heat';
import { FORMS, FORM_NAMES, GLASS, attempt, type FormKey, type GlassKey } from '../object/profiles';
import { salamanderSvg, type Mood } from '../object/salamander';
import { stageSvg } from '../object/stage';
import { board, me, today } from '../sample';
import { avatar, beads, boardRow, button, furnace, hintPress, hintSwipe, iconButton, mouthpiece, streak, tabs, ticket, weekShelf } from '../ui/components';
import { icon } from '../ui/icons';

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const section = (title: string, note: string, body: string, id: string) =>
  `<section class="kit-section" id="${id}"><header class="kit-section__head"><h2 class="t-title">${title}</h2>${note ? `<p class="t-body q2">${note}</p>` : ''}</header>${body}</section>`;

function swatch(token: string, role: string, on?: string) {
  const v = css(token);
  const ratio = on ? contrast(v, css(on)) : 0;
  return `<div class="swatch"><span class="swatch__chip" style="background:var(${token})"></span><div><div class="t-label">${role}</div><div class="t-note q3">${token} <span class="num">${v}</span>${on ? ` <span class="num">${ratio.toFixed(1)}:1</span> on ${on.replace('--c-', '')}` : ''}</div></div></div>`;
}

export function render(root: HTMLElement) {
  const forms: FormKey[] = ['flask', 'longneck', 'bowl', 'plate', 'gourd', 'cylinder', 'tumbler'];
  const glasses: GlassKey[] = ['clear', 'sea', 'cobalt', 'amber', 'ruby', 'smoke', 'clear'];
  const temps = [1150, 1000, 880, 760, 640, 540, 300, 20];
  const moods: Mood[] = ['idle', 'watch', 'worried', 'delighted', 'startled', 'sad'];
  const moodWords: Record<Mood, string> = { idle: 'Waiting', watch: 'Watching the glass', worried: 'Glass stiffening or sagging', delighted: 'Piece survived', startled: 'Bubble burst', sad: 'Piece cracked' };

  root.innerHTML = `
  <div class="kit">
    <header class="kit-top">
      <img class="kit-top__logo" src="/brand/logo-color.svg" alt="Glowblown">
      <nav class="kit-nav" aria-label="Surfaces">
        ${[['inline', 'Feed post'], ['start', 'Start'], ['hud', 'Workshop'], ['result', 'Result'], ['challenge', 'Challenge post'], ['shelf', 'Shelf'], ['leaderboard', 'Leaderboard']].map(([p, l]) => `<a class="btn btn--quiet btn--small" href="/surfaces/${p}.html">${l}</a>`).join('')}
      </nav>
    </header>

    <section class="kit-hero">
      <div class="kit-hero__mark">
        <div class="kit-hero__glow"></div>
        ${stageSvg({ id: 'hero', order: FORMS.longneck(), piece: FORMS.gather(), temp: 1080, width: 360, height: 440, tilt: -24, sag: 0.7, pipeRoom: 70, alive: true })}
      </div>
      <div class="kit-hero__copy">
        <h1 class="t-display-xl">Glowblown</h1>
        <p class="t-title q2">Blow today's order before the glass cools</p>
        <p class="t-body q2 kit-hero__desc">A daily glassblowing game. Each day the hot shop gets one order: a flask, a bowl, a gourd. You spin the pipe, blow, pinch and reheat a live drop of molten glass until it takes that shape, then it cools on the shelf and you see how close you came.</p>
      </div>
    </section>

    ${section('Brand', 'Files in /brand: logo-color for dark fields, logo-ink for one colour on light, mark files for 16 px and up, icon.svg for the app.', `
      <div class="kit-grid kit-grid--brand">
        <div class="kit-tile kit-tile--field"><img src="/brand/logo-color.svg" alt="Glowblown logo, colour" style="height:56px"></div>
        <div class="kit-tile kit-tile--paper"><img src="/brand/logo-ink.svg" alt="Glowblown logo, one colour on paper" style="height:56px"></div>
        <div class="kit-tile kit-tile--field kit-sizes">
          ${[64, 32, 24, 16].map((s) => `<img src="/brand/mark-color.svg" width="${s}" height="${s}" alt="">`).join('')}
          ${[64, 32, 16].map((s) => `<img src="/brand/mark-mono-ash.svg" width="${s}" height="${s}" alt="">`).join('')}
        </div>
        <div class="kit-tile kit-tile--field kit-sizes">
          <img src="/brand/icon.svg" width="128" height="128" alt="App icon" style="border-radius:28px">
          <img src="/brand/icon.svg" width="48" height="48" alt="" style="border-radius:11px">
          <img src="/brand/icon.svg" width="24" height="24" alt="" style="border-radius:6px">
        </div>
      </div>`, 'brand')}

    ${section('Colour', 'Molten orange marks the one thing to do now, you and today. Cold sea-green marks what is finished, kept or earned. Ratios are computed from the tokens.', `
      <div class="kit-grid kit-grid--swatches">
        <div class="kit-col"><h3 class="t-label q3">Room</h3>
          ${swatch('--c-field', 'Field')}${swatch('--c-surface', 'Steel surface')}${swatch('--c-surface-raised', 'Raised steel')}${swatch('--c-surface-inset', 'Inset plate')}${swatch('--c-border', 'Edge')}
        </div>
        <div class="kit-col"><h3 class="t-label q3">Text</h3>
          ${swatch('--c-text', 'Text', '--c-surface')}${swatch('--c-text-2', 'Secondary text', '--c-surface')}${swatch('--c-text-quiet', 'Quiet text', '--c-surface')}${swatch('--c-text-quiet', 'Quiet text', '--c-field')}
        </div>
        <div class="kit-col"><h3 class="t-label q3">Glass states</h3>
          ${swatch('--c-hot', 'Molten: act now, you, today', '--c-field')}${swatch('--c-on-hot', 'Text on molten', '--c-hot')}${swatch('--c-setting', 'Stiffening, too much pressure', '--c-field')}${swatch('--c-cold', 'Cold glass: kept, earned', '--c-field')}${swatch('--c-focus', 'Focus ring', '--c-field')}
        </div>
        <div class="kit-col"><h3 class="t-label q3">Work order</h3>
          ${swatch('--c-paper', 'Paper')}${swatch('--c-ink', 'Ink', '--c-paper')}${swatch('--c-ink-quiet', 'Quiet ink', '--c-paper')}
        </div>
      </div>
      <div class="ramp" role="img" aria-label="Glass colour by temperature">
        ${GLOW_STOPS.map(([t, c]) => `<div class="ramp__stop" style="background:${c}"><span class="num">${t}°</span></div>`).join('')}
      </div>
      <div class="ramp-words t-note q2">${[600, 760, 950, 1150].map((t) => `<span>${heatState(t).word}</span>`).join('')}</div>`, 'colour')}

    ${section('Type', 'Bricolage Grotesque, OFL, one variable file. Figures are always tabular.', `
      <div class="type-specimen">
        <div class="type-row"><span class="t-note q3">Display XL, 780, 78% width</span><span class="t-display-xl num">91%</span></div>
        <div class="type-row"><span class="t-note q3">Display, 760</span><span class="t-display">Long-neck flask</span></div>
        <div class="type-row"><span class="t-note q3">Title 24, 660</span><span class="t-title">Can you blow a better one?</span></div>
        <div class="type-row"><span class="t-note q3">Body 16, 420</span><span class="t-body" style="max-width:56ch">Spin the pipe so the glass does not sag, blow to grow the bubble, pinch with the jacks to make a neck. Reheat before it stiffens.</span></div>
        <div class="type-row"><span class="t-note q3">Label 14, 560</span><span class="t-label">Two reheats or fewer</span></div>
        <div class="type-row"><span class="t-note q3">Note 12, 520, 88% width</span><span class="t-note">Order No. 3, Monday, December 7</span></div>
        <div class="type-row"><span class="t-note q3">Figures, tabular</span><span class="t-title num">0123456789 0:58 1:04 97.5%</span></div>
      </div>`, 'type')}

    ${section('The glass', 'glassSvg() draws any profile at any temperature. Below 480° glass gives off no light.', `
      <div class="glass-row">${temps.map((t, i) => `<figure class="glass-cell">${glassSvg({ profile: FORMS.longneck(), id: `t${i}`, temp: t, width: 120, height: 190, shelf: true })}<figcaption class="t-note q3"><span class="num">${t}°</span> ${t >= 480 ? heatState(t).word : 'Cold'}</figcaption></figure>`).join('')}</div>
      <div class="glass-row glass-row--forms">${forms.map((f, i) => `<figure class="glass-cell">${glassSvg({ profile: FORMS[f](), id: `f${i}`, glass: glasses[i], width: 130, height: 170, shelf: true })}<figcaption class="t-note q3">${FORM_NAMES[f]}, ${GLASS[glasses[i]].name.toLowerCase()}</figcaption></figure>`).join('')}
        <figure class="glass-cell">${glassSvg({ profile: attempt('flask', 0.7, 4), id: 'crack', width: 130, height: 170, shelf: true, cracked: true })}<figcaption class="t-note q3">Cracked while cooling</figcaption></figure>
      </div>`, 'glass')}

    ${section('The order drawing', 'A dash-dot axis, the outside on one half, the cut wall in solid on the other. In a comparison the player\'s piece takes the left half and the order the right.', `
      <div class="kit-grid kit-grid--drawing">
        <div class="kit-tile kit-tile--paper">${drawingSvg({ order: FORMS.longneck(), width: 180, height: 240, label: 'Order drawing' })}<p class="t-note" style="color:var(--c-ink-quiet)">Order</p></div>
        <div class="kit-tile kit-tile--paper">${drawingSvg({ order: FORMS.longneck(), yours: attempt('longneck', 0.84, 2), width: 180, height: 240, label: 'Your piece against the order' })}<p class="t-note" style="color:var(--c-ink-quiet)">Yours left, order right</p></div>
        <div class="kit-tile kit-tile--field">${targetSvg({ order: FORMS.longneck(), width: 180, height: 240, fitSegments: [0, 1, 2, 5] })}<p class="t-note q3">Ghost in the workshop, parts that fit light up</p></div>
        <div class="kit-tile kit-tile--field">${drawingSvg({ order: FORMS.gourd(), yours: attempt('gourd', 0.9, 7), width: 180, height: 240, theme: 'dark' })}<p class="t-note q3">Compare on steel</p></div>
      </div>`, 'drawing')}

    ${section('Sal', '', `
      <div class="sal-row">${moods.map((m) => `<figure class="sal-cell">${salamanderSvg({ mood: m, id: `sal-${m}`, size: 150 })}<figcaption class="t-note q3">${moodWords[m]}</figcaption></figure>`).join('')}
        <figure class="sal-cell">${salamanderSvg({ mood: 'delighted', id: 'sal-hold', size: 150, holding: glassSvg({ profile: attempt('longneck', 0.92, 3), id: 'sal-hold-p', width: 84, height: 100, pad: 2 }).replace('<svg', '<svg x="0" y="0"') })}<figcaption class="t-note q3">Holding your piece</figcaption></figure>
      </div>`, 'sal')}

    ${section('Controls', '', `
      <div class="states">
        <div class="state-row"><span class="t-note q3">Hot</span>${button('Start blowing')}${button('Start blowing', { cls: 'is-hover' })}${button('Start blowing', { cls: 'is-active' })}${button('Blow again', { disabled: true })}${button('Posting', { busy: true })}</div>
        <div class="state-row"><span class="t-note q3">Steel</span>${button('Challenge', { kind: 'steel', icon: icon.challenge() })}${button('Challenge', { kind: 'steel', icon: icon.challenge(), cls: 'is-hover' })}${button('Challenge', { kind: 'steel', icon: icon.challenge(), cls: 'is-active' })}${button('Comment', { kind: 'steel', icon: icon.comment(), disabled: true })}${button('Posted', { kind: 'steel', icon: icon.check(), done: true })}</div>
        <div class="state-row"><span class="t-note q3">Quiet</span>${button('See leaderboard', { kind: 'quiet' })}${button('See leaderboard', { kind: 'quiet', cls: 'is-hover' })}<span class="t-note q3" style="margin-left:24px">Icon</span>${iconButton('soundOn', 'Sound on')}${iconButton('soundOff', 'Sound off', { pressed: true })}${iconButton('close', 'Leave the workshop')}${`<button class="icon-btn is-hover" type="button" aria-label="Shelf">${icon.shelf()}</button>`}${iconButton('board', 'Leaderboard')}<span class="key">Space</span></div>
        <div class="state-row">${tabs(['Today', 'This week'], 0)}${tabs(['Today', 'This week'], 1)}</div>
        <div class="state-row state-row--hud">
          <figure>${mouthpiece(0)}<figcaption class="t-note q3">Ready</figcaption></figure>
          <figure>${mouthpiece(0.55, 'blowing')}<figcaption class="t-note q3">Blowing</figcaption></figure>
          <figure>${mouthpiece(0.93, 'danger')}<figcaption class="t-note q3">About to burst</figcaption></figure>
          <figure>${mouthpiece(0, 'set')}<figcaption class="t-note q3">Glass set</figcaption></figure>
          <figure>${furnace(1090)}</figure><figure>${furnace(960, true)}</figure><figure>${furnace(740)}</figure><figure>${furnace(600)}</figure>
        </div>
        <div class="state-row state-row--wrap">
          ${ticket({ form: today.form, glass: today.glass, condition: today.condition, number: today.number, date: `${today.weekday}, ${today.date}`, id: 'tk', notchBg: 'var(--c-surface)' })}
          ${ticket({ form: today.form, glass: today.glass, id: 'tk2', mini: true, fit: 0.63 })}
          ${ticket({ form: 'gourd', glass: 'cobalt', id: 'tk3', mini: true })}
        </div>
        <div class="state-row state-row--wrap">
          <div style="min-width:420px">${streak(me.streak, me.week, 'wk1')}</div>
          <div style="min-width:420px">${streak(6, me.lastWeek as never, 'wk2')}</div>
        </div>
        <div class="state-row state-row--wrap">
          ${beads([['Survived cooling', true], ['Fit over 90%', true], ['Two reheats or fewer', false]])}
          <div style="display:flex;gap:8px;align-items:center">${avatar('marver_marta', '#7fd8b8')}${avatar('punty', '#f2a646')}${avatar('kk', '#ff943a')}</div>
          <ol class="board" style="min-width:420px">${boardRow(board[2], today.form, 'kr')}${boardRow(board[8], today.form, 'kr')}${boardRow({ ...board[3] }, today.form, 'kr2').replace('class="row"', 'class="row is-hover"')}</ol>
        </div>
        <div class="state-row state-row--wrap">
          <div class="sheet" style="width:360px">
            <h3 class="sheet__title">Comment your result</h3>
            <div class="sheet__preview">Long-neck flask, No. 3. Fit 91%, cooled without a crack, 1:22.</div>
            <p class="sheet__who">Posts from u/kiln_and_kettle under today's pinned comment</p>
            <div class="sheet__actions">${button('Cancel', { kind: 'quiet' })}${button('Post comment', { small: true })}</div>
          </div>
          <div class="receipt">${icon.check()}Comment posted</div>
          <div class="hint-demo">${hintSwipe(180)}</div>
          <div class="hint-demo hint-demo--press">${hintPress()}</div>
        </div>
      </div>`, 'controls')}

    ${section('Motion', '', `
      <div class="motion-demos">
        <figure class="motion-demo" data-demo="cool"><div class="motion-stage">
          <div class="cool-stack">${glassSvg({ profile: FORMS.flask(), id: 'mc-cold', temp: 20, width: 140, height: 170, shelf: true })}<div class="cool-hot">${glassSvg({ profile: FORMS.flask(), id: 'mc-hot', temp: 1050, width: 140, height: 170, shelf: true })}</div></div>
        </div><figcaption class="t-note q3">Cooling, 1.8 s</figcaption></figure>
        <figure class="motion-demo" data-demo="clink"><div class="motion-stage"><div class="clink-piece">${glassSvg({ profile: FORMS.tumbler(), id: 'mk', glass: 'sea', width: 110, height: 140, shelf: true })}</div><div class="clink-plank"></div></div><figcaption class="t-note q3">Clink onto the shelf, 240 ms</figcaption></figure>
        <figure class="motion-demo" data-demo="flow"><div class="motion-stage"><div class="flow-drop">${glassSvg({ profile: FORMS.gather(), id: 'mf', temp: 1050, width: 90, height: 120, pipe: 1, pipeRoom: 30 })}</div></div><figcaption class="t-note q3">Flow: sag and recover, 520 ms</figcaption></figure>
      </div>
      <div style="margin-top:16px">${button('Replay', { kind: 'steel', small: true, icon: icon.again(), attrs: 'id="replay"' })}</div>`, 'motion')}

    ${section('Surfaces', '', `
      <div class="surface-grid">${[['inline', 'Feed post'], ['start', 'Start'], ['hud', 'Workshop'], ['result', 'Result'], ['challenge', 'Challenge post'], ['shelf', 'Shelf'], ['leaderboard', 'Leaderboard']].map(([p, l]) => `<a class="surface-thumb" href="/surfaces/${p}.html"><span class="surface-thumb__frame"><iframe src="/surfaces/${p}.html" title="${l}" loading="lazy" tabindex="-1"></iframe></span><span class="t-label">${l}</span></a>`).join('')}</div>`, 'surfaces')}
  </div>`;

  const demos = root.querySelectorAll<HTMLElement>('.motion-demo');
  const play = () => demos.forEach((d) => { d.classList.remove('is-playing'); void d.offsetWidth; d.classList.add('is-playing'); });
  root.querySelector('#replay')?.addEventListener('click', play);
  setTimeout(play, 600);
  void weekShelf;
}
