// Ghost race: the gesture log of an opponent that the player races in real time. Challenge posts
// carry their challenger's run, commission posts their author's, daily posts the first place or the
// master's reference.

import type { GestureLog } from '../../shared/sim';
import type { GhostResponse } from '../contract-next';
import { Failure } from './errors';
import { bestLog } from './game';
import { K } from './keys';
import { getDayOrder } from './orders';
import type { Deps, Viewer } from './ports';
import type { StoredGhost } from './posts';
import type { ResolvedPost } from './post-scope';

async function challengeGhost(deps: Deps, post: Extract<ResolvedPost, { kind: 'challenge' }>, viewer: Viewer): Promise<GhostResponse> {
  const raw = post.postId ? await deps.store.get(K.ghost(post.postId)) : undefined;
  if (raw) {
    const g = JSON.parse(raw) as StoredGhost;
    return {
      ok: true,
      kind: 'rival',
      username: g.username,
      log: g.log,
      score: g.score,
      matchPm: g.matchPm,
      timeTicks: g.timeTicks,
      reheats: g.reheats,
      outcome: g.outcome,
      stars: g.stars,
    };
  }
  // The stored run is gone (older post): fall back to the challenger's current best of that day.
  const meta = post.postId ? await deps.store.hGetAll(K.post(post.postId)) : {};
  if (!meta.from) throw new Failure('not_found', 'The rival’s run is no longer available.');
  const found = await bestLog(deps, post.day, 'me', { userId: meta.from, username: viewer.username });
  return {
    ok: true,
    kind: 'rival',
    username: found.username,
    log: found.log,
    score: found.piece.score,
    matchPm: found.piece.matchPm,
    timeTicks: found.piece.timeTicks,
    reheats: found.piece.reheats,
    outcome: found.piece.outcome,
    stars: found.piece.stars,
  };
}

export async function getGhost(deps: Deps, post: ResolvedPost, viewer: Viewer, who: 'top' | 'master'): Promise<GhostResponse> {
  if (post.kind === 'challenge') return challengeGhost(deps, post, viewer);
  if (post.kind === 'commission') {
    const { rec } = post;
    const r = rec.masterResult;
    return {
      ok: true,
      kind: 'author',
      username: rec.by,
      log: rec.order.master,
      score: r.score,
      matchPm: r.matchPm,
      timeTicks: r.timeTicks,
      reheats: r.reheats,
      outcome: r.outcome,
      stars: r.stars,
    };
  }
  if (who === 'top') {
    try {
      const top = await bestLog(deps, post.day, 'top', viewer);
      return {
        ok: true,
        kind: 'top',
        username: top.username,
        log: top.log,
        score: top.piece.score,
        matchPm: top.piece.matchPm,
        timeTicks: top.piece.timeTicks,
        reheats: top.piece.reheats,
        outcome: top.piece.outcome,
        stars: top.piece.stars,
      };
    } catch (error) {
      if (!(error instanceof Failure) || error.code !== 'not_found') throw error;
    }
  }
  const { order, by } = await getDayOrder(deps, post.day);
  const master: GestureLog = order.master;
  return {
    ok: true,
    kind: by ? 'author' : 'master',
    username: by ? by.username : 'The master',
    log: master,
    score: order.par.score,
    matchPm: order.par.matchPm,
    timeTicks: order.par.timeTicks,
    reheats: order.par.reheats,
    outcome: 'intact',
    stars: null,
  };
}
