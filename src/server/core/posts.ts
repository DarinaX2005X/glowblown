// Posts and comments: the daily post (idempotent), challenge posts, score comments, flair,
// and cleanup when a post is deleted.

import type { ChallengeResponse, CommentResponse, FlairResponse } from '../../shared/api';
import { addDays, todayKey, type DayKey } from '../../shared/day';
import { challengePostData, dailyPostData, postDataSize, POST_DATA_MAX_BYTES } from '../../shared/postdata';
import { TICK_HZ } from '../../shared/sim';
import { Failure } from './errors';
import { getOrder, getPiece, shelf, type StoredPiece } from './game';
import { K, TTL_SEC } from './keys';
import type { CreatedThing, Deps, Viewer } from './ports';

/** A lock older than this is considered abandoned (the request that took it died). */
const LOCK_STALE_MS = 120_000;

export type EnsureResult = { status: 'created' | 'exists' | 'busy'; postId: string | null; url: string | null; day: DayKey };

function stars(n: number): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
}

function clock(ticks: number): string {
  const s = Math.round(ticks / TICK_HZ);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Creates the post of `day` unless it already exists. Safe to call from the hourly cron, the
 * moderator menu and install/upgrade triggers at the same time: one caller wins the lock.
 */
export async function ensureDailyPost(deps: Deps, day: DayKey): Promise<EnsureResult> {
  const { store } = deps;
  const key = K.daily(day);
  const now = deps.now();
  const existing = await store.hGetAll(key);
  if (existing.postId) return { status: 'exists', postId: existing.postId, url: existing.url ?? null, day };
  if (existing.lock && now - Number(existing.lock) > LOCK_STALE_MS) await store.hDel(key, ['lock']);
  const won = await store.hSetNX(key, 'lock', String(now));
  if (won !== 1) return { status: 'busy', postId: null, url: null, day };
  let post: CreatedThing;
  try {
    const order = await getOrder(deps, day);
    const postData = dailyPostData(order);
    if (postDataSize(postData) > POST_DATA_MAX_BYTES) throw new Error('post data over 2 KB');
    post = await deps.reddit.submitDailyPost({
      title: `Gaffer #${order.dayNumber} · ${order.title}`,
      postData,
      textFallback:
        `Today's order: ${order.title} in ${order.glass} glass. ` +
        'Open this post in the Reddit app or on the new Reddit site to play.',
    });
  } catch (error) {
    await store.hDel(key, ['lock']);
    throw error;
  }
  await store.hSet(key, { postId: post.id, url: post.url });
  await store.expire(key, TTL_SEC);
  await store.hSet(K.post(post.id), { kind: 'daily', day });
  await store.expire(K.post(post.id), TTL_SEC);
  return { status: 'created', postId: post.id, url: post.url, day };
}

/** Cron body: today's post plus tomorrow's order warmed in the cache. */
export async function dailyTick(deps: Deps): Promise<EnsureResult> {
  const today = todayKey(deps.now());
  const result = await ensureDailyPost(deps, today);
  await getOrder(deps, addDays(today, 1));
  return result;
}

function requireUser(viewer: Viewer): { userId: string; username: string } {
  if (!viewer.userId || !viewer.username) throw new Failure('not_logged_in', 'Log in to Reddit to do this.');
  return { userId: viewer.userId, username: viewer.username };
}

async function requirePiece(deps: Deps, day: DayKey, userId: string): Promise<StoredPiece> {
  const piece = await getPiece(deps, day, userId);
  if (!piece) throw new Failure('no_attempt', 'Finish a piece first.');
  return piece;
}

export async function createChallenge(deps: Deps, viewer: Viewer, day: DayKey): Promise<ChallengeResponse> {
  const { userId, username } = requireUser(viewer);
  const piece = await requirePiece(deps, day, userId);
  const already = await deps.store.hGet(K.challenged(userId), day);
  if (already) {
    const [postId, url] = already.split(' ');
    if (postId && url) return { ok: true, postId, url };
  }
  const order = await getOrder(deps, day);
  const postData = challengePostData(order, username, piece);
  const title =
    `I blew a ${order.title.toLowerCase()} ${stars(piece.stars)} ${Math.round(piece.matchPm / 10)}% · ` +
    `Can you blow a better one? · Gaffer #${order.dayNumber}`;
  let post: CreatedThing;
  try {
    post = await deps.reddit.submitChallengePost({ title, postData, text: title });
  } catch (error) {
    console.error('[challenge] submit failed', error);
    throw new Failure('not_allowed', 'Reddit did not let the app post for you. Nothing was posted.');
  }
  await deps.store.hSet(K.challenged(userId), { [day]: `${post.id} ${post.url}` });
  await deps.store.expire(K.challenged(userId), TTL_SEC);
  await deps.store.hSet(K.post(post.id), { kind: 'challenge', day, from: userId });
  await deps.store.expire(K.post(post.id), TTL_SEC);
  return { ok: true, postId: post.id, url: post.url };
}

const PIN_TEXT =
  'Scores of this post live in replies to this comment. ' +
  'Players add theirs with the “Comment my score” button after a piece.';

async function pinnedComment(deps: Deps, postId: string): Promise<string> {
  const { store } = deps;
  const key = K.pin(postId);
  const now = deps.now();
  const existing = await store.hGetAll(key);
  if (existing.commentId) return existing.commentId;
  if (existing.lock && now - Number(existing.lock) > LOCK_STALE_MS) await store.hDel(key, ['lock']);
  if ((await store.hSetNX(key, 'lock', String(now))) !== 1) {
    throw new Failure('rate_limited', 'The score thread is being set up. Try again in a moment.');
  }
  try {
    const id = await deps.reddit.submitPinnedComment(postId, PIN_TEXT);
    await store.hSet(key, { commentId: id });
    await store.expire(key, TTL_SEC);
    return id;
  } catch (error) {
    await store.hDel(key, ['lock']);
    throw error;
  }
}

export async function commentScore(
  deps: Deps,
  viewer: Viewer,
  postId: string | null,
  day: DayKey
): Promise<CommentResponse> {
  const { userId } = requireUser(viewer);
  if (!postId) throw new Failure('bad_request', 'Open a Gaffer post to comment.');
  const piece = await requirePiece(deps, day, userId);
  const done = await deps.store.hGet(K.commented(postId), userId);
  if (done) {
    const [commentId, url] = done.split(' ');
    if (commentId && url) return { ok: true, commentId, url };
  }
  const parent = await pinnedComment(deps, postId);
  const text =
    `Gaffer #${piece.dayNumber} · ${piece.title}: ${Math.round(piece.matchPm / 10)}% match ${stars(piece.stars)}, ` +
    `${piece.reheats} reheat${piece.reheats === 1 ? '' : 's'}, ${clock(piece.timeTicks)}` +
    (piece.outcome === 'intact' ? '' : ` (${piece.outcome})`);
  let reply: CreatedThing;
  try {
    reply = await deps.reddit.submitUserReply(parent, text);
  } catch (error) {
    console.error('[comment] submit failed', error);
    throw new Failure('not_allowed', 'Reddit did not let the app comment for you. Nothing was posted.');
  }
  await deps.store.hSet(K.commented(postId), { [userId]: `${reply.id} ${reply.url}` });
  await deps.store.expire(K.commented(postId), TTL_SEC);
  return { ok: true, commentId: reply.id, url: reply.url };
}

export function flairText(intactDays: number): string {
  if (intactDays >= 10) return 'Master Gaffer';
  if (intactDays >= 3) return 'Gaffer';
  return 'Apprentice';
}

export async function setFlair(deps: Deps, viewer: Viewer): Promise<FlairResponse> {
  const { userId, username } = requireUser(viewer);
  const pieces = await shelf(deps, userId);
  if (pieces.length === 0) throw new Failure('no_attempt', 'Finish a piece first.');
  const text = flairText(pieces.filter((p) => p.outcome === 'intact').length);
  try {
    await deps.reddit.setUserFlair(username, text);
  } catch (error) {
    console.error('[flair] failed', error);
    throw new Failure('not_allowed', 'This community does not allow the app to set flair.');
  }
  return { ok: true, text };
}

/** onPostDelete: drop everything scoped to the post. Per-user pieces expire with their TTL. */
export async function cleanupPost(deps: Deps, postId: string): Promise<void> {
  const { store } = deps;
  const meta = await store.hGetAll(K.post(postId));
  if (meta.kind === 'daily' && meta.day) {
    const daily = await store.hGetAll(K.daily(meta.day));
    if (daily.postId === postId) await store.del(K.daily(meta.day));
  }
  if (meta.kind === 'challenge' && meta.from && meta.day) {
    await store.hDel(K.challenged(meta.from), [meta.day]);
  }
  await store.del(K.post(postId), K.pin(postId), K.commented(postId), K.answers(postId));
}
