import { drawingSvg, targetSvg } from '../object/drawing';
import { glassSvg } from '../object/glass';
import { GLOW_STOPS, heatState } from '../object/heat';
import { FORMS, FORM_NAMES, GLASS, attempt, type FormKey, type GlassKey } from '../object/profiles';
import { salamanderSvg, type Mood } from '../object/salamander';
import { board, day, me, today } from '../sample';
import { button, callout, checks, field, hintPress, hintTurn, iconButton, letterhead, logRow, mouthpiece, signs, streak, stubPair, tabs, tag, tape, tblock } from '../ui/components';
import { icon } from '../ui/icons';
import { introOrder } from '../ui/workshop';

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
  const ratio = on && v.startsWith('#') ? contrast(v, css(on)) : 0;
  return `<div class="swatch"><span class="swatch__chip" style="background:var(${token})"></span><div><div class="t-label">${role}</div><div class="t-note q3">${token} <span class="num">${v}</span>${ratio ? ` <span class="num">${ratio.toFixed(1)}:1</span> on ${on!.replace('--c-', '')}` : ''}</div></div></div>`;
}

export function render(root: HTMLElement) {
  const forms: FormKey[] = ['flask', 'longneck', 'bowl', 'plate', 'gourd', 'cylinder', 'tumbler'];
  const glasses: GlassKey[] = ['clear', 'sea', 'cobalt', 'amber', 'ruby', 'smoke', 'clear'];
  const temps = [1150, 1000, 880, 760, 640, 540, 300, 20];
  const moods: Mood[] = ['idle', 'watch', 'worried', 'delighted', 'startled', 'sad'];
  const moodWords: Record<Mood, string> = { idle: 'Waiting', watch: 'Watching the glass', worried: 'Glass stiffening or sagging', delighted: 'Piece survived', startled: 'Bubble burst', sad: 'Piece cracked' };
  const surfaces = [['inline', 'Feed post'], ['start', 'Start'], ['hud', 'Workshop'], ['result', 'Result'], ['challenge', 'Challenge post'], ['shelf', 'Shelf'], ['leaderboard', 'Leaderboard']];

  root.innerHTML = `
  <div class="kit">
    <header class="kit-top">
      <img class="kit-top__logo" src="/brand/logo-color.svg" alt="Glowblown">
      <nav class="kit-nav" aria-label="Surfaces">
        ${surfaces.map(([p, l]) => `<a class="btn btn--quiet btn--small" href="/surfaces/${p}.html">${l}</a>`).join('')}
      </nav>
    </header>

    <section class="kit-hero" aria-label="The workshop before the first touch">
      <img src="/frames/workshop-wide.jpg" alt="The night hot shop: a hot drop on the blowpipe, Sal by the furnace">
      <div class="kit-hero__order">${introOrder(day, true).replace('class="wk-intro"', 'class="kit-hero__intro"')}</div>
      <div class="kit-hero__copy"><div class="paper" style="--tilt:1.2deg">${tape('top')}<p class="t-hand">Blow today's order before the glass cools</p><p>A daily glassblowing game. Each day the hot shop gets one order: a flask, a bowl, a gourd. You spin the pipe, blow, pinch and reheat a live drop of molten glass until it takes that shape, then it cools on the sill and you see how close you came.</p></div></div>
    </section>

    ${section('What the interface is made of', 'Three things the hot shop really has, and nothing else. Paper: the work order and the shop\'s forms, printed, filled in by hand, taped up where the work happens; its actions are the stubs you tear off. Tape: masking tape with marker, for names on pieces and planks. The drafting line: the order\'s ghost, where to touch, where to breathe, a word tied to a thing. No word stands on the bare scene, and nothing is a floating panel, a pill or a disc.', `
      <div class="state-row">
        <figure class="demo-sheet">${introOrder(day, false).replace('class="wk-intro"', 'class="kit-demo"')}<figcaption>The work order before the first touch</figcaption></figure>
        <figure class="demo-coupons">
          <div class="paper order">${letterhead(today.number)}${field('Form', 'Long-neck flask')}${button('Start blowing', { stub: true })}</div>
          <figcaption>Hot stub: the one thing to do now</figcaption>
          <div class="paper order">${letterhead(today.number)}${checks([['Survived cooling', true], ['Fit over 90%', true], [today.condition, false]])}${tblock([['Your time', me.best.time], ['Master', today.master.time], ['Place', `No. ${me.best.rank}`], ['Streak', `${me.streak} days`]], 4)}${button('Blow again', { stub: true })}${stubPair(button('Challenge', { kind: 'paper', stub: true, icon: `<i aria-hidden="true">${icon.challenge()}</i>` }), button('Comment', { kind: 'paper', stub: true, icon: `<i aria-hidden="true">${icon.comment()}</i>` }))}</div>
          <figcaption>Ticks by hand, a drafting title block, the stubs of the result</figcaption>
        </figure>
        <figure><div style="display:grid;gap:18px;justify-items:start;padding-top:8px">${tag('u/marver_marta')}${tag('kiln_and_kettle', { r: 2 })}${tag('12 days running', { r: -3 })}${tag('Nov 30 to Dec 6', { small: true, r: 1 })}</div><figcaption>Tape and marker</figcaption></figure>
      </div>`, 'materials')}

    ${section('Brand', 'Files in /brand: logo-color for dark fields, logo-ink for one colour on light, mark files for 16 px and up, icon.svg for the app. Every shop form carries the mark in its letterhead.', `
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

    ${section('Colour', 'Molten orange marks the one thing to do now, you and today. Cold sea-green marks what is finished, kept or earned. Shop paper is dimmer than the glass, so the hot drop stays the brightest thing in the frame. Ratios are computed from the tokens.', `
      <div class="kit-grid kit-grid--swatches">
        <div class="kit-col"><h3 class="t-label q3">Room</h3>
          ${swatch('--c-field', 'Field')}${swatch('--c-field-deep', 'Deep field')}${swatch('--c-surface', 'Steel')}
        </div>
        <div class="kit-col"><h3 class="t-label q3">Text in the workshop</h3>
          ${swatch('--c-text', 'Text', '--c-field')}${swatch('--c-text-2', 'Secondary text', '--c-field')}${swatch('--c-text-quiet', 'Quiet text', '--c-field')}
        </div>
        <div class="kit-col"><h3 class="t-label q3">Glass states</h3>
          ${swatch('--c-hot', 'Molten: act now, you, today', '--c-field')}${swatch('--c-on-hot', 'Text on molten', '--c-hot')}${swatch('--c-setting', 'Stiffening, too much pressure', '--c-field')}${swatch('--c-cold', 'Cold glass: kept, earned', '--c-field')}${swatch('--c-focus', 'Focus ring', '--c-field')}
        </div>
        <div class="kit-col"><h3 class="t-label q3">Shop paper</h3>
          ${swatch('--c-paper-shop', 'Paper in the shop')}${swatch('--c-ink', 'Ink', '--c-paper-shop')}${swatch('--c-ink-quiet', 'Quiet ink', '--c-paper-shade')}${swatch('--c-ink-hot', 'Your piece traced on paper', '--c-paper-shop')}
        </div>
      </div>
      <div class="ramp" role="img" aria-label="Glass colour by temperature">
        ${GLOW_STOPS.map(([t, c]) => `<div class="ramp__stop" style="background:${c}"><span class="num">${t}°</span></div>`).join('')}
      </div>
      <div class="ramp-words t-note q2">${[600, 760, 950, 1150].map((t) => `<span>${heatState(t).word}</span>`).join('')}</div>`, 'colour')}

    ${section('Type', 'Two voices. Print: Bricolage Grotesque, the shop\'s forms, figures, buttons and every word in the workshop; figures always tabular. Hand: Shantell Sans with its informal axis, the marker of the people in the shop; only on paper and tape, always in ink.', `
      <div class="type-specimen">
        <div class="type-row"><span class="t-note q3">Title 24, 660</span><span class="t-title">Long-neck flask</span></div>
        <div class="type-row"><span class="t-note q3">Body 16, 420</span><span class="t-body" style="max-width:56ch">Spin the pipe so the glass does not sag, blow to grow the bubble, pinch with the jacks to make a neck. Reheat before it stiffens.</span></div>
        <div class="type-row"><span class="t-note q3">Label 14, 560</span><span class="t-label">Two reheats or fewer</span></div>
        <div class="type-row"><span class="t-note q3">Note 12, 520, 88% width</span><span class="t-note">Glass, Keep to, Your time</span></div>
        <div class="type-row"><span class="t-note q3">Figures, tabular</span><span class="t-title num">0123456789 0:58 1:04 97.5%</span></div>
      </div>
      <div class="paper type-paper" style="margin-top:32px;--tilt:-0.4deg">
        <div class="type-row"><span class="t-note">Hand XL, 640, 40 to 64</span><span class="t-hand-xl">Long-neck flask 91%</span></div>
        <div class="type-row"><span class="t-note">Hand 24, 580</span><span class="t-hand">Whole and clear</span></div>
        <div class="type-row"><span class="t-note">Hand S 18, 540</span><span class="t-hand-s">kiln_and_kettle, Clear, soft and forgiving</span></div>
      </div>`, 'type')}

    ${section('The glass', 'glassSvg() draws any profile at any temperature, for the feed, the shelf and the vitrine, where WebGL is not used. Below 480° glass gives off no light.', `
      <div class="glass-row">${temps.map((t, i) => `<figure class="glass-cell">${glassSvg({ profile: FORMS.longneck(), id: `t${i}`, temp: t, width: 120, height: 190, shelf: true })}<figcaption class="t-note q3"><span class="num">${t}°</span> ${t >= 480 ? heatState(t).word : 'Cold'}</figcaption></figure>`).join('')}</div>
      <div class="glass-row glass-row--forms">${forms.map((f, i) => `<figure class="glass-cell">${glassSvg({ profile: FORMS[f](), id: `f${i}`, glass: glasses[i], width: 130, height: 170, shelf: true })}<figcaption class="t-note q3">${FORM_NAMES[f]}, ${GLASS[glasses[i]].name.toLowerCase()}</figcaption></figure>`).join('')}
        <figure class="glass-cell">${glassSvg({ profile: attempt('flask', 0.7, 4), id: 'crack', width: 130, height: 170, shelf: true, cracked: true })}<figcaption class="t-note q3">Cracked while cooling</figcaption></figure>
      </div>`, 'glass')}

    ${section('The order drawing', 'A dash-dot axis, the outside on one half, the cut wall in solid on the other, dimension lines in centimetres. In a comparison your piece takes the left half in molten ink and the order the right. On paper a piece is always drawn; on a plank it is glass.', `
      <div class="kit-grid kit-grid--drawing">
        <div class="kit-tile kit-tile--paper">${drawingSvg({ order: FORMS.longneck(), width: 220, height: 280, dims: true, label: 'Order drawing with dimensions' })}</div>
        <div class="kit-tile kit-tile--paper">${drawingSvg({ order: FORMS.longneck(), yours: attempt('longneck', 0.84, 2), width: 180, height: 240, label: 'Your piece against the order' })}</div>
        <div class="kit-tile kit-tile--field">${targetSvg({ order: FORMS.longneck(), width: 180, height: 240, fitSegments: [0, 1, 2, 5] })}</div>
      </div>`, 'drawing')}

    ${section('In the workshop', 'Drawn into the scene, never boxed: the place for the thumb with the pressure arc, gestures as a fingertip and its path, a word tied to Sal by a leader when the glass stiffens, keys named in the same line.', `
      <div class="state-row state-row--dark">
        <figure>${mouthpiece(0)}<figcaption>Ready</figcaption></figure>
        <figure>${mouthpiece(0.55, 'blowing')}<figcaption>Blowing</figcaption></figure>
        <figure>${mouthpiece(0.93, 'danger')}<figcaption>About to burst</figcaption></figure>
        <figure><div class="hint-demo hint-demo--tall">${hintTurn(40)}</div><figcaption>Swipe across the glass to turn it</figcaption></figure>
        <figure><div class="hint-demo">${hintPress()}</div><figcaption>Hold</figcaption></figure>
        <figure><div class="callout-demo">${callout('Stiffening', 'reheat soon', { setting: true })}</div><figcaption>Tied to Sal</figcaption></figure>
        <figure><div style="display:flex;gap:12px;align-items:center">${iconButton('soundOn', 'Sound on')}${iconButton('soundOff', 'Sound off', { pressed: true })}${iconButton('back', 'Back')}<span class="key">Space</span><span class="key">F</span></div><figcaption>Tools and keys</figcaption></figure>
      </div>`, 'workshop')}

    ${section('Planks and the log', 'Pieces stand on planks in the shop\'s light. The streak is a strip of tape on the week\'s plank. The leaderboard\'s rows are the annealer log, a ruled shop form: names by hand, figures printed, your line run over with the molten highlighter.', `
      <div class="state-row state-row--dark" style="align-items:flex-end">
        <div style="min-width:420px">${streak(me.streak, me.week, 'wk1')}</div>
        <div style="min-width:420px">${streak(6, me.lastWeek as never, 'wk2')}</div>
      </div>
      <div class="state-row" style="margin-top:32px">
        <div style="width:min(560px,100%)"><div style="padding:0 12px">${tabs(['Today', 'This week'], 0)}</div><div class="paper order" style="--pad:16px;gap:0;padding-bottom:12px">${letterhead(today.number)}<ol class="log">${board.slice(6, 10).map((r) => logRow({ rank: r.rank, name: `u/${r.name}`, fit: r.fit, time: r.time, you: r.you, piece: attempt(today.form, r.fit, r.rank + 2), order: day.order }, `k-${r.rank}`)).join('')}</ol></div></div>
      </div>`, 'log')}

    ${section('Sal', 'In the game Sal is the 3D model; these drawings serve the feed, where WebGL is not used.', `
      <div class="sal-row">${moods.map((m) => `<figure class="sal-cell">${salamanderSvg({ mood: m, id: `sal-${m}`, size: 150 })}<figcaption class="t-note q3">${moodWords[m]}</figcaption></figure>`).join('')}</div>`, 'sal')}

    ${section('Motion', 'Hot things flow, cold things clink. The order flies up to its pin at the first touch; the returned order lands with a small overshoot.', `
      <div class="motion-demos">
        <figure class="motion-demo" data-demo="cool"><div class="motion-stage">
          <div class="cool-stack">${glassSvg({ profile: FORMS.flask(), id: 'mc-cold', temp: 20, width: 140, height: 170, shelf: true })}<div class="cool-hot">${glassSvg({ profile: FORMS.flask(), id: 'mc-hot', temp: 1050, width: 140, height: 170, shelf: true })}</div></div>
        </div><figcaption class="t-note q3">Cooling, 1.8 s</figcaption></figure>
        <figure class="motion-demo" data-demo="clink"><div class="motion-stage"><div class="clink-piece">${glassSvg({ profile: FORMS.tumbler(), id: 'mk', glass: 'sea', width: 110, height: 140, shelf: true })}</div><div class="clink-plank"></div></div><figcaption class="t-note q3">Clink onto the shelf, 240 ms</figcaption></figure>
        <figure class="motion-demo" data-demo="flow"><div class="motion-stage"><div class="flow-drop">${glassSvg({ profile: FORMS.gather(), id: 'mf', temp: 1050, width: 90, height: 120, pipe: 1, pipeRoom: 30 })}</div></div><figcaption class="t-note q3">Flow: sag and recover, 520 ms</figcaption></figure>
      </div>
      <div style="margin-top:16px">${button('Replay', { kind: 'paper', small: true, icon: icon.again(), attrs: 'id="replay"' })}</div>`, 'motion')}

    ${section('Surfaces', '', `
      <div class="surface-grid">${surfaces.map(([p, l]) => `<a class="surface-thumb" href="/surfaces/${p}.html"><span class="surface-thumb__frame"><iframe src="/surfaces/${p}.html" title="${l}" loading="lazy" tabindex="-1"></iframe></span><span class="t-label">${l}</span></a>`).join('')}</div>`, 'surfaces')}
  </div>`;

  const demos = root.querySelectorAll<HTMLElement>('.motion-demo');
  const play = () => demos.forEach((d) => { d.classList.remove('is-playing'); void d.offsetWidth; d.classList.add('is-playing'); });
  root.querySelector('#replay')?.addEventListener('click', play);
  setTimeout(play, 600);
  void signs;
}
