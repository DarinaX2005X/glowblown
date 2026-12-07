// Post data of the posts this server creates, including the commission kind that the shared
// helpers do not know yet. When MAIN folds the contract into src/shared/postdata.ts these
// functions move there unchanged.

import { dayNumber, isDayKey, type DayKey } from '../../shared/day';
import { decodeProfile, encodeProfile } from '../../shared/sim/codec';
import type { Order, ReplayResult } from '../../shared/sim/types';
import { dailyPostData, parsePostData } from '../../shared/postdata';
import type { CommissionPostData, PostData } from '../contract-next';

export { POST_DATA_MAX_BYTES } from '../../shared/postdata';

export function postDataSize(data: PostData): number {
  return new TextEncoder().encode(JSON.stringify(data)).length;
}

export function dailyPostDataFor(order: Order, by: string | null): PostData {
  const base = dailyPostData(order) as Extract<PostData, { kind: 'daily' }>;
  return by ? { ...base, by } : base;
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
    dayNumber: dayNumber(order.day),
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

/** Accepts well-formed post data of a known kind (daily, challenge, commission); anything else is null. */
export function parsePostDataNext(raw: unknown): PostData | null {
  const base = parsePostData(raw);
  if (base) return base;
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (d.kind !== 'commission' || d.v !== 1 || !isDayKey(d.day as DayKey)) return null;
  const from = d.from as Record<string, unknown> | undefined;
  if (typeof d.cid !== 'string' || typeof d.title !== 'string' || !decodeProfile(d.target)) return null;
  if (!from || typeof from.username !== 'string') return null;
  return raw as CommissionPostData;
}
