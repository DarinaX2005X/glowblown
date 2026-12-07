// Game records: attempts, leaderboards, streaks, shelf. Pure logic over the Store port.

import type {
  AttemptRequest,
  AttemptResponse,
  DayStats,
  LeaderboardRow,
  PieceSummary,
} from '../../shared/api';
import { addDays, dayIndex, dayNumber, isPlayableDay, todayKey, type DayKey } from '../../shared/day';
import {
  decodeLog,
  GestureLogError,
  replay,
  SIM_VERSION,
  type GestureLog,
  type Order,
  type Outcome,
  type QuantProfile,
  type ReplayResult,
} from '../../shared/sim';
import type { StoredCommission } from './commission-store';
import { Failure } from './errors';
import { expiry, K, TTL_SEC } from './keys';
import { getOrder } from './orders';
import type { Deps, Store, Viewer } from './ports';

/** Minimum time between two stored attempts of one player. */
const ATTEMPT_GAP_MS = 3000;

export type StoredPiece = PieceSummary & { username: string };

/** What a post lets the player play: a day's order (daily or challenge post) or a commission's own order. */
export type PlayScope =
  | {
      kind: 'day';
      /** Day of the post; a log for any other day is refused. Null when the post is unknown (practice). */
      day: DayKey | null;
      /** Set on challenge posts: answers are collected under it. */
      challengePostId: string | null;
    }
  | { kind: 'commission'; postId: string; rec: StoredCommission };

/** A player's best answer to a challenge or commission post. */
export type AnswerRecord = {
  username: string;
  score: number;
  stars: number;
  matchPm: number;
  wallPm: number;
  timeTicks: number;
  reheats: number;
  outcome: Outcome;
  profile: QuantProfile;
  at: number;
};

export function checkPlayable(deps: Deps, day: DayKey): void {
  if (!isPlayableDay(day, todayKey(deps.now()))) {
    throw new Failure('day_closed', 'This order is closed. Play today’s post instead.');
  }
}

async function readJson<T>(store: Store, keys: string[]): Promise<(T | null)[]> {
  if (keys.length === 0) return [];
  const raw = await store.mGet(keys);
  return raw.map((s) => {
    if (!s) return null;
    try {
      return JSON.parse(s) as T;
    } catch {
      return null;
    }
  });
}

/** 1-based rank from the top, or null. */
async function rankIn(store: Store, key: string, member: string): Promise<{ rank: number | null; players: number }> {
  const [asc, players] = await Promise.all([store.zRank(key, member), store.zCard(key)]);
  return { rank: asc === undefined ? null : players - asc, players };
}

function percentileOf(rank: number | null, players: number): number | null {
  if (rank === null) return null;
  return players <= 1 ? 100 : Math.round((100 * (players - rank)) / (players - 1));
}

export async function topRows(deps: Deps, day: DayKey, count: number): Promise<LeaderboardRow[]> {
  const members = await deps.store.zRange(K.board(day), 0, count - 1, { by: 'rank', reverse: true });
  const pieces = await readJson<StoredPiece>(
    deps.store,
    members.map((m) => K.piece(day, m.member))
  );
  const rows: LeaderboardRow[] = [];
  members.forEach((m, i) => {
    const p = pieces[i];
    if (!p) return;
    rows.push({ rank: i + 1, username: p.username, score: m.score, stars: p.stars, matchPm: p.matchPm, outcome: p.outcome, profile: p.profile, timeTicks: p.timeTicks });
  });
  return rows;
}

/** Board of a challenge or commission post. */
export async function topAnswers(deps: Deps, postId: string, count: number): Promise<LeaderboardRow[]> {
  const members = await deps.store.zRange(K.answers(postId), 0, count - 1, { by: 'rank', reverse: true });
  const records = await readJson<AnswerRecord>(
    deps.store,
    members.map((m) => K.answer(postId, m.member))
  );
  const rows: LeaderboardRow[] = [];
  members.forEach((m, i) => {
    const a = records[i];
    if (!a) return;
    rows.push({ rank: i + 1, username: a.username, score: m.score, stars: a.stars, matchPm: a.matchPm, outcome: a.outcome, profile: a.profile, timeTicks: a.timeTicks });
  });
  return rows;
}

export async function answerOf(deps: Deps, postId: string, userId: string): Promise<LeaderboardRow | null> {
  const [{ rank }, [a]] = await Promise.all([
    rankIn(deps.store, K.answers(postId), userId),
    readJson<AnswerRecord>(deps.store, [K.answer(postId, userId)]),
  ]);
  if (rank === null || !a) return null;
  return { rank, username: a.username, score: a.score, stars: a.stars, matchPm: a.matchPm, outcome: a.outcome, profile: a.profile, timeTicks: a.timeTicks };
}

export async function dayStats(deps: Deps, day: DayKey, top = 5): Promise<DayStats> {
  const [counters, players, rows] = await Promise.all([
    deps.store.hGetAll(K.stats(day)),
    deps.store.zCard(K.board(day)),
    topRows(deps, day, top),
  ]);
  return {
    players,
    attempts: Number(counters.attempts ?? 0),
    intact: Number(counters.intact ?? 0),
    top: rows,
  };
}

/** Same shape as dayStats, for the board of a challenge or commission post. */
export async function postStats(deps: Deps, postId: string, top = 5): Promise<DayStats> {
  const [counters, players, rows] = await Promise.all([
    deps.store.hGetAll(K.postStats(postId)),
    deps.store.zCard(K.answers(postId)),
    topAnswers(deps, postId, top),
  ]);
  return {
    players,
    attempts: Number(counters.attempts ?? 0),
    intact: Number(counters.intact ?? 0),
    top: rows,
  };
}

export async function getPiece(deps: Deps, day: DayKey, userId: string): Promise<StoredPiece | null> {
  const [p] = await readJson<StoredPiece>(deps.store, [K.piece(day, userId)]);
  return p ?? null;
}

export async function getUserStats(deps: Deps, userId: string) {
  const [u, playedDays] = await Promise.all([deps.store.hGetAll(K.user(userId)), deps.store.zCard(K.shelf(userId))]);
  const today = todayKey(deps.now());
  const last = u.lastDay;
  // A streak is alive if the player finished a piece today or yesterday.
  const alive = last === today || last === addDays(today, -1);
  return {
    streak: alive ? Number(u.streak ?? 0) : 0,
    bestStreak: Number(u.bestStreak ?? 0),
    playedDays,
  };
}

export async function getRank(deps: Deps, day: DayKey, userId: string) {
  return rankIn(deps.store, K.board(day), userId);
}

function decodeAttemptLog(body: unknown): { log: GestureLog; clientHash: string } {
  const req = body as Partial<AttemptRequest> | null;
  let log: GestureLog;
  try {
    log = decodeLog(req?.log);
  } catch (e) {
    if (e instanceof GestureLogError) throw new Failure('bad_request', `Attempt rejected: ${e.message}.`);
    throw e;
  }
  if (log.v !== SIM_VERSION) throw new Failure('stale_client', 'The game was updated. Reload the post to keep playing.');
  return { log, clientHash: typeof req?.client?.hash === 'string' ? req.client.hash : '' };
}

/** One expensive operation per player per gap; the stamp expires on its own. */
export async function throttle(deps: Deps, op: string, viewer: Viewer, gapMs: number, message: string): Promise<void> {
  if (!viewer.userId) return;
  const key = op === 'attempt' ? K.rate(viewer.userId) : K.rateOp(op, viewer.userId);
  const now = deps.now();
  const last = Number((await deps.store.get(key)) ?? 0);
  if (now - last < gapMs) throw new Failure('rate_limited', message);
  await deps.store.set(key, String(now), { expiration: expiry(now, 60) });
}

/**
 * Replays the log on the server and stores it if it is the player's best. A day scope (daily and
 * challenge posts) feeds the daily board, shelf and streak; a commission scope keeps its own board
 * under the post and leaves the daily records alone.
 */
export async function submitAttempt(deps: Deps, viewer: Viewer, scope: PlayScope, body: unknown): Promise<AttemptResponse> {
  const { log, clientHash } = decodeAttemptLog(body);
  let order: Order;
  if (scope.kind === 'commission') {
    if (log.day !== scope.rec.order.day) throw new Failure('bad_request', 'This attempt belongs to another order.');
    order = scope.rec.order;
  } else {
    if (scope.day && log.day !== scope.day) throw new Failure('bad_request', 'This attempt belongs to another day.');
    checkPlayable(deps, log.day);
    order = await getOrder(deps, log.day);
  }

  await throttle(deps, 'attempt', viewer, ATTEMPT_GAP_MS, 'Easy on the bench. Try again in a few seconds.');
  const result = replay(order, log);
  const diverged = clientHash !== '' && clientHash !== result.hash;
  if (diverged) console.warn(`[attempt] divergence day=${log.day} server=${result.hash} client=${clientHash}`);

  if (scope.kind === 'commission') return commissionAttempt(deps, viewer, scope, result, diverged);
  return dayAttempt(deps, viewer, scope, order, log, result, diverged);
}

async function dayAttempt(
  deps: Deps,
  viewer: Viewer,
  scope: Extract<PlayScope, { kind: 'day' }>,
  order: Order,
  log: GestureLog,
  result: ReplayResult,
  diverged: boolean
): Promise<AttemptResponse> {
  const { store } = deps;
  const now = deps.now();
  await store.hIncrBy(K.stats(log.day), 'attempts', 1);
  if (result.outcome === 'intact') await store.hIncrBy(K.stats(log.day), 'intact', 1);
  await store.expire(K.stats(log.day), TTL_SEC);

  if (!viewer.userId || !viewer.username) {
    const players = await store.zCard(K.board(log.day));
    return { ok: true, result, improved: false, stored: false, rank: null, players, percentile: null, streak: 0, diverged };
  }
  const userId = viewer.userId;
  const exp = expiry(now);

  const previous = await store.zScore(K.board(log.day), userId);
  const improved = previous === undefined || result.score > previous;
  if (improved) {
    const piece: StoredPiece = {
      day: log.day,
      dayNumber: dayNumber(log.day),
      shape: order.shape,
      glass: order.glass,
      title: order.title,
      target: order.target,
      outcome: result.outcome,
      stars: result.stars,
      score: result.score,
      matchPm: result.matchPm,
      wallPm: result.wallPm,
      timeTicks: result.timeTicks,
      reheats: result.reheats,
      profile: result.profile,
      at: now,
      username: viewer.username,
    };
    await store.set(K.piece(log.day, userId), JSON.stringify(piece), { expiration: exp });
    await store.set(K.log(log.day, userId), JSON.stringify(log), { expiration: exp });
    await store.zAdd(K.board(log.day), { member: userId, score: result.score });
    await store.zAdd(K.shelf(userId), { member: log.day, score: dayIndex(log.day) });
  }
  await store.expire(K.board(log.day), TTL_SEC);
  await store.expire(K.shelf(userId), TTL_SEC);

  if (scope.challengePostId) {
    await recordAnswer(deps, scope.challengePostId, { userId, username: viewer.username }, result);
  }

  const streak = await updateStreak(deps, userId, viewer.username, log.day, result.outcome !== 'unfinished');
  const { rank, players } = await rankIn(store, K.board(log.day), userId);
  return { ok: true, result, improved, stored: improved, rank, players, percentile: percentileOf(rank, players), streak, diverged };
}

async function commissionAttempt(
  deps: Deps,
  viewer: Viewer,
  scope: Extract<PlayScope, { kind: 'commission' }>,
  result: ReplayResult,
  diverged: boolean
): Promise<AttemptResponse> {
  const { store } = deps;
  const stats = K.postStats(scope.postId);
  await store.hIncrBy(stats, 'attempts', 1);
  if (result.outcome === 'intact') await store.hIncrBy(stats, 'intact', 1);
  await store.expire(stats, TTL_SEC);

  if (!viewer.userId || !viewer.username) {
    const players = await store.zCard(K.answers(scope.postId));
    return { ok: true, result, improved: false, stored: false, rank: null, players, percentile: null, streak: 0, diverged };
  }
  const user = { userId: viewer.userId, username: viewer.username };
  const improved = await recordAnswer(deps, scope.postId, user, result);
  const { rank, players } = await rankIn(store, K.answers(scope.postId), user.userId);
  const { streak } = await getUserStats(deps, user.userId);
  return { ok: true, result, improved, stored: improved, rank, players, percentile: percentileOf(rank, players), streak, diverged };
}

/** Keeps the player's best answer under a challenge or commission post. True if it replaced the old one. */
async function recordAnswer(
  deps: Deps,
  postId: string,
  user: { userId: string; username: string },
  result: ReplayResult
): Promise<boolean> {
  const { store } = deps;
  const prev = await store.zScore(K.answers(postId), user.userId);
  if (prev !== undefined && result.score <= prev) return false;
  const record: AnswerRecord = {
    username: user.username,
    score: result.score,
    stars: result.stars,
    matchPm: result.matchPm,
    wallPm: result.wallPm,
    timeTicks: result.timeTicks,
    reheats: result.reheats,
    outcome: result.outcome,
    profile: result.profile,
    at: deps.now(),
  };
  await store.zAdd(K.answers(postId), { member: user.userId, score: result.score });
  await store.set(K.answer(postId, user.userId), JSON.stringify(record), { expiration: expiry(deps.now()) });
  await store.expire(K.answers(postId), TTL_SEC);
  return true;
}

async function updateStreak(deps: Deps, userId: string, username: string, day: DayKey, finished: boolean): Promise<number> {
  const { store } = deps;
  const key = K.user(userId);
  const u = await store.hGetAll(key);
  const today = todayKey(deps.now());
  let streak = Number(u.streak ?? 0);
  let best = Number(u.bestStreak ?? 0);
  // Only finishing today's order moves the streak; old posts are practice.
  if (finished && day === today && u.lastDay !== today) {
    streak = u.lastDay === addDays(today, -1) ? streak + 1 : 1;
    if (streak > best) best = streak;
    await store.hSet(key, { name: username, streak: String(streak), bestStreak: String(best), lastDay: today });
  } else if (u.name !== username) {
    await store.hSet(key, { name: username });
  }
  await store.expire(key, TTL_SEC);
  const alive = u.lastDay === today || u.lastDay === addDays(today, -1) || (finished && day === today);
  return alive ? streak : 0;
}

export async function shelf(deps: Deps, userId: string): Promise<PieceSummary[]> {
  const days = await deps.store.zRange(K.shelf(userId), 0, 29, { by: 'rank', reverse: true });
  const pieces = await readJson<StoredPiece>(
    deps.store,
    days.map((d) => K.piece(d.member, userId))
  );
  return pieces.filter((p): p is StoredPiece => p !== null).map(({ username: _u, ...rest }) => rest);
}

export async function piecesOfDays(deps: Deps, userId: string, days: DayKey[]): Promise<(PieceSummary | null)[]> {
  const pieces = await readJson<StoredPiece>(
    deps.store,
    days.map((d) => K.piece(d, userId))
  );
  return pieces.map((p) => {
    if (!p) return null;
    const { username: _u, ...rest } = p;
    return rest;
  });
}

export async function bestLog(
  deps: Deps,
  day: DayKey,
  who: 'me' | 'top',
  viewer: Viewer
): Promise<{ username: string; log: GestureLog; order: Order; piece: StoredPiece }> {
  let userId = viewer.userId;
  if (who === 'top') {
    const [top] = await deps.store.zRange(K.board(day), 0, 0, { by: 'rank', reverse: true });
    userId = top?.member ?? null;
  }
  if (!userId) throw new Failure('not_found', 'No attempt to replay yet.');
  const [raw, piece] = await Promise.all([deps.store.get(K.log(day, userId)), getPiece(deps, day, userId)]);
  if (!raw || !piece) throw new Failure('not_found', 'No attempt to replay yet.');
  return { username: piece.username, log: JSON.parse(raw) as GestureLog, order: await getOrder(deps, day), piece };
}
