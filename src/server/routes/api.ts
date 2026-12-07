// /api/* — called by the client. Built from Deps so the same code runs on Reddit, locally and in tests.

import { Hono, type Context } from 'hono';
import type { ApiError, ChallengeInfo, ReplayResponse } from '../../shared/api';
import { dayNumber, todayKey } from '../../shared/day';
import { replay, SIM_VERSION, type Order } from '../../shared/sim';
import type {
  CommissionInfo,
  ImageResponse,
  InitResponse,
  LeaderboardResponse,
  PreviewResponse,
  ShelfResponse,
} from '../contract-next';
import { loadCommission } from '../core/commission-store';
import { commissionInfo, createCommission, listCommissions } from '../core/commissions';
import { Failure } from '../core/errors';
import { getGhost } from '../core/ghost';
import {
  answerOf,
  bestLog,
  checkPlayable,
  dayStats,
  getRank,
  getUserStats,
  postStats,
  submitAttempt,
  topAnswers,
  topRows,
} from '../core/game';
import { dayParam } from '../core/guards';
import { K } from '../core/keys';
import { uploadCard } from '../core/media';
import { getDayOrder } from '../core/orders';
import type { Deps, Viewer } from '../core/ports';
import { playScope, resolvePost, type ResolvedPost } from '../core/post-scope';
import { commentPreview, commentScore, createChallenge, findPiece, promptFor, setFlair } from '../core/posts';
import { shelfOf, weekParam, weekStartOf } from '../core/week';

type Handler = (c: Context) => Promise<Response>;

function guard(handler: Handler): Handler {
  return async (c) => {
    try {
      return await handler(c);
    } catch (error) {
      if (error instanceof Failure) {
        return c.json<ApiError>({ ok: false, error: { code: error.code, message: error.message } }, error.status);
      }
      console.error('[api] unexpected', error);
      return c.json<ApiError>(
        { ok: false, error: { code: 'server', message: 'Something went wrong at the bench. Try again.' } },
        500
      );
    }
  };
}

async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new Failure('bad_request', 'Request body must be JSON.');
  }
}

export function createApi(deps: Deps): Hono {
  const api = new Hono();

  async function viewer(): Promise<Viewer> {
    return deps.ctx().viewer();
  }

  async function challengeInfo(post: ResolvedPost, v: Viewer): Promise<ChallengeInfo | null> {
    const ctx = deps.ctx();
    if (post.kind !== 'challenge' || !post.postId || ctx.postData?.kind !== 'challenge') return null;
    const [answers, mine] = await Promise.all([
      deps.store.zCard(K.answers(post.postId)),
      v.userId ? deps.store.zScore(K.answers(post.postId), v.userId) : Promise.resolve(undefined),
    ]);
    return {
      postId: post.postId,
      from: ctx.postData.from.username,
      score: ctx.postData.score,
      answers,
      mine: mine ?? null,
    };
  }

  /** What the post plays, with the author of the order when it is a community one (a commission post or Sunday). */
  async function orderOf(post: ResolvedPost, v: Viewer): Promise<{ order: Order; by: string | null; commission: CommissionInfo | null }> {
    if (post.kind === 'commission') {
      return { order: post.rec.order, by: post.rec.by, commission: await commissionInfo(deps, post.rec, v) };
    }
    const { order, by } = await getDayOrder(deps, post.day);
    const rec = by ? await loadCommission(deps.store, by.cid) : null;
    return { order, by: by?.username ?? null, commission: rec ? await commissionInfo(deps, rec, v) : null };
  }

  api.get(
    '/preview',
    guard(async (c) => {
      const post = await resolvePost(deps);
      const v = await viewer();
      const day = post.day;
      const [players, best, stats, rank, challenge, author] = await Promise.all([
        deps.store.zCard(post.kind === 'commission' ? K.answers(post.postId) : K.board(day)),
        v.userId ? findPiece(deps, v.userId, post, day) : Promise.resolve(null),
        v.userId ? getUserStats(deps, v.userId) : Promise.resolve(null),
        v.userId
          ? post.kind === 'commission'
            ? answerOf(deps, post.postId, v.userId).then((r) => ({ rank: r?.rank ?? null }))
            : getRank(deps, day, v.userId)
          : Promise.resolve(null),
        challengeInfo(post, v),
        orderOf(post, v),
      ]);
      return c.json<PreviewResponse>({
        ok: true,
        day,
        dayNumber: dayNumber(day),
        isToday: post.kind !== 'commission' && day === todayKey(deps.now()),
        me: { loggedIn: v.userId !== null, username: v.username, streak: stats?.streak ?? 0, best, rank: rank?.rank ?? null },
        players,
        challenge,
        by: author.by,
        commission: author.commission,
      });
    })
  );

  api.get(
    '/init',
    guard(async (c) => {
      const post = await resolvePost(deps);
      const v = await viewer();
      const day = post.day;
      const [stats, best, userStats, rank, challenge, author, avatar] = await Promise.all([
        post.kind === 'commission' ? postStats(deps, post.postId) : dayStats(deps, day),
        v.userId ? findPiece(deps, v.userId, post, day) : Promise.resolve(null),
        v.userId ? getUserStats(deps, v.userId) : Promise.resolve(null),
        v.userId
          ? post.kind === 'commission'
            ? answerOf(deps, post.postId, v.userId).then((r) => ({ rank: r?.rank ?? null }))
            : getRank(deps, day, v.userId)
          : Promise.resolve(null),
        challengeInfo(post, v),
        orderOf(post, v),
        v.username ? deps.reddit.snoovatarUrl(v.username).catch(() => null) : Promise.resolve(null),
      ]);
      return c.json<InitResponse>({
        ok: true,
        simVersion: SIM_VERSION,
        post: { postId: post.postId, kind: post.kind },
        day,
        isToday: post.kind !== 'commission' && day === todayKey(deps.now()),
        order: author.order,
        me: {
          loggedIn: v.userId !== null,
          username: v.username,
          snoovatarUrl: avatar,
          streak: userStats?.streak ?? 0,
          bestStreak: userStats?.bestStreak ?? 0,
          playedDays: userStats?.playedDays ?? 0,
          best,
          rank: rank?.rank ?? null,
        },
        stats,
        challenge,
        by: author.by,
        commission: author.commission,
        talk: { prompt: promptFor(post, author.by) },
        weekStart: weekStartOf(day),
      });
    })
  );

  api.post(
    '/attempt',
    guard(async (c) => {
      const post = await resolvePost(deps);
      const body = await readJson(c);
      return c.json(await submitAttempt(deps, await viewer(), playScope(post), body));
    })
  );

  api.get(
    '/leaderboard',
    guard(async (c) => {
      const post = await resolvePost(deps);
      const v = await viewer();
      const wantPost = post.kind === 'commission' || (post.kind === 'challenge' && c.req.query('scope') === 'post');
      if (wantPost && post.postId) {
        const [top, players] = await Promise.all([topAnswers(deps, post.postId, 10), deps.store.zCard(K.answers(post.postId))]);
        const me = v.userId ? await answerOf(deps, post.postId, v.userId) : null;
        return c.json<LeaderboardResponse>({ ok: true, scope: 'post', day: post.day, top, me, players });
      }
      const day = dayParam(c.req.query('day'), post.day);
      const [top, players] = await Promise.all([topRows(deps, day, 10), deps.store.zCard(K.board(day))]);
      let me: LeaderboardResponse['me'] = null;
      if (v.userId) {
        const [{ rank }, piece] = await Promise.all([getRank(deps, day, v.userId), findPiece(deps, v.userId, { kind: 'unknown', day, postId: null }, day)]);
        if (rank !== null && piece) {
          me = { rank, username: v.username ?? '', score: piece.score, stars: piece.stars, matchPm: piece.matchPm, outcome: piece.outcome, profile: piece.profile, timeTicks: piece.timeTicks };
        }
      }
      return c.json<LeaderboardResponse>({ ok: true, scope: 'day', day, top, me, players });
    })
  );

  api.get(
    '/shelf',
    guard(async (c) => {
      const v = await viewer();
      if (!v.userId) throw new Failure('not_logged_in', 'Log in to keep a shelf of your pieces.');
      const anyDay = weekParam(c.req.query('week'), todayKey(deps.now()));
      const { pieces, week } = await shelfOf(deps, v.userId, anyDay);
      return c.json<ShelfResponse>({ ok: true, pieces, week });
    })
  );

  api.get(
    '/replay',
    guard(async (c) => {
      const post = await resolvePost(deps);
      if (post.kind === 'commission') throw new Failure('not_found', 'Use the ghost of this order to watch it.');
      const day = dayParam(c.req.query('day'), post.day);
      const who = c.req.query('who') === 'top' ? 'top' : 'me';
      const found = await bestLog(deps, day, who, await viewer());
      return c.json<ReplayResponse>({
        ok: true,
        username: found.username,
        log: found.log,
        result: replay(found.order, found.log),
      });
    })
  );

  api.get(
    '/ghost',
    guard(async (c) => {
      const post = await resolvePost(deps);
      const who = c.req.query('who') === 'top' ? 'top' : 'master';
      return c.json(await getGhost(deps, post, await viewer(), who));
    })
  );

  api.get(
    '/commissions',
    guard(async (c) => c.json(await listCommissions(deps, await viewer())))
  );

  api.post(
    '/commission',
    guard(async (c) => c.json(await createCommission(deps, await viewer(), await readJson(c))))
  );

  api.post(
    '/image',
    guard(async (c) => {
      const body = (await readJson(c)) as { image?: unknown } | null;
      const asset = await uploadCard(deps, await viewer(), body?.image);
      return c.json<ImageResponse>({ ok: true, mediaUrl: asset.mediaUrl, mediaId: asset.mediaId });
    })
  );

  api.post(
    '/challenge',
    guard(async (c) => {
      const post = await resolvePost(deps);
      if (post.kind === 'commission') throw new Failure('bad_request', 'Challenge from the daily post, or commission your piece.');
      const body = (await readJson(c)) as { day?: unknown; image?: unknown } | null;
      const day = dayParam(body?.day, post.day);
      checkPlayable(deps, day);
      return c.json(await createChallenge(deps, await viewer(), day, body?.image));
    })
  );

  api.get(
    '/comment/preview',
    guard(async (c) => {
      const post = await resolvePost(deps);
      const day = dayParam(c.req.query('day'), post.day);
      return c.json(await commentPreview(deps, await viewer(), post, day));
    })
  );

  api.post(
    '/comment',
    guard(async (c) => {
      const post = await resolvePost(deps);
      const body = (await readJson(c)) as { day?: unknown; image?: unknown } | null;
      const day = dayParam(body?.day, post.day);
      return c.json(await commentScore(deps, await viewer(), post, day, body?.image));
    })
  );

  api.post(
    '/flair',
    guard(async (c) => c.json(await setFlair(deps, await viewer())))
  );

  return api;
}
