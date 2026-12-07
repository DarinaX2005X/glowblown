// Every Redis key the app writes. Nothing outside this file builds key strings.
// Redis on Devvit is namespaced per installation (subreddit) and cannot list keys,
// so every key must be reachable from a day, a user id, a post id or a commission id.

import { DAYS_KEPT, type DayKey } from '../../shared/day';

/** Devvit Rules: keep user data at most ~30 days. Writes refresh the TTL of what they touch. */
export const TTL_SEC = DAYS_KEPT * 86_400;

export const K = {
  /** string: { order, by? } JSON (cache of the day's order; a community Sunday names its author). */
  order: (day: DayKey) => `order:${day}`,
  /** string: cid a moderator put on this day (overrides the weekly vote). */
  pick: (day: DayKey) => `pick:${day}`,
  /** hash: { lock: epochMs, postId } — idempotent daily post. */
  daily: (day: DayKey) => `daily:${day}`,
  /** hash: { kind, day, from?, cid? } — what a post is, for cleanup on delete and the post's day. */
  post: (postId: string) => `post:${postId}`,
  /** zset: userId -> best score of the day. */
  board: (day: DayKey) => `board:${day}`,
  /** hash: { attempts, intact } counters of the day. */
  stats: (day: DayKey) => `stats:${day}`,
  /** string: StoredPiece JSON, the player's best piece of the day. */
  piece: (day: DayKey, userId: string) => `piece:${day}:${userId}`,
  /** string: GestureLog JSON of that best piece. */
  log: (day: DayKey, userId: string) => `log:${day}:${userId}`,
  /** hash: { name, streak, bestStreak, lastDay }. */
  user: (userId: string) => `user:${userId}`,
  /** zset: day -> dayIndex, days with a stored piece. */
  shelf: (userId: string) => `shelf:${userId}`,
  /** zset: userId -> best score answering this challenge or commission post. */
  answers: (postId: string) => `answers:${postId}`,
  /** string: AnswerRecord JSON, the player's best answer to a challenge or commission post. */
  answer: (postId: string, userId: string) => `answer:${postId}:${userId}`,
  /** hash: { attempts, intact } counters of a challenge or commission post. */
  postStats: (postId: string) => `pstats:${postId}`,
  /** hash: day -> challenge postId, one challenge per player per day. */
  challenged: (userId: string) => `challenged:${userId}`,
  /** string: { userId, username, log, result } of the challenger's piece when the challenge was posted (the ghost). */
  ghost: (postId: string) => `ghost:${postId}`,
  /** hash: { lock, commentId } of the pinned Workshop talk comment of a post. */
  pin: (postId: string) => `pin:${postId}`,
  /** hash: userId -> commentId, one score comment per player per post. */
  commented: (postId: string) => `commented:${postId}`,
  /** string: epoch ms of the last attempt, short TTL. */
  rate: (userId: string) => `rate:${userId}`,
  /** string: epoch ms of the last call of an expensive operation, short TTL. */
  rateOp: (op: string, userId: string) => `rate:${op}:${userId}`,
  /** string: StoredCommission JSON, a community order. */
  comm: (cid: string) => `comm:${cid}`,
  /** zset: cid -> createdAt of commissions that compete for this Sunday. */
  commWeek: (sunday: DayKey) => `commweek:${sunday}`,
  /** hash: source day -> cid, one commission per player per source day. */
  commissioned: (userId: string) => `commissioned:${userId}`,
  /** string: mediaUrl of the player's last uploaded card, the only image the app will attach for them. */
  image: (userId: string) => `image:${userId}`,
} as const;

export function expiry(nowMs: number, seconds: number = TTL_SEC): Date {
  return new Date(nowMs + seconds * 1000);
}
