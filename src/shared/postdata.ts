// Building and reading post data. The server writes it once at post creation; the inline view
// reads it from context.postData with no request; the server reads it to know the post's day.

import type { CommissionPostData, PostData } from './api';
import { isDayKey } from './day';
import { decodeProfile, encodeProfile } from './sim/codec';
import type { Order, Outcome, QuantProfile, ReplayResult } from './sim/types';

/** Devvit caps post data at 2 KB. */
export const POST_DATA_MAX_BYTES = 2048;

/** Post data of a daily post; on community Sundays `by` names the author of the order. */
export function dailyPostData(order: Order, by?: string | null): PostData {
  return {
    kind: 'daily',
    v: 1,
    day: order.day,
    dayNumber: order.dayNumber,
    shape: order.shape,
    glass: order.glass,
    title: order.title,
    target: encodeProfile(order.target),
    ...(by ? { by } : {}),
  };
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
