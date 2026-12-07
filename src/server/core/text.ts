// Words the server puts on Reddit: post titles, the score line with the piece drawn in blocks,
// the Workshop talk prompts, flair. Plain strings, no I/O.

import { weekday, type DayKey } from '../../shared/day';
import { PROFILE_MAX_LENGTH, PROFILE_MAX_RADIUS, TICK_HZ, type Order, type QuantProfile } from '../../shared/sim';
import type { PieceSummary } from '../../shared/api';
import type { TechniqueId } from '../contract-next';

export const TECHNIQUES: readonly TechniqueId[] = ['breath', 'fire', 'jacks', 'gravity', 'spin', 'master', 'commission'];

export function techniqueOfDay(day: DayKey): TechniqueId {
  return TECHNIQUES[weekday(day)] ?? 'breath';
}

export function stars(n: number): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
}

export function clock(ticks: number): string {
  const s = Math.round(ticks / TICK_HZ);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const BLOCKS = '▁▂▃▄▅▆▇█';

/**
 * The piece as a row of blocks, pipe end first: each column is the mean outer radius of a slice of
 * the occupied part of the profile, scaled to the widest slice. "▁▃▆█▆▃▁" is a bulb, "▂▂▂▂█▇█" a flask.
 */
export function blockProfile(profile: QuantProfile, columns = 12): string {
  const r = profile.r;
  let last = -1;
  for (let i = 0; i < r.length; i++) if ((r[i] ?? 0) > 4) last = i;
  if (last < 1) return '▁'.repeat(columns);
  const used = r.slice(0, last + 1);
  const means: number[] = [];
  for (let c = 0; c < columns; c++) {
    const from = Math.floor((c * used.length) / columns);
    const to = Math.max(from + 1, Math.floor(((c + 1) * used.length) / columns));
    let sum = 0;
    for (let i = from; i < to; i++) sum += used[i] ?? 0;
    means.push(sum / (to - from));
  }
  const widest = Math.max(...means, 1);
  return means.map((m) => BLOCKS[Math.min(BLOCKS.length - 1, Math.round((m / widest) * (BLOCKS.length - 1)))]).join('');
}

/** A plain name for a free-form piece, from its proportions: the order of a Free blow needs one. */
export function pieceTitle(profile: QuantProfile): string {
  const r = profile.r.map((v) => (v / 255) * PROFILE_MAX_RADIUS);
  let peak = 0;
  for (let i = 1; i < r.length; i++) if ((r[i] ?? 0) > (r[peak] ?? 0)) peak = i;
  const widest = r[peak] ?? 0;
  if (widest <= 0) return 'Free form';
  const length = (profile.len / 255) * PROFILE_MAX_LENGTH;
  const neck = r.slice(2, Math.max(2, peak - 2)).some((v) => v < widest * 0.45);
  if (neck && peak >= 10) return 'Bottle';
  const aspect = length / (2 * widest);
  if (aspect < 0.75) return 'Wide bowl';
  if (aspect > 1.5) return 'Tall vase';
  return 'Round bubble';
}

/** "Glowblown No. 3 · Long-neck flask · 91% · 2 heats" and the piece below it. */
export function scoreText(piece: PieceSummary): string {
  const outcome = piece.outcome === 'intact' ? '' : ` (${piece.outcome})`;
  return (
    `Glowblown No. ${piece.dayNumber} · ${piece.title} · ${Math.round(piece.matchPm / 10)}% · ` +
    `${piece.reheats} heat${piece.reheats === 1 ? '' : 's'}${outcome}\n\n` +
    `${blockProfile(piece.profile)} ${stars(piece.stars)} ${clock(piece.timeTicks)}`
  );
}

export function dailyTitle(order: Order, by: string | null): string {
  return `Glowblown #${order.dayNumber} · ${order.title}${by ? ` · Order by u/${by}` : ''}`;
}

export function dailyFallback(order: Order, by: string | null): string {
  return (
    `Today's order${by ? ` from u/${by}` : ''}: ${order.title} in ${order.glass} glass. ` +
    'Open this post in the Reddit app or on the new Reddit site to play.'
  );
}

export function challengeTitle(order: Order, piece: PieceSummary): string {
  return (
    `I blew a ${order.title.toLowerCase()} ${stars(piece.stars)} ${Math.round(piece.matchPm / 10)}% · ` +
    `Can you blow a better one? · Glowblown #${order.dayNumber}`
  );
}

export function challengeBody(order: Order, piece: PieceSummary): string {
  return `${challengeTitle(order, piece)}\n\n${blockProfile(piece.profile)}`;
}

export function commissionTitle(order: Order, by: string): string {
  return `u/${by}'s order: blow my ${order.title.toLowerCase()}`;
}

export function commissionBody(order: Order, by: string, profile: QuantProfile): string {
  return `${commissionTitle(order, by)}\n\n${blockProfile(profile)}\n\nThis piece was blown on a real glass simulation: it holds together, so the order can be filled.`;
}

/** Prompt of the pinned Workshop talk comment, by the technique of the day. */
export function talkPrompt(day: DayKey, by: string | null, kind: 'daily' | 'challenge' | 'commission', from?: string): string {
  if (kind === 'challenge') return `Can you beat u/${from ?? 'them'}? Say how you shaped the body.`;
  if (kind === 'commission') return `u/${by ?? 'a player'} blew this piece first. How would you get its shape?`;
  switch (techniqueOfDay(day)) {
    case 'breath':
      return 'How long did you hold the breath before you let go?';
    case 'fire':
      return 'When did you call Sal, and how many embers did you spend?';
    case 'jacks':
      return 'Where did you put the jacks to get the neck?';
    case 'gravity':
      return 'How far did you tilt the pipe, and when did you straighten it?';
    case 'spin':
      return 'How hard did you spin to open the rim?';
    case 'master':
      return 'Which technique went first, and why?';
    case 'commission':
      return by ? `u/${by} asked for this one. How would you have blown it?` : 'No order from the community yet. How would you have blown it?';
  }
}

export function pinText(prompt: string): string {
  return (
    `**Workshop talk:** ${prompt}\n\n` +
    'Post your result here with the “Comment my score” button after a piece, or just tell the shop how you did it.'
  );
}

export function flairRank(wholePieces: number): string {
  if (wholePieces >= 10) return 'Master Gaffer';
  if (wholePieces >= 3) return 'Gaffer';
  return 'Apprentice';
}

/** Flair text: rank and the number of whole pieces, e.g. "Gaffer · 5 pieces". */
export function flairLabel(wholePieces: number): string {
  return `${flairRank(wholePieces)} · ${wholePieces} piece${wholePieces === 1 ? '' : 's'}`;
}
