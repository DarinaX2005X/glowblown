// /api/* — called by the client. Built from Deps so the same code runs on Reddit, locally and in tests.

import { Hono, type Context } from 'hono';
import type {
  ApiError,
  ChallengeInfo,
  InitResponse,
  LeaderboardResponse,
  PreviewResponse,
  ReplayResponse,
  ShelfResponse,
} from '../../shared/api';
import { dayNumber, isDayKey, todayKey, type DayKey } from '../../shared/day';
import { replay, SIM_VERSION } from '../../shared/sim';
import { Failure } from '../core/errors';
import {
  bestLog,
  checkPlayable,
  dayStats,
  getOrder,
  getPiece,
  getRank,
  getUserStats,
  shelf,
  submitAttempt,
  topRows,
} from '../core/game';
import { K } from '../core/keys';
import type { Deps, Viewer } from '../core/ports';
import { commentScore, createChallenge, setFlair } from '../core/posts';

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

function dayParam(value: unknown, fallback: DayKey): DayKey {
  if (value === undefined || value === null || value === '') return fallback;
  if (!isDayKey(value)) throw new Failure('bad_request', 'Bad day.');
  return value;
}

export function createApi(deps: Deps): Hono {
  const api = new Hono();

  /** The post's day: post data first, then the post record, else today. */
  async function postDay(): Promise<{ day: DayKey; kind: 'daily' | 'challenge' | 'unknown'; postId: string | null }> {
    const ctx = deps.ctx();
    if (ctx.postData) return { day: ctx.postData.day, kind: ctx.postData.kind, postId: ctx.postId };
    if (ctx.postId) {
      const meta = await deps.store.hGetAll(K.post(ctx.postId));
      if (meta.day && isDayKey(meta.day) && (meta.kind === 'daily' || meta.kind === 'challenge')) {
        return { day: meta.day, kind: meta.kind, postId: ctx.postId };
      }
    }
    return { day: todayKey(deps.now()), kind: 'unknown', postId: ctx.postId };
  }

  async function viewer(): Promise<Viewer> {
    return deps.ctx().viewer();
  }

  async function challengeInfo(kind: string, postId: string | null, v: Viewer): Promise<ChallengeInfo | null> {
    const ctx = deps.ctx();
    if (kind !== 'challenge' || !postId || ctx.postData?.kind !== 'challenge') return null;
    const [answers, mine] = await Promise.all([
      deps.store.zCard(K.answers(postId)),
      v.userId ? deps.store.zScore(K.answers(postId), v.userId) : Promise.resolve(undefined),
    ]);
    return {
      postId,
      from: ctx.postData.from.username,
      score: ctx.postData.score,
      answers,
      mine: mine ?? null,
    };
  }

  api.get(
    '/preview',
    guard(async (c) => {
      const p = await postDay();
      const v = await viewer();
      const [players, best, stats, challenge] = await Promise.all([
        deps.store.zCard(K.board(p.day)),
        v.userId ? getPiece(deps, p.day, v.userId) : Promise.resolve(null),
        v.userId ? getUserStats(deps, v.userId) : Promise.resolve(null),
        challengeInfo(p.kind, p.postId, v),
      ]);
      return c.json<PreviewResponse>({
        ok: true,
        day: p.day,
        dayNumber: dayNumber(p.day),
        isToday: p.day === todayKey(deps.now()),
        me: { loggedIn: v.userId !== null, username: v.username, streak: stats?.streak ?? 0, best },
        players,
        challenge,
      });
    })
  );

  api.get(
    '/init',
    guard(async (c) => {
      const p = await postDay();
      const v = await viewer();
      const [order, stats, best, userStats, rank, challenge, avatar] = await Promise.all([
        getOrder(deps, p.day),
        dayStats(deps, p.day),
        v.userId ? getPiece(deps, p.day, v.userId) : Promise.resolve(null),
        v.userId ? getUserStats(deps, v.userId) : Promise.resolve(null),
        v.userId ? getRank(deps, p.day, v.userId) : Promise.resolve(null),
        challengeInfo(p.kind, p.postId, v),
        v.username ? deps.reddit.snoovatarUrl(v.username).catch(() => null) : Promise.resolve(null),
      ]);
      return c.json<InitResponse>({
        ok: true,
        simVersion: SIM_VERSION,
        post: { postId: p.postId, kind: p.kind },
        day: p.day,
        isToday: p.day === todayKey(deps.now()),
        order,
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
      });
    })
  );

  api.post(
    '/attempt',
    guard(async (c) => {
      const p = await postDay();
      const body = await readJson(c);
      const res = await submitAttempt(
        deps,
        await viewer(),
        p.kind === 'unknown' ? null : p.day,
        p.kind === 'challenge' ? p.postId : null,
        body
      );
      return c.json(res);
    })
  );

  api.get(
    '/leaderboard',
    guard(async (c) => {
      const p = await postDay();
      const day = dayParam(c.req.query('day'), p.day);
      const v = await viewer();
      const [top, players] = await Promise.all([topRows(deps, day, 10), deps.store.zCard(K.board(day))]);
      let me: LeaderboardResponse['me'] = null;
      if (v.userId) {
        const [{ rank }, piece] = await Promise.all([getRank(deps, day, v.userId), getPiece(deps, day, v.userId)]);
        if (rank !== null && piece) {
          me = { rank, username: piece.username, score: piece.score, stars: piece.stars, matchPm: piece.matchPm, outcome: piece.outcome };
        }
      }
      return c.json<LeaderboardResponse>({ ok: true, day, top, me, players });
    })
  );

  api.get(
    '/shelf',
    guard(async (c) => {
      const v = await viewer();
      if (!v.userId) throw new Failure('not_logged_in', 'Log in to keep a shelf of your pieces.');
      return c.json<ShelfResponse>({ ok: true, pieces: await shelf(deps, v.userId) });
    })
  );

  api.get(
    '/replay',
    guard(async (c) => {
      const p = await postDay();
      const day = dayParam(c.req.query('day'), p.day);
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

  api.post(
    '/challenge',
    guard(async (c) => {
      const body = (await readJson(c)) as { day?: unknown } | null;
      const day = dayParam(body?.day, (await postDay()).day);
      checkPlayable(deps, day);
      return c.json(await createChallenge(deps, await viewer(), day));
    })
  );

  api.post(
    '/comment',
    guard(async (c) => {
      const p = await postDay();
      const body = (await readJson(c)) as { day?: unknown } | null;
      const day = dayParam(body?.day, p.day);
      return c.json(await commentScore(deps, await viewer(), p.postId, day));
    })
  );

  api.post(
    '/flair',
    guard(async (c) => c.json(await setFlair(deps, await viewer())))
  );

  return api;
}
