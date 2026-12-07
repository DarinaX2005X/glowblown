// Markup builders for the shared primitives. Screens compose these; they never restyle them.
// React screens in the game write the same markup with the same classes (hud/*.tsx).

import { drawingSvg, targetSvg } from '../object/drawing';
import { glassSvg } from '../object/glass';
import { FORMS, attempt, type FormKey, type GlassKey, type Profile } from '../object/profiles';
import { hand, icon, shopMark, technique, TECHNIQUE_NAME, type TechniqueKey } from './icons';

export const pct = (v: number) => `${Math.round(v * 100)}`;
/** Usernames and any record text go through this before entering markup. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

type Kind = 'hot' | 'paper' | 'quiet';
/** hot: the one action now; paper: a coupon; quiet: a printed word. stub: still attached to its sheet. */
export function button(label: string, o: { kind?: Kind; block?: boolean; small?: boolean; stub?: boolean; icon?: string; disabled?: boolean; busy?: boolean; done?: boolean; attrs?: string; cls?: string } = {}) {
  const cls = ['btn', `btn--${o.kind ?? 'hot'}`, o.block ? 'btn--block' : '', o.small ? 'btn--small' : '', o.stub ? 'stub' : '', o.done ? 'is-done' : '', o.cls ?? ''].filter(Boolean).join(' ');
  const aria = `${o.disabled ? 'aria-disabled="true"' : ''} ${o.busy ? 'aria-busy="true"' : ''}`;
  return `<button class="${cls}" type="button" ${aria} ${o.attrs ?? ''}>${o.icon ?? ''}<span>${label}</span></button>`;
}

/** Two coupons side by side at the foot of a sheet. */
export const stubPair = (a: string, b: string) => `<div class="stub-pair">${a}${b}</div>`;

export function iconButton(name: keyof typeof icon, label: string, o: { pressed?: boolean; bare?: boolean } = {}) {
  return `<button class="icon-btn${o.bare ? ' icon-btn--bare' : ''}" type="button" aria-label="${label}" ${o.pressed !== undefined ? `aria-pressed="${o.pressed}"` : ''}>${icon[name]()}</button>`;
}

// ---- paper, tape, marker ------------------------------------------------------------------

export const tape = (pos: 'top' | 'tl' | 'tr') => `<span class="tape tape--${pos}" aria-hidden="true"></span>`;

/** A name or a label in marker on a strip of tape. Text is escaped here. */
export function tag(text: string, o: { r?: number; small?: boolean; cls?: string; label?: string } = {}) {
  return `<span class="tag${o.small ? ' tag--s' : ''}${o.cls ? ' ' + o.cls : ''}" style="--r:${o.r ?? -1.5}deg"${o.label ? ` aria-label="${esc(o.label)}"` : ''}>${esc(text)}</span>`;
}

/** The day's techniques as printed signs; a new one is circled by hand. */
export function signs(list: Array<{ t: TechniqueKey; isNew?: boolean }>, label = 'Techniques today') {
  return `<ul class="signs" aria-label="${label}">${list.map(({ t, isNew }) => `<li class="${isNew ? 'is-new' : ''}"><i>${technique[t]()}${isNew ? hand.ring() : ''}</i><span>${TECHNIQUE_NAME[t]}${isNew ? '<span class="visually-hidden">, new today</span>' : ''}</span></li>`).join('')}</ul>`;
}

/** Printed boxes ticked or crossed by hand. */
export function checks(items: Array<[string, boolean]>) {
  return `<ul class="checks">${items.map(([w, on]) => `<li class="check${on ? ' is-met' : ''}"><span class="check__box" aria-hidden="true">${on ? hand.tick() : hand.cross()}</span><span>${w}</span><span class="visually-hidden">${on ? 'done' : 'not done'}</span></li>`).join('')}</ul>`;
}

/** Drafting title block: a few ruled cells. */
export function tblock(cells: Array<[string, string]>, cols = 2) {
  return `<dl class="tblock" style="--cols:${cols}">${cells.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

/** A printed field with its handwritten entry. */
export const field = (label: string, value: string) => `<div class="field"><span class="field__label">${label}</span><span class="field__value">${value}</span></div>`;

/** The letterhead every shop form carries. */
export const letterhead = (no: number | string, right?: string) =>
  `<header class="order__head"><span class="order__shop">${shopMark()}Glowblown hot shop</span><span>${right ?? ''}${no !== '' ? `<span class="order__no"> No. ${no}</span>` : ''}</span></header>`;

export interface OrderSheetOpts {
  name: string;
  number: number;
  date?: string;
  drawing: string;
  glass?: { name: string; line?: string };
  conditions?: string[];
  techniques?: Array<{ t: TechniqueKey; isNew?: boolean }>;
  /** Markup at the foot: a stub button, or a printed instruction. */
  foot?: string;
  tilt?: number;
  tapes?: Array<'top' | 'tl' | 'tr'>;
  cls?: string;
  label?: string;
}

/** The work order, taped up in the shop. The order's name is written by hand, the rest printed. */
export function orderSheet(o: OrderSheetOpts) {
  const fields = [
    o.glass ? field('Glass', `${esc(o.glass.name)}${o.glass.line ? `, ${esc(o.glass.line)}` : ''}`) : '',
    ...(o.conditions ?? []).map((c) => field('Keep to', esc(c))),
  ].filter(Boolean);
  return `<article class="paper order${o.cls ? ' ' + o.cls : ''}" style="--tilt:${o.tilt ?? -1}deg" aria-label="${esc(o.label ?? `Work order No. ${o.number}: ${o.name}`)}">
    ${(o.tapes ?? ['tl', 'tr']).map(tape).join('')}
    ${letterhead(o.number, o.date ? `${esc(o.date)},` : '')}
    <div class="order__body">
      <div class="field"><span class="field__label">Form</span><h2 class="order__name">${esc(o.name)}</h2></div>
      <figure class="order__drawing">${o.drawing}</figure>
    </div>
    ${fields.length ? `<div class="fields">${fields.join('')}</div>` : ''}
    ${o.techniques?.length ? signs(o.techniques) : ''}
    ${o.foot ?? ''}
  </article>`;
}

/** The printed line at the foot of an order that is started by a gesture, not a button. */
export function orderFoot(text: string) {
  return `<p class="order__foot"><svg viewBox="-14 -8 28 16" aria-hidden="true"><path d="M-12 3Q0 -5 12 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 3"/><circle cx="8" cy="1" r="3" fill="currentColor"/></svg>${text}</p>`;
}

// ---- the week and the log -----------------------------------------------------------------

export function weekShelf(days: Array<{ day: string; state: string; form?: FormKey; glass?: GlassKey; fit?: number }>, id: string, todayForm: FormKey = 'longneck') {
  return `<div class="week" role="list" aria-label="This week">${days.map((d, i) => {
    let art = '';
    let label = `${d.day}: `;
    if (d.state === 'done' && d.form) { art = glassSvg({ profile: attempt(d.form, d.fit ?? 0.9, i + 1), id: `${id}-${i}`, glass: d.glass, width: 34, height: 54, pad: 2, shelf: false, thumb: true }); label += 'piece made'; }
    else if (d.state === 'today') { art = targetSvg({ order: FORMS[todayForm](), width: 34, height: 54, pad: 2 }); label += 'today, not blown yet'; }
    else if (d.state === 'missed') label += 'missed';
    else label += 'still to come';
    return `<div class="week__day is-${d.state}" role="listitem" aria-label="${label}">${art}<small aria-hidden="true">${d.day}</small></div>`;
  }).join('')}</div>`;
}

/** The streak: a strip of tape on the week's plank. */
export function streak(count: number, days: Parameters<typeof weekShelf>[0], id: string) {
  return `<div class="streak">${tag(`${count} ${count === 1 ? 'day' : 'days'} running`, { r: -3, label: `Streak: ${count} days` })}${weekShelf(days, id)}</div>`;
}

/** One line of the annealer log: their piece drawn in section, the name in their hand, figures printed. */
export function logRow(r: { rank: number | ''; name: string; fit: number; time: string; you?: boolean; piece: Profile; order: Profile }, id: string) {
  const piece = drawingSvg({ order: r.piece, width: 40, height: 52, pad: 2, label: undefined });
  return `<li class="row${r.you ? ' is-you' : ''}" data-id="${id}"><span class="row__rank">${r.rank}</span><span class="row__piece">${piece}</span><span class="row__name">${r.you ? 'You' : esc(r.name)}</span><span class="row__fit">${(r.fit * 100).toFixed(1)}%</span><span class="row__time">${r.time}</span></li>`;
}

export function tabs(items: string[], selected = 0, label = 'View') {
  return `<div class="tabs" role="tablist" aria-label="${label}">${items.map((t, i) => `<button class="tab" role="tab" type="button" aria-selected="${i === selected}">${t}</button>`).join('')}</div>`;
}

// ---- the workshop: drafting line over the 3D scene ----------------------------------------

/** The place for the thumb: a dial in the drafting line, pressure as the lit arc (--p). */
export function breathDial() {
  let ticks = '';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r1 = i % 6 === 0 ? 53 : 55.5;
    const c = Math.cos(a), s = Math.sin(a);
    ticks += `M${(60 + c * r1).toFixed(2)} ${(60 + s * r1).toFixed(2)}L${(60 + c * 58.5).toFixed(2)} ${(60 + s * 58.5).toFixed(2)}`;
  }
  return `<svg viewBox="0 0 120 120" aria-hidden="true">
    <path class="ticks" d="${ticks}" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>
    <circle class="track" cx="60" cy="60" r="50" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-width="1"/>
    <circle class="fill" cx="60" cy="60" r="50" fill="none" stroke-width="3.5" stroke-linecap="round"/>
    <circle class="place" cx="60" cy="60" r="34" fill="none" stroke="currentColor" stroke-width="1.25"/>
    <g class="tip"><circle cx="60" cy="60" r="13" fill="none" stroke="currentColor" stroke-width="1.75"/><circle cx="60" cy="60" r="4" fill="currentColor"/></g>
  </svg>`;
}

export function mouthpiece(p: number, state: 'idle' | 'blowing' | 'danger' | 'set' = 'idle') {
  const cls = state === 'blowing' ? ' is-blowing' : state === 'danger' ? ' is-blowing is-danger' : '';
  return `<div class="mouthpiece${cls}" style="--p:${p}" ${state === 'set' ? 'aria-disabled="true"' : ''} aria-hidden="true">${breathDial()}</div>`;
}

/** A word tied to a thing in the workshop by a leader line (drawn from the word's lower right). */
export function callout(word: string, sub = '', o: { setting?: boolean; style?: string } = {}) {
  return `<div class="callout${o.setting ? ' is-setting' : ''}" style="${o.style ?? ''}"><b>${word}</b>${sub ? `<span>${sub}</span>` : ''}<svg class="callout__leader" style="right:-34px;bottom:-22px" width="40" height="30" aria-hidden="true"><path d="M4 4 L34 26" stroke="currentColor" stroke-width="1.25" stroke-dasharray="5 2 1 2"/><circle cx="34" cy="26" r="2.2" fill="currentColor"/></svg></div>`;
}

export function piece(profile: Profile, o: { id: string; width: number; height: number; temp?: number; glass?: GlassKey; shelf?: boolean; pipe?: boolean; cracked?: boolean; label?: string; pad?: number }) {
  return glassSvg({ profile, id: o.id, width: o.width, height: o.height, temp: o.temp, glass: o.glass, shelf: o.shelf, pipe: o.pipe ? 1 : 0, pipeRoom: o.pipe ? 60 : 0, cracked: o.cracked, label: o.label, pad: o.pad });
}

export function hintSwipe(w = 160) {
  return `<div class="hint" aria-hidden="true"><svg width="${w}" height="40" viewBox="${-w / 2} -20 ${w} 40"><path class="trail" d="M${-w / 2 + 10} 6 Q0 -10 ${w / 2 - 10} 6" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/><g class="tip"><circle r="13" fill="none" stroke="currentColor" stroke-width="1.75"/><circle r="4" fill="currentColor"/></g></svg></div>`;
}
export function hintPress() {
  return `<div class="hint hint--press" aria-hidden="true"><svg width="60" height="60" viewBox="-30 -30 60 60"><circle r="26" fill="none" stroke="currentColor" stroke-width="1.25" stroke-dasharray="4 5"/><g class="tip"><circle r="13" fill="none" stroke="currentColor" stroke-width="1.75"/><circle r="4" fill="currentColor"/></g></svg></div>`;
}

export { hand, shopMark, technique, TECHNIQUE_NAME };
