// Which post a request comes from and what it plays. The day or the commission always comes from the
// post (its post data, then the post record), never from the client.

import { todayKey, isDayKey, type DayKey } from '../../shared/day';
import type { PostData } from '../contract-next';
import { loadCommission, type StoredCommission } from './commission-store';
import { Failure } from './errors';
import type { PlayScope } from './game';
import { K } from './keys';
import type { Deps } from './ports';

export type ResolvedPost =
  | { kind: 'daily'; day: DayKey; postId: string | null; data: PostData | null }
  | { kind: 'challenge'; day: DayKey; postId: string | null; data: PostData | null }
  | { kind: 'commission'; day: DayKey; postId: string; rec: StoredCommission }
  | { kind: 'unknown'; day: DayKey; postId: string | null };

async function commissionPost(deps: Deps, postId: string, cid: string): Promise<ResolvedPost> {
  const rec = await loadCommission(deps.store, cid);
  if (!rec) throw new Failure('not_found', 'This order is no longer on the bench.');
  return { kind: 'commission', day: rec.order.day, postId, rec };
}

export async function resolvePost(deps: Deps): Promise<ResolvedPost> {
  const ctx = deps.ctx();
  const data = ctx.postData;
  if (data?.kind === 'commission') {
    if (!ctx.postId) return { kind: 'unknown', day: todayKey(deps.now()), postId: null };
    return commissionPost(deps, ctx.postId, data.cid);
  }
  if (data) return { kind: data.kind, day: data.day, postId: ctx.postId, data };
  if (ctx.postId) {
    const meta = await deps.store.hGetAll(K.post(ctx.postId));
    if (meta.kind === 'commission' && meta.cid) return commissionPost(deps, ctx.postId, meta.cid);
    if (meta.day && isDayKey(meta.day) && (meta.kind === 'daily' || meta.kind === 'challenge')) {
      return { kind: meta.kind, day: meta.day, postId: ctx.postId, data: null };
    }
  }
  return { kind: 'unknown', day: todayKey(deps.now()), postId: ctx.postId };
}

export function playScope(post: ResolvedPost): PlayScope {
  if (post.kind === 'commission') return { kind: 'commission', postId: post.postId, rec: post.rec };
  return {
    kind: 'day',
    day: post.kind === 'unknown' ? null : post.day,
    challengePostId: post.kind === 'challenge' ? post.postId : null,
  };
}
