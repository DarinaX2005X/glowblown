// Every Redis key the app writes. Nothing outside this file builds key strings.
// Redis on Devvit is namespaced per installation (subreddit) and cannot list keys,
// so every key must be reachable from a day, a user id or a post id.

import { DAYS_KEPT, type DayKey } from '../../shared/day';

/** Devvit Rules: keep user data at most ~30 days. Writes refresh the TTL of what they touch. */
export const TTL_SEC = DAYS_KEPT * 86_400;

export const K = {
  /** string: Order JSON (cache of generateOrder). */
  order: (day: DayKey) => `order:${day}`,
  /** hash: { lock: epochMs, postId } — idempotent daily post. */
  daily: (day: DayKey) => `daily:${day}`,
  /** hash: { kind, day, from? } — what a post is, for cleanup on delete. */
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
  /** zset: userId -> best score answering this challenge post. */
  answers: (postId: string) => `answers:${postId}`,
  /** hash: day -> challenge postId, one challenge per player per day. */
  challenged: (userId: string) => `challenged:${userId}`,
  /** hash: { lock, commentId } of the pinned score thread of a post. */
  pin: (postId: string) => `pin:${postId}`,
  /** hash: userId -> commentId, one score comment per player per post. */
  commented: (postId: string) => `commented:${postId}`,
  /** string: epoch ms of the last attempt, short TTL. */
  rate: (userId: string) => `rate:${userId}`,
} as const;

export function expiry(nowMs: number, seconds: number = TTL_SEC): Date {
  return new Date(nowMs + seconds * 1000);
}
