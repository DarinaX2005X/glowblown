// Posts and comments: the daily post (idempotent), challenge posts with their ghost, score comments
// under the pinned Workshop talk, flair, and cleanup when a post is deleted.

import type { ChallengeResponse, CommentResponse, PieceSummary } from '../../shared/api';
import { addDays, dayNumber, todayKey, weekday, type DayKey } from '../../shared/day';
import { noteFor } from '../../shared/content';
import { challengePostData, dailyPostData, type PostNote } from '../../shared/postdata';
import type { GestureLog, Order } from '../../shared/sim';
import type { CommentPreviewResponse, FlairResponse } from '../contract-next';
import { cleanupCommission } from './commissions';
import { Failure } from './errors';
import { getPiece, shelf, throttle, type AnswerRecord, type StoredPiece } from './game';
import { requireUser } from './guards';
import { K, TTL_SEC, expiry } from './keys';
import { ownedImage, silhouetteCard } from './media';
import { getDayOrder, getOrder } from './orders';
import { LOCK_STALE_MS, pinnedComment, tryPin } from './pin';
import { postDataSize, POST_DATA_MAX_BYTES } from './postdata';
import type { CreatedThing, Deps, Viewer } from './ports';
import type { ResolvedPost } from './post-scope';
import {
  challengeBody,
  challengeTitle,
  dailyFallback,
  dailyTitle,
  flairLabel,
  flairRank,
  scoreText,
  talkPrompt,
} from './text';

/** The customer's note for the post; a missing note never stops the day's post. */
function noteOf(order: Order): PostNote | null {
  try {
    const note = noteFor(order);
    return { by: note.customer.id, text: note.text, name: note.customer.name, role: note.customer.role };
  } catch (error) {
    console.warn('[daily] no note for the order', error instanceof Error ? error.message : error);
    return null;
  }
}

export type EnsureResult ={ status: 'created' | 'exists' | 'busy'; postId: string | null; url: string | null; day: DayKey };

/**
 * Creates the post of `day` unless it already exists. Safe to call from the hourly cron, the
 * moderator menu and install/upgrade triggers at the same time: one caller wins the lock.
 */
export async function ensureDailyPost(deps: Deps, day: DayKey, opts: { replace?: boolean } = {}): Promise<EnsureResult> {
  const { store } = deps;
  const key = K.daily(day);
  const now = deps.now();
  const existing = await store.hGetAll(key);
  if (existing.postId) {
    // A post a moderator removed (or that was deleted) does not count; `replace` skips the check.
    const gone = opts.replace ? true : await deps.reddit.postGone(existing.postId).catch(() => false);
    if (!gone) return { status: 'exists', postId: existing.postId, url: existing.url ?? null, day };
    // The lock of the earlier creation is still there; this caller takes it over.
    await store.hDel(key, ['lock']);
  } else if (existing.lock && now - Number(existing.lock) > LOCK_STALE_MS) await store.hDel(key, ['lock']);
  const won = await store.hSetNX(key, 'lock', String(now));
  if (won !== 1) return { status: 'busy', postId: null, url: null, day };
  await store.expire(key, TTL_SEC);
  let post: CreatedThing;
  let by: string | null;
  try {
    const dayOrder = await getDayOrder(deps, day);
    const order = dayOrder.order;
    by = dayOrder.by?.username ?? null;
    // the customer's note travels in the post, so the feed prints the same words as the ticket
    const postData = dailyPostData(order, by, noteOf(order));
    if (postDataSize(postData) > POST_DATA_MAX_BYTES) throw new Error('post data over 2 KB');
    const shareImageUrl = await silhouetteCard(deps, order.target, order.glass);
    post = await deps.reddit.submitDailyPost({
      title: dailyTitle(order, by),
      postData,
      textFallback: dailyFallback(order, by),
      ...(shareImageUrl ? { shareImageUrl } : {}),
    });
  } catch (error) {
    await store.hDel(key, ['lock']);
    throw error;
  }
  // Only the day's key moves: attempts and the leaderboard are keyed by day, so the old post's results stay.
  await store.hSet(key, { postId: post.id, url: post.url });
  await store.hDel(key, ['lock']);
  await store.expire(key, TTL_SEC);
  await store.hSet(K.post(post.id), { kind: 'daily', day });
  await store.expire(K.post(post.id), TTL_SEC);
  await tryPin(deps, post.id, talkPrompt(day, by, 'daily'));
  return { status: 'created', postId: post.id, url: post.url, day };
}

/**
 * Cron body: today's post plus tomorrow's order warmed in the cache. A Sunday is left alone until
 * it begins, because the vote for it stays open until then.
 */
export async function dailyTick(deps: Deps): Promise<EnsureResult> {
  const today = todayKey(deps.now());
  const result = await ensureDailyPost(deps, today);
  const tomorrow = addDays(today, 1);
  if (weekday(tomorrow) !== 6) await getOrder(deps, tomorrow);
  return result;
}

async function requirePiece(deps: Deps, day: DayKey, userId: string): Promise<StoredPiece> {
  const piece = await getPiece(deps, day, userId);
  if (!piece) throw new Failure('no_attempt', 'Finish a piece first.');
  return piece;
}

export type StoredGhost = {
  userId: string;
  username: string;
  log: GestureLog;
  score: number;
  matchPm: number;
  timeTicks: number;
  reheats: number;
  outcome: PieceSummary['outcome'];
  stars: number;
};

export async function createChallenge(deps: Deps, viewer: Viewer, day: DayKey, imageUrl: unknown): Promise<ChallengeResponse> {
  const { userId, username } = requireUser(viewer);
  const piece = await requirePiece(deps, day, userId);
  const already = await deps.store.hGet(K.challenged(userId), day);
  if (already) {
    const [postId, url] = already.split(' ');
    if (postId && url) return { ok: true, postId, url };
  }
  const own = await ownedImage(deps, viewer, imageUrl);
  const order = await getOrder(deps, day);
  const image = own ?? (await silhouetteCard(deps, piece.profile, order.glass));
  const rawLog = await deps.store.get(K.log(day, userId));
  const postData = challengePostData(order, username, piece);
  let post: CreatedThing;
  try {
    post = await deps.reddit.submitUserPost({
      title: challengeTitle(order, piece),
      postData,
      text: challengeBody(order, piece),
      ...(image ? { shareImageUrl: image } : {}),
    });
  } catch (error) {
    console.error('[challenge] submit failed', error);
    throw new Failure('not_allowed', 'Reddit did not let the app post for you. Nothing was posted.');
  }
  const { store } = deps;
  await store.hSet(K.challenged(userId), { [day]: `${post.id} ${post.url}` });
  await store.expire(K.challenged(userId), TTL_SEC);
  await store.hSet(K.post(post.id), { kind: 'challenge', day, from: userId });
  await store.expire(K.post(post.id), TTL_SEC);
  if (rawLog) {
    // The rival's run as it was when posted: the ghost the challenged player races against.
    const ghost: StoredGhost = {
      userId,
      username,
      log: JSON.parse(rawLog) as GestureLog,
      score: piece.score,
      matchPm: piece.matchPm,
      timeTicks: piece.timeTicks,
      reheats: piece.reheats,
      outcome: piece.outcome,
      stars: piece.stars,
    };
    await store.set(K.ghost(post.id), JSON.stringify(ghost), { expiration: expiry(deps.now()) });
  }
  await tryPin(deps, post.id, talkPrompt(day, null, 'challenge', username));
  return { ok: true, postId: post.id, url: post.url };
}

/** The pinned comment's prompt for a post, written before the first score comment if the pin is missing. */
export function promptFor(post: ResolvedPost, by: string | null): string {
  if (post.kind === 'commission') return talkPrompt(post.day, post.rec.by, 'commission');
  if (post.kind === 'challenge') {
    const from = post.data?.kind === 'challenge' ? post.data.from.username : undefined;
    return talkPrompt(post.day, null, 'challenge', from);
  }
  return talkPrompt(post.day, by, 'daily');
}

/** The piece a player answers a post with: the day's best, or the best answer to a commission. */
export async function pieceFor(deps: Deps, viewer: { userId: string }, post: ResolvedPost, day: DayKey): Promise<PieceSummary> {
  const piece = await findPiece(deps, viewer.userId, post, day);
  if (!piece) throw new Failure('no_attempt', 'Finish a piece first.');
  return piece;
}

export async function findPiece(deps: Deps, userId: string, post: ResolvedPost, day: DayKey): Promise<PieceSummary | null> {
  if (post.kind === 'commission') {
    const raw = await deps.store.get(K.answer(post.postId, userId));
    if (!raw) return null;
    const a = JSON.parse(raw) as AnswerRecord;
    return {
      day: post.rec.order.day,
      dayNumber: dayNumber(post.rec.order.day),
      shape: post.rec.order.shape,
      title: post.rec.order.title,
      outcome: a.outcome,
      stars: a.stars,
      score: a.score,
      matchPm: a.matchPm,
      wallPm: a.wallPm,
      timeTicks: a.timeTicks,
      reheats: a.reheats,
      profile: a.profile,
      at: a.at,
    };
  }
  const stored = await getPiece(deps, day, userId);
  if (!stored) return null;
  const { username: _username, ...piece } = stored;
  return piece;
}

/** Exactly the text a score comment would carry, for the preview sheet. */
export async function commentPreview(deps: Deps, viewer: Viewer, post: ResolvedPost, day: DayKey): Promise<CommentPreviewResponse> {
  const { userId } = requireUser(viewer);
  const by = (await getDayOrder(deps, post.day)).by?.username ?? null;
  const piece = await pieceFor(deps, { userId }, post, day);
  return { ok: true, text: scoreText(piece), prompt: promptFor(post, by) };
}

export async function commentScore(
  deps: Deps,
  viewer: Viewer,
  post: ResolvedPost,
  day: DayKey,
  imageUrl: unknown
): Promise<CommentResponse> {
  const { userId } = requireUser(viewer);
  if (!post.postId) throw new Failure('bad_request', 'Open a Glowblown post to comment.');
  const postId = post.postId;
  const piece = await pieceFor(deps, { userId }, post, day);
  const done = await deps.store.hGet(K.commented(postId), userId);
  if (done) {
    const [commentId, url] = done.split(' ');
    if (commentId && url) return { ok: true, commentId, url };
  }
  const image = await ownedImage(deps, viewer, imageUrl);
  await throttle(deps, 'comment', viewer, 3000, 'Easy on the bench. Try again in a few seconds.');
  const by = (await getDayOrder(deps, post.day)).by?.username ?? null;
  const parent = await pinnedComment(deps, postId, promptFor(post, by));
  let reply: CreatedThing;
  try {
    reply = await deps.reddit.submitUserReply(parent, scoreText(piece), image);
  } catch (error) {
    console.error('[comment] submit failed', error);
    throw new Failure('not_allowed', 'Reddit did not let the app comment for you. Nothing was posted.');
  }
  await deps.store.hSet(K.commented(postId), { [userId]: `${reply.id} ${reply.url}` });
  await deps.store.expire(K.commented(postId), TTL_SEC);
  return { ok: true, commentId: reply.id, url: reply.url };
}

export { flairRank };

export async function setFlair(deps: Deps, viewer: Viewer): Promise<FlairResponse> {
  const { userId, username } = requireUser(viewer);
  const pieces = await shelf(deps, userId);
  if (pieces.length === 0) throw new Failure('no_attempt', 'Finish a piece first.');
  const whole = pieces.filter((p) => p.outcome === 'intact').length;
  const text = flairLabel(whole);
  try {
    await deps.reddit.setUserFlair(username, text);
  } catch (error) {
    console.error('[flair] failed', error);
    throw new Failure('not_allowed', 'This community does not allow the app to set flair.');
  }
  return { ok: true, text, rank: flairRank(whole), pieces: whole };
}

/** Every key scoped to a post: its answers and their records. Called with the ids read before deleting. */
async function dropAnswers(deps: Deps, postId: string): Promise<void> {
  const answered = await deps.store.zRange(K.answers(postId), 0, -1, { by: 'rank' });
  if (answered.length > 0) await deps.store.del(...answered.map((m) => K.answer(postId, m.member)));
  await deps.store.del(K.answers(postId), K.postStats(postId));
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
    await store.del(K.ghost(postId));
  }
  if (meta.kind === 'commission' && meta.cid) await cleanupCommission(deps, meta.cid);
  await dropAnswers(deps, postId);
  await store.del(K.post(postId), K.pin(postId), K.commented(postId));
}
