// The workshop's own sheets as markup: the same structure the game writes in React
// (src/client/game/hud/Hud.tsx and Result.tsx), so the kit's mock-ups and the game stay one design.

import { drawingSvg } from '../object/drawing';
import type { Profile } from '../object/profiles';
import { breathDial, button, checks, esc, field, iconButton, signs, stubPair, tape, tblock } from './components';
import { hand, icon, shopMark, technique, type TechniqueKey } from './icons';

export interface Day {
  name: string;
  number: number;
  order: Profile;
  glass: { name: string; line: string };
  conditions: string[];
  techniques: Array<{ t: TechniqueKey; isNew?: boolean }>;
  author?: string;
}

/** The order pinned at the top while working: your piece traced on its drawing, the clock, the stub. */
export function pinnedOrder(d: Day, o: { yours?: Profile; clock: string; stub?: 'hidden' | 'paper' | 'hot' | string; wide: boolean }) {
  const w = 34, h = 46;
  const stub = o.stub ?? 'hidden';
  const word = stub === 'hidden' || stub === 'paper' || stub === 'hot' ? 'Finish' : stub;
  const kind = stub === 'hot' ? 'hot' : 'paper';
  return `<section class="paper order wk-order" style="--tilt:-1.4deg" aria-label="Work order: ${esc(d.name)}">
    ${tape('top')}
    <div class="order__head"><span class="order__shop"><i>${shopMark()}</i><span class="order__no">No. ${d.number}</span></span><span class="wk-clock" role="timer">${o.clock}</span></div>
    <div class="wk-order__body">
      <div class="wk-order__drawing" aria-hidden="true">${drawingSvg({ order: d.order, yours: o.yours, width: w, height: h, pad: 3 })}</div>
      <div class="wk-order__text"><p class="wk-order__name">${esc(d.name)}</p>
        <span class="wk-marks">${d.techniques.map(({ t, isNew }) => `<i class="${isNew ? 'is-new' : ''}">${technique[t]()}${isNew ? hand.ring() : ''}</i>`).join('')}</span></div>
    </div>
    <div class="wk-finish${stub === 'hidden' ? ' is-away' : ''}"><div class="wk-finish__in">${button(word, { kind, stub: true, disabled: word !== 'Finish' })}</div></div>
  </section>`;
}

/** The order before the first touch, taped up large in the quiet part of the frame. */
export function introOrder(d: Day, wide: boolean) {
  const drawing = drawingSvg({ order: d.order, ...(wide ? { width: 150, height: 168 } : { width: 124, height: 140 }), pad: 4, dims: true, label: `${esc(d.name)}, drawn in half section` });
  return `<section class="wk-intro" aria-label="Today's order">
    <article class="paper order wk-introsheet" style="--tilt:${wide ? -1.6 : -0.8}deg">
      ${tape('tl')}${tape('tr')}
      <div class="order__head"><span class="order__shop"><i>${shopMark()}</i>Glowblown hot shop</span><span class="order__no">No. ${d.number}</span></div>
      <div class="field"><span class="field__label">Form</span><h1 class="order__name">${esc(d.name)}</h1></div>
      <div class="order__body">
        <div class="wk-introsheet__main">
          <div class="fields">${field('Glass', `${esc(d.glass.name)}, ${esc(d.glass.line.toLowerCase())}`)}${d.author ? field('Ordered by', `u/${esc(d.author)}`) : ''}${d.conditions.map((c) => field('Keep to', esc(c))).join('')}</div>
          ${signs(d.techniques)}
        </div>
        <figure class="order__drawing">${drawing}</figure>
      </div>
      <p class="order__foot"><svg viewBox="-14 -8 28 16" aria-hidden="true"><path d="M-12 3Q0 -5 12 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 3"/><circle cx="8" cy="1" r="3" fill="currentColor"/></svg>${wide ? 'Drag across the glass to start' : 'Swipe across the glass to start'}</p>
    </article>
  </section>`;
}

/** The place for the thumb, with the key on wide screens. */
export function breathZone(p: number, state: 'idle' | 'blowing' | 'danger', wide: boolean, top: number) {
  const cls = state === 'blowing' ? ' is-blowing' : state === 'danger' ? ' is-blowing is-danger' : '';
  return `<div class="wk-breath" style="top:${top}px"><div class="mouthpiece wk-mouth${cls}" style="--p:${p}" aria-hidden="true">${breathDial()}</div>${wide ? '<span class="key wk-breath__key">Space</span>' : ''}</div>`;
}

export function heatCallout(word: string, sub: string, at: { x: number; y: number; r: number }) {
  return `<div class="callout wk-heat is-setting" style="left:${Math.round(at.x - at.r * 0.35)}px;top:${Math.round(at.y - at.r * 0.95)}px" aria-hidden="true"><b>${word}</b><span>${sub}</span><svg class="callout__leader" width="40" height="34" aria-hidden="true"><path d="M2 2 L32 28" stroke="currentColor" stroke-width="1.25" stroke-dasharray="5 2 1 2" fill="none"/><circle cx="32" cy="28" r="2.2" fill="currentColor"/></svg></div>`;
}

export const muteButton = () => iconButton('soundOn', 'Sound on').replace('class="icon-btn"', 'class="icon-btn wk-mute"');

export interface Verdict {
  remark: string;
  fit: number;
  caption: string;
  yours: Profile;
  checks: Array<[string, boolean]>;
  cells: Array<[string, string]>;
  note?: string;
  social: boolean;
}

/** The order returned, marked by the master: the result beside the piece on the sill. */
export function resultSheet(d: Day, v: Verdict, wide: boolean) {
  const drawing = drawingSvg({ order: d.order, yours: v.yours, ...(wide ? { width: 112, height: 140 } : { width: 92, height: 116 }), pad: 4, label: 'Your piece on the left half, the order on the right' });
  const actions = button('Blow again', { stub: true }) + (v.social ? stubPair(button('Challenge', { kind: 'paper', stub: true, icon: `<i aria-hidden="true">${icon.challenge()}</i>` }), button('Comment', { kind: 'paper', stub: true, icon: `<i aria-hidden="true">${icon.comment()}</i>` })) : '');
  return `<section class="wk-result" aria-live="polite">
    <article class="paper order wk-rsheet" style="--tilt:0.9deg" aria-labelledby="wk-remark">
      ${tape('tl')}${tape('tr')}
      <div class="order__head"><span class="order__shop"><i>${shopMark()}</i>${esc(d.name)}</span><span class="order__no">No. ${d.number}</span></div>
      <div class="wk-rsheet__top">
        <figure class="order__drawing wk-rsheet__drawing">${drawing}</figure>
        <div class="wk-rsheet__marks"><h2 id="wk-remark" class="remark">${v.remark}</h2>
          <div class="mark"><span class="mark__value">${Math.round(v.fit * 100)}<small>%</small></span><span class="mark__caption">${v.caption}</span></div></div>
      </div>
      ${checks(v.checks).replace('class="checks"', 'class="checks wk-rsheet__checks"')}
      ${v.cells.length ? tblock(v.cells, v.cells.length).replace('class="tblock"', 'class="tblock wk-rsheet__block"') : ''}
      ${v.note ? `<p class="wk-rsheet__note">${v.note}</p>` : ''}
      <div class="wk-rsheet__actions">${actions}</div>
    </article>
  </section>`;
}
