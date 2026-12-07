// Building and reading post data. The server writes it once at post creation; the inline view
// reads it from context.postData with no request; the server reads it to know the post's day.

import type { CommissionPostData, PostData } from './api';
import { isDayKey } from './day';
import { decodeProfile, encodeProfile } from './sim/codec';
import type { ColorKey, Order, Outcome, QuantProfile, ReplayResult, Technique, Theme } from './sim/types';

/** Devvit caps post data at 2 KB. */
export const POST_DATA_MAX_BYTES = 2048;

/**
 * The customer's note on the day's order, as `noteFor(order)` wrote it at post creation, with the
 * signature printed under it (so the feed needs none of the shop's content to show it).
 */
export type PostNote = { by: string; text: string; name?: string; role?: string };

/**
 * Optional facts of a daily post that the feed shows without a request: the customer's note, the
 * day's theme and technique signs, the stripes on the gather. Old posts simply lack them.
 */
export type DailyExtras = {
  note?: PostNote;
  theme?: Theme;
  techniques?: Technique[];
  stripes?: { count: number; color: ColorKey };
};

const NOTE_MAX = 400;
const NAME_MAX = 80;

function signed(note: PostNote): PostNote {
  return {
    by: note.by,
    text: note.text.slice(0, NOTE_MAX),
    ...(note.name ? { name: note.name.slice(0, NAME_MAX) } : {}),
    ...(note.role ? { role: note.role.slice(0, NAME_MAX) } : {}),
  };
}
const THEMES: readonly Theme[] = ['breath', 'fire', 'jacks', 'gravity', 'spin', 'master', 'commission', 'apprentice', 'free'];
const TECHNIQUES: readonly Technique[] = ['breath', 'spin', 'fire', 'jacks', 'tilt', 'marver'];
const COLORS: readonly ColorKey[] = ['clear', 'sea', 'cobalt', 'amber', 'ruby', 'smoke', 'opal'];

/** Post data of a daily post; on community Sundays `by` names the author of the order. */
export function dailyPostData(order: Order, by?: string | null, note?: PostNote | null): PostData {
  const extras: DailyExtras = {
    theme: order.theme,
    techniques: order.techniques.slice(0, 6),
    ...(order.stripes ? { stripes: { count: order.stripes.count, color: order.stripes.color } } : {}),
    ...(note && note.text ? { note: signed(note) } : {}),
  };
  const data: Extract<PostData, { kind: 'daily' }> & DailyExtras = {
    kind: 'daily',
    v: 1,
    day: order.day,
    dayNumber: order.dayNumber,
    shape: order.shape,
    glass: order.glass,
    title: order.title,
    target: encodeProfile(order.target),
    ...(by ? { by } : {}),
    ...extras,
  };
  return data;
}

/** The optional facts of a post, each checked; anything malformed is left out. */
export function readExtras(post: PostData | null): DailyExtras {
  if (!post || post.kind !== 'daily') return {};
  const d = post as PostData & Record<string, unknown>;
  const out: DailyExtras = {};
  const note = d.note as Record<string, unknown> | undefined;
  if (note && typeof note.by === 'string' && typeof note.text === 'string' && note.text.length > 0) {
    out.note = signed({
      by: note.by,
      text: note.text,
      ...(typeof note.name === 'string' ? { name: note.name } : {}),
      ...(typeof note.role === 'string' ? { role: note.role } : {}),
    });
  }
  if (typeof d.theme === 'string' && (THEMES as readonly string[]).includes(d.theme)) out.theme = d.theme as Theme;
  if (Array.isArray(d.techniques)) {
    const t = d.techniques.filter((x): x is Technique => typeof x === 'string' && (TECHNIQUES as readonly string[]).includes(x));
    if (t.length > 0) out.techniques = t;
  }
  const s = d.stripes as Record<string, unknown> | undefined;
  if (s && typeof s.count === 'number' && s.count > 0 && s.count <= 12 && typeof s.color === 'string' && (COLORS as readonly string[]).includes(s.color)) {
    out.stripes = { count: Math.round(s.count), color: s.color as ColorKey };
  }
  return out;
}

export function commissionPostData(
  order: Order,
  cid: string,
  by: string,
  result: Pick<ReplayResult, 'score' | 'timeTicks' | 'matchPm'>
): CommissionPostData {
  return {
    kind: 'commission',
    v: 1,
    day: order.day,
    dayNumber: order.dayNumber,
    shape: order.shape,
    glass: order.glass,
    title: order.title,
    target: encodeProfile(order.target),
    cid,
    from: { username: by },
    score: result.score,
    timeTicks: result.timeTicks,
    matchPm: result.matchPm,
  };
}

export function challengePostData(
  order: Order,
  from: string,
  piece: { profile: QuantProfile; score: number; stars: number; matchPm: number; outcome: Outcome }
): PostData {
  return {
    kind: 'challenge',
    v: 1,
    day: order.day,
    dayNumber: order.dayNumber,
    shape: order.shape,
    glass: order.glass,
    title: order.title,
    target: encodeProfile(order.target),
    from: { username: from },
    piece: encodeProfile(piece.profile),
    score: piece.score,
    stars: piece.stars,
    matchPm: piece.matchPm,
    outcome: piece.outcome,
  };
}

export function postDataSize(data: PostData): number {
  return new TextEncoder().encode(JSON.stringify(data)).length;
}

/** Accepts only well-formed post data of a known kind; anything else is null. */
export function parsePostData(raw: unknown): PostData | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (d.v !== 1 || !isDayKey(d.day) || typeof d.title !== 'string') return null;
  if (!decodeProfile(d.target)) return null;
  if (d.kind === 'daily') return raw as PostData;
  if (d.kind === 'challenge') {
    const from = d.from as Record<string, unknown> | undefined;
    if (!from || typeof from.username !== 'string' || !decodeProfile(d.piece)) return null;
    if (typeof d.score !== 'number' || typeof d.stars !== 'number') return null;
    return raw as PostData;
  }
  if (d.kind === 'commission') {
    const from = d.from as Record<string, unknown> | undefined;
    if (typeof d.cid !== 'string' || !from || typeof from.username !== 'string') return null;
    return raw as PostData;
  }
  return null;
}
