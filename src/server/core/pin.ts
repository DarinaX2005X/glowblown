// The pinned "Workshop talk" comment of a post: one per post, created by the app account, stickied.
// Score comments of players are replies to it. Creation is idempotent (lock, then comment id).

import { Failure } from './errors';
import { K, TTL_SEC } from './keys';
import type { Deps } from './ports';
import { pinText } from './text';

/** A lock older than this is considered abandoned (the request that took it died). */
export const LOCK_STALE_MS = 120_000;

/** Id of the post's pinned comment, creating it from `prompt` the first time. */
export async function pinnedComment(deps: Deps, postId: string, prompt: string): Promise<string> {
  const { store } = deps;
  const key = K.pin(postId);
  const now = deps.now();
  const existing = await store.hGetAll(key);
  if (existing.commentId) return existing.commentId;
  if (existing.lock && now - Number(existing.lock) > LOCK_STALE_MS) await store.hDel(key, ['lock']);
  if ((await store.hSetNX(key, 'lock', String(now))) !== 1) {
    throw new Failure('rate_limited', 'The workshop talk is being set up. Try again in a moment.');
  }
  await store.expire(key, TTL_SEC);
  try {
    const id = await deps.reddit.submitPinnedComment(postId, pinText(prompt));
    await store.hSet(key, { commentId: id });
    await store.expire(key, TTL_SEC);
    return id;
  } catch (error) {
    await store.hDel(key, ['lock']);
    throw error;
  }
}

/** Best effort right after a post is made: a missing pinned comment is repaired by the first score comment. */
export async function tryPin(deps: Deps, postId: string, prompt: string): Promise<void> {
  try {
    await pinnedComment(deps, postId, prompt);
  } catch (error) {
    console.error('[pin] workshop talk not created', error);
  }
}
