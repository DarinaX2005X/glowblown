// Small shared readings for the screens after the piece: the result, the shelf and the log.
// Everything here turns records into words and kit drawings; nothing talks to the server.

import type { GlassKey, Profile } from '@kit/object/profiles';
import { GLASS_INFO, TICK_HZ, type GlassId, type Outcome, type QuantProfile } from '../../shared/sim';
import { quantDraw } from '../game/hud/readout';

/** 0:24 */
export function clock(ticks: number): string {
  const s = Math.round(ticks / TICK_HZ);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 91.4% for rows and tape; the master's mark on the order rounds to whole percent. */
export const fitPct = (matchPm: number) => `${(matchPm / 10).toFixed(1)}%`;

/** The master's remark, written at the top of the returned order. */
export const REMARK: Record<Outcome, string> = {
  intact: 'Whole and clear',
  cracked: 'Cracked as it cooled',
  shattered: 'Shattered as it cooled',
  burst: 'The bubble burst',
  dropped: 'It slid off the pipe',
  unfinished: 'It set on the pipe',
};

/**
 * What the first piece is, said in words instead of a fit figure: blown past the order's line,
 * still short of it, or close. Compares the volume each silhouette holds.
 */
export function sizeAgainst(piece: QuantProfile, order: QuantProfile): 'over' | 'under' | 'close' {
  const vol = (q: QuantProfile) => {
    const p = quantDraw(q);
    let v = 0;
    for (let i = 1; i < p.rings.length; i++) {
      const a = p.rings[i - 1]!;
      const b = p.rings[i]!;
      const r = (a.r + b.r) / 2;
      v += r * r * Math.abs(b.y - a.y);
    }
    return v;
  };
  const k = vol(piece) / Math.max(1e-6, vol(order));
  return k > 1.3 ? 'over' : k < 0.7 ? 'under' : 'close';
}

/** The apprentice's first piece, said as what came out (no figure on the first try). */
export const FIRST_WORD: Record<'over' | 'under' | 'close', [string, string]> = {
  over: ['Blown past the line', 'Lighter breaths next time stop it at the drawing'],
  under: ['A small one', 'Longer breaths next time fill the drawing'],
  close: ['Close to the drawing', 'That is the whole job: the shape on the order'],
};

/** Glass that came off the pipe whole enough to stand somewhere. */
export const stands = (o: Outcome) => o === 'intact' || o === 'cracked' || o === 'shattered';

/** A quantized silhouette as the kit draws it (cm, mouth at y = 0). */
export function kitProfile(q: QuantProfile): Profile {
  return quantDraw(q);
}

/**
 * One scale (px per cm) for pieces that stand together, so a tall cylinder stands taller than a bowl:
 * the largest that lets every piece fit a box of w × h.
 */
export function commonScale(pieces: Profile[], w: number, h: number, pad: number): number {
  let s = Infinity;
  for (const p of pieces) {
    const rmax = Math.max(0.3, ...p.rings.map((r) => r.r));
    s = Math.min(s, (w - pad * 2) / (rmax * 2), (h - pad * 2 - 6) / Math.max(0.5, p.length));
  }
  return Number.isFinite(s) ? s : 1;
}

/** The box a piece takes at a given scale (the kit's glassSvg then draws it at exactly that scale). */
export function boxAt(p: Profile, s: number, pad: number): { width: number; height: number } {
  const rmax = Math.max(0.3, ...p.rings.map((r) => r.r));
  return { width: Math.ceil(rmax * 2 * s + pad * 2), height: Math.ceil(Math.max(0.5, p.length) * s + pad * 2 + 6) };
}

/** The kit's colour of a sort of glass (records written before the sort was kept read as clear). */
export function glassKey(glass: GlassId | undefined): GlassKey {
  return glass ? GLASS_INFO[glass].color : 'clear';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "Dec 9" from 2026-12-09. */
export function shortDate(day: string): string {
  const [, m, d] = day.split('-');
  return `${MONTHS[Number(m) - 1] ?? ''} ${Number(d)}`;
}

/** "Wed, Dec 9". */
export function weekdayDate(day: string, weekday: number): string {
  return `${WEEKDAYS[weekday] ?? ''}, ${shortDate(day)}`;
}

export const WEEKDAY_LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const html = (s: string) => ({ __html: s });

/**
 * Keys inside a layer over the workshop stay in it: Escape closes it, and the workshop's own keys
 * (R blows again, Space blows) do not reach the scene underneath. M still mutes.
 */
export function layerKeys(onClose: () => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key.toLowerCase() !== 'm') e.stopPropagation();
  };
}
