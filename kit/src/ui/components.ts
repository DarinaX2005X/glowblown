// Markup builders for the shared primitives. Screens compose these; they never restyle them.

import { drawingSvg, targetSvg } from '../object/drawing';
import { glassSvg } from '../object/glass';
import { heatState } from '../object/heat';
import { FORMS, FORM_NAMES, GLASS, attempt, type FormKey, type GlassKey, type Profile } from '../object/profiles';
import { icon } from './icons';

export const pct = (v: number) => `${Math.round(v * 100)}`;
/** Usernames and any record text go through this before entering markup. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function button(label: string, o: { kind?: 'hot' | 'steel' | 'quiet'; block?: boolean; small?: boolean; icon?: string; disabled?: boolean; busy?: boolean; done?: boolean; attrs?: string; cls?: string } = {}) {
  const cls = ['btn', `btn--${o.kind ?? 'hot'}`, o.block ? 'btn--block' : '', o.small ? 'btn--small' : '', o.done ? 'is-done' : '', o.cls ?? ''].filter(Boolean).join(' ');
  const aria = `${o.disabled ? 'aria-disabled="true"' : ''} ${o.busy ? 'aria-busy="true"' : ''}`;
  return `<button class="${cls}" type="button" ${aria} ${o.attrs ?? ''}>${o.icon ?? ''}<span>${label}</span></button>`;
}

export function iconButton(name: keyof typeof icon, label: string, o: { pressed?: boolean; bare?: boolean } = {}) {
  return `<button class="icon-btn${o.bare ? ' icon-btn--bare' : ''}" type="button" aria-label="${label}" ${o.pressed !== undefined ? `aria-pressed="${o.pressed}"` : ''}>${icon[name]()}</button>`;
}

export function ticket(o: { form: FormKey; glass: GlassKey; condition?: string; number?: number; date?: string; id: string; mini?: boolean; fit?: number; notchBg?: string }) {
  const order = FORMS[o.form]();
  const g = GLASS[o.glass];
  if (o.mini) {
    return `<div class="ticket ticket--mini" role="group" aria-label="Order: ${FORM_NAMES[o.form]}">
      ${drawingSvg({ order, width: 34, height: 46, pad: 3, className: 'ticket__drawing' })}
      ${o.fit !== undefined ? `<div><div class="ticket__fit">${pct(o.fit)}%</div><div class="ticket__fitlabel">fit</div></div>` : `<div class="ticket__fitlabel">${FORM_NAMES[o.form]}</div>`}
    </div>`;
  }
  return `<article class="ticket" style="${o.notchBg ? `--notch-bg:${o.notchBg}` : ''}" aria-label="Today's order">
    ${drawingSvg({ order, width: 84, height: 112, pad: 6, className: 'ticket__drawing', label: `${FORM_NAMES[o.form]} drawn in half section` })}
    <div>
      <h2 class="ticket__name">${FORM_NAMES[o.form]}</h2>
      <div class="ticket__facts">
        <span class="ticket__fact"><i class="ticket__bead" style="background:${g.tint}"></i>${g.name} glass</span>
        ${o.condition ? `<span class="ticket__fact">${icon.reheat()}${o.condition}</span>` : ''}
      </div>
    </div>
    ${o.number ? `<div class="ticket__stub"><span>Order <b>No. ${o.number}</b></span><span>${o.date ?? ''}</span></div>` : ''}
  </article>`;
}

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

export function streak(count: number, days: Parameters<typeof weekShelf>[0], id: string) {
  return `<div class="streak"><div class="streak__count"><span class="streak__num">${count}</span><span class="streak__word">day streak</span></div>${weekShelf(days, id)}</div>`;
}

export function beads(items: Array<[string, boolean]>) {
  return `<ul class="beads">${items.map(([w, on]) => `<li class="bead${on ? ' is-earned' : ''}"><i aria-hidden="true"></i><span>${w}</span><span class="visually-hidden">${on ? 'earned' : 'not earned'}</span></li>`).join('')}</ul>`;
}

export function avatar(name: string, tint: string, img?: string) {
  return `<span class="avatar" style="--tint:${tint}" aria-hidden="true">${img ? `<img src="${esc(img)}" alt="">` : esc(name.slice(0, 1).toUpperCase())}</span>`;
}

export function boardRow(r: { rank: number; name: string; fit: number; time: string; tint: string; you?: boolean }, form: FormKey, id: string) {
  const piece = glassSvg({ profile: attempt(form, r.fit, r.rank + 2), id: `${id}-${r.rank}`, width: 30, height: 44, pad: 1, thumb: true });
  return `<li class="row${r.you ? ' is-you' : ''}"><span class="row__rank">${r.rank}</span>${avatar(r.name, r.tint)}<span class="row__name">${r.you ? 'You' : 'u/' + esc(r.name)}</span><span class="row__piece">${piece}</span><span class="row__fit">${(r.fit * 100).toFixed(1)}%</span><span class="row__time">${r.time}</span></li>`;
}

export function tabs(items: string[], selected = 0, label = 'View') {
  return `<div class="tabs" role="tablist" aria-label="${label}" style="--n:${items.length}"><span class="tabs__thumb" style="width:calc((100% - 8px) / ${items.length});transform:translateX(${selected * 100}%)"></span>${items.map((t, i) => `<button class="tab" role="tab" type="button" aria-selected="${i === selected}">${t}</button>`).join('')}</div>`;
}

export function mouthpiece(p: number, state: 'idle' | 'blowing' | 'danger' | 'set' = 'idle') {
  const cls = state === 'blowing' ? ' is-blowing' : state === 'danger' ? ' is-blowing is-danger' : '';
  return `<button class="mouthpiece${cls}" type="button" style="--p:${p}" aria-label="Blow, hold to keep blowing" ${state === 'set' ? 'aria-disabled="true"' : ''}>
    <svg viewBox="0 0 104 104" aria-hidden="true"><circle class="track" cx="52" cy="52" r="48" fill="none" stroke-width="5"/><circle class="fill" cx="52" cy="52" r="48" fill="none" stroke-width="5" stroke-linecap="round"/></svg>
  </button>`;
}

export function furnace(tempC: number, heating = false) {
  const t = Math.max(0, Math.min(1, (tempC - 480) / (1200 - 480)));
  const st = heatState(tempC);
  return `<div class="furnace-wrap">
    <button class="furnace-btn${heating ? ' is-heating' : ''}" type="button" style="--t:${t.toFixed(3)}" aria-label="Reheat in the furnace. Glass is ${st.word.toLowerCase()}"><span class="furnace-btn__marker"></span></button>
    <div class="heatword${st.word === 'Stiffening' || st.word === 'Set' ? ' is-setting' : ''}" aria-live="polite"><b>${st.word}</b>${st.hint ? `<span>${st.hint}</span>` : ''}</div>
  </div>`;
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
