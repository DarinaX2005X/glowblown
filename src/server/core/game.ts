// Game records: orders, attempts, leaderboard, streaks, shelf. Pure logic over the Store port.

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
  generateOrder,
  GestureLogError,
  replay,
  SIM_VERSION,
  type GestureLog,
  type Order,
} from '../../shared/sim';
import { Failure } from './errors';
import { expiry, K, TTL_SEC } from './keys';
import type { Deps, Store, Viewer } from './ports';

/** Minimum time between two stored attempts of one player. */
const ATTEMPT_GAP_MS = 3000;

export type StoredPiece = PieceSummary & { username: string };

export async function getOrder(deps: Deps, day: DayKey): Promise<Order> {
  const cached = await deps.store.get(K.order(day));
  if (cached) {
    const order = JSON.parse(cached) as Order;
    if (order.v === SIM_VERSION) return order;
  }
  const order = generateOrder(day);
  await deps.store.set(K.order(day), JSON.stringify(order), { expiration: expiry(deps.now()) });
  return order;
}

export function checkPlayable(deps: Deps, day: DayKey): void {
  if (!isPlayableDay(day, todayKey(deps.now()))) {
    throw new Failure('day_closed', 'This order is closed. Play today’s post instead.');
  }
}

async function readPieces(store: Store, keys: string[]): Promise<(StoredPiece | null)[]> {
  if (keys.length === 0) return [];
  const raw = await store.mGet(keys);
  return raw.map((s) => (s ? (JSON.parse(s) as StoredPiece) : null));
}

/** 1-based rank from the top, or null. */
async function rankOf(store: Store, day: DayKey, userId: string): Promise<{ rank: number | null; players: number }> {
  const [asc, players] = await Promise.all([store.zRank(K.board(day), userId), store.zCard(K.board(day))]);
  return { rank: asc === undefined ? null : players - asc, players };
}

export async function topRows(deps: Deps, day: DayKey, count: number): Promise<LeaderboardRow[]> {
  const members = await deps.store.zRange(K.board(day), 0, count - 1, { by: 'rank', reverse: true });
  const pieces = await readPieces(
    deps.store,
    members.map((m) => K.piece(day, m.member))
  );
  const rows: LeaderboardRow[] = [];
  members.forEach((m, i) => {
    const p = pieces[i];
    if (!p) return;
    rows.push({ rank: i + 1, username: p.username, score: m.score, stars: p.stars, matchPm: p.matchPm, outcome: p.outcome });
  });
  return rows;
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

export async function getPiece(deps: Deps, day: DayKey, userId: string): Promise<StoredPiece | null> {
  const [p] = await readPieces(deps.store, [K.piece(day, userId)]);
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
  return rankOf(deps.store, day, userId);
}

/**
 * Replays the log on the server and stores it if it is the player's best of the day.
 * The day comes from the post (postDay); a log for any other day is refused.
 */
export async function submitAttempt(
  deps: Deps,
  viewer: Viewer,
  postDay: DayKey | null,
  challengePostId: string | null,
  body: unknown
): Promise<AttemptResponse> {
  const req = body as Partial<AttemptRequest> | null;
  let log: GestureLog;
  try {
    log = decodeLog(req?.log);
  } catch (e) {
    if (e instanceof GestureLogError) throw new Failure('bad_request', `Attempt rejected: ${e.message}.`);
    throw e;
  }
  if (log.v !== SIM_VERSION) throw new Failure('stale_client', 'The game was updated. Reload the post to keep playing.');
  if (postDay && log.day !== postDay) throw new Failure('bad_request', 'This attempt belongs to another day.');
  checkPlayable(deps, log.day);
  const clientHash = typeof req?.client?.hash === 'string' ? req.client.hash : '';

  const { store } = deps;
  const now = deps.now();
  if (viewer.userId) {
    const last = Number((await store.get(K.rate(viewer.userId))) ?? 0);
    if (now - last < ATTEMPT_GAP_MS) throw new Failure('rate_limited', 'Easy on the bench. Try again in a few seconds.');
    await store.set(K.rate(viewer.userId), String(now), { expiration: expiry(now, 60) });
  }

  const order = await getOrder(deps, log.day);
  const result = replay(order, log);
  const diverged = clientHash !== '' && clientHash !== result.hash;
  if (diverged) console.warn(`[attempt] divergence day=${log.day} server=${result.hash} client=${clientHash}`);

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
      title: order.title,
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

  if (challengePostId) {
    const prev = await store.zScore(K.answers(challengePostId), userId);
    if (prev === undefined || result.score > prev) {
      await store.zAdd(K.answers(challengePostId), { member: userId, score: result.score });
      await store.expire(K.answers(challengePostId), TTL_SEC);
    }
  }

  const streak = await updateStreak(deps, userId, viewer.username, log.day, result.outcome !== 'unfinished');
  const { rank, players } = await rankOf(store, log.day, userId);
  const percentile =
    rank === null ? null : players <= 1 ? 100 : Math.round((100 * (players - rank)) / (players - 1));
  return { ok: true, result, improved, stored: improved, rank, players, percentile, streak, diverged };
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
  const pieces = await readPieces(
    deps.store,
    days.map((d) => K.piece(d.member, userId))
  );
  return pieces.filter((p): p is StoredPiece => p !== null).map(({ username: _u, ...rest }) => rest);
}

export async function bestLog(
  deps: Deps,
  day: DayKey,
  who: 'me' | 'top',
  viewer: Viewer
): Promise<{ username: string; log: GestureLog; order: Order }> {
  let userId = viewer.userId;
  if (who === 'top') {
    const [top] = await deps.store.zRange(K.board(day), 0, 0, { by: 'rank', reverse: true });
    userId = top?.member ?? null;
  }
  if (!userId) throw new Failure('not_found', 'No attempt to replay yet.');
  const [raw, piece] = await Promise.all([deps.store.get(K.log(day, userId)), getPiece(deps, day, userId)]);
  if (!raw || !piece) throw new Failure('not_found', 'No attempt to replay yet.');
  return { username: piece.username, log: JSON.parse(raw) as GestureLog, order: await getOrder(deps, day) };
}
