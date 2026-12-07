// Community orders ("Commission it"), the week of Sunday, the shelf of the week, and the empty subreddit.

import { describe, expect, it } from 'vitest';
import type { AttemptResponse } from '../shared/api';
import { addDays, todayKey } from '../shared/day';
import { apprenticeOrder, generateOrder, replay, type GestureLog } from '../shared/sim';
import type {
  CommissionResponse,
  CommissionsResponse,
  GhostResponse,
  InitResponse,
  LeaderboardResponse,
  PreviewResponse,
  ShelfResponse,
} from './contract-next';
import { dailyPost, DAY_MS, masterLog, open, T0, world, type World } from './test-world';

const SAT = todayKey(T0);
const SUN = addDays(SAT, 1);

/** The player finishes the day's order with the master's run and commissions that piece. */
async function commissionToday(w: World, name: string): Promise<CommissionResponse> {
  w.as(name);
  await w.call('POST', '/api/attempt', { log: masterLog(todayKey(w.now())) });
  const made = await w.call<CommissionResponse>('POST', '/api/commission', { day: todayKey(w.now()) });
  expect(made.status).toBe(200);
  return made.json;
}

describe('commissions', () => {
  it('turns a finished piece into an order others can play and keeps the daily records apart', async () => {
    const w = world();
    await dailyPost(w);
    const made = await commissionToday(w, 'alice');
    expect(made.created).toBe(true);
    const post = w.reddit.posts.find((p) => p.id === made.postId)!;
    expect(post.asUser).toBe(true);
    expect(post.postData.kind).toBe('commission');
    expect(post.title).toMatch(/^u\/alice's order: blow my /);
    expect(post.shareImageUrl).toMatch(/^https:\/\/i\.redd\.it\//);
    expect(w.reddit.comments.some((c) => c.parentId === post.id && /Workshop talk/.test(c.text))).toBe(true);

    // Asking again for the same piece returns the same post.
    w.setNow(T0 + 30_000);
    const again = await w.call<CommissionResponse>('POST', '/api/commission', { day: SAT });
    expect(again.json).toMatchObject({ created: false, postId: made.postId });
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'commission')).toHaveLength(1);

    // Bob opens the post and gets the author's order, proven by the author's own run.
    w.as('bob');
    w.setNow(T0 + 60_000);
    open(w, post.id);
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.json).toMatchObject({ by: 'alice', isToday: false, post: { kind: 'commission' } });
    expect(init.json.order).toMatchObject({ kind: 'commission', author: 'alice' });
    expect(replay(init.json.order, init.json.order.master).score).toBe(init.json.order.par.score);

    const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log: init.json.order.master });
    expect(res.json).toMatchObject({ stored: true, rank: 1, players: 1, streak: 0 });
    // A log of another order is refused here.
    w.setNow(T0 + 70_000);
    expect((await w.call('POST', '/api/attempt', { log: masterLog(addDays(SAT, -1)) })).status).toBe(400);
    const board = await w.call<LeaderboardResponse>('GET', '/api/leaderboard');
    expect(board.json).toMatchObject({ scope: 'post', players: 1 });
    expect(board.json.top[0]).toMatchObject({ username: 'bob', rank: 1 });
    const ghost = await w.call<GhostResponse>('GET', '/api/ghost');
    expect(ghost.json).toMatchObject({ kind: 'author', username: 'alice' });
    expect(ghost.json.log).toEqual(init.json.order.master);

    // The daily board and bob's shelf stayed untouched by the commission.
    const dailyId = w.reddit.posts.find((p) => p.postData.kind === 'daily')!.id;
    open(w, dailyId);
    const daily = await w.call<LeaderboardResponse>('GET', '/api/leaderboard');
    expect(daily.json.top.map((r) => r.username)).toEqual(['alice']);
    const shelf = await w.call<ShelfResponse>('GET', '/api/shelf');
    expect(shelf.json.pieces).toEqual([]);
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('refuses a piece that is missing, unfinished or not the player’s to commission', async () => {
    const w = world();
    await dailyPost(w);
    w.as('carol');
    expect((await w.call('POST', '/api/commission', { day: SAT })).status).toBe(409);
    // A run stopped early never finished: no order.
    const log = masterLog(SAT);
    await w.call('POST', '/api/attempt', { log: { ...log, ev: [], endTick: 30 } });
    expect((await w.call('POST', '/api/commission', { day: SAT })).status).toBe(400);
    // The piece is freed again: after a real attempt (and the pause) it works.
    w.setNow(T0 + 20_000);
    await w.call('POST', '/api/attempt', { log });
    expect((await w.call('POST', '/api/commission', { day: SAT })).status).toBe(200);
    // Logged out, bad input, a log of the wrong day and closed days.
    w.anonymous();
    expect((await w.call('POST', '/api/commission', { day: SAT })).status).toBe(401);
    w.as('carol');
    expect((await w.call('POST', '/api/commission', {})).status).toBe(400);
    expect((await w.call('POST', '/api/commission', { day: 'tomorrow' })).status).toBe(400);
    expect((await w.call('POST', '/api/commission', { day: addDays(SAT, -40) })).status).toBe(410);
    expect((await w.call('POST', '/api/commission', { day: addDays(SAT, -1), log: { ev: 'x' } })).status).toBe(400);
    expect((await w.call('POST', '/api/commission', { day: addDays(SAT, -1), log })).status).toBe(400);
  });

  it('gives nothing away when Reddit refuses the post, and succeeds on the next try', async () => {
    const w = world();
    await dailyPost(w);
    w.as('alice');
    await w.call('POST', '/api/attempt', { log: masterLog(SAT) });
    w.reddit.failNext.post = true;
    w.setNow(T0 + 10_000);
    const failed = await w.call('POST', '/api/commission', { day: SAT });
    expect(failed.status).toBe(403);
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'commission')).toHaveLength(0);
    expect(await w.store.zCard(`commweek:${SUN}`)).toBe(0);
    w.setNow(T0 + 20_000);
    expect((await w.call('POST', '/api/commission', { day: SAT })).status).toBe(200);
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('posts once when the button is pressed twice at the same moment', async () => {
    const w = world();
    await dailyPost(w);
    w.as('alice');
    await w.call('POST', '/api/attempt', { log: masterLog(SAT) });
    w.setNow(T0 + 10_000);
    const [a, b] = await Promise.all([
      w.call<CommissionResponse>('POST', '/api/commission', { day: SAT }),
      w.call<CommissionResponse>('POST', '/api/commission', { day: SAT }),
    ]);
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'commission')).toHaveLength(1);
    expect([a.status, b.status].sort()).toContain(200);
  });

  it('takes a Free blow as the piece when the client sends its log', async () => {
    const w = world();
    await dailyPost(w);
    w.as('alice');
    // No attempt was made today: the piece comes from the Free blow the client recorded and the
    // server replays it against the free-blow order of that day.
    const free = apprenticeOrder(SAT).master;
    const made = await w.call<CommissionResponse>('POST', '/api/commission', { day: SAT, log: free });
    expect(made.status).toBe(200);
    const post = w.reddit.posts.find((p) => p.id === made.json.postId)!;
    expect(post.postData.kind).toBe('commission');
    w.as('bob');
    open(w, post.id);
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.json.order).toMatchObject({ kind: 'commission', author: 'alice' });
    expect(init.json.order.title).not.toBe('Free blow');
    // Anything the simulation does not count as a whole piece is refused, not posted.
    w.as('carol');
    const nothing = await w.call('POST', '/api/commission', { day: SAT, log: { ...free, ev: [], endTick: 60 } });
    expect(nothing.status).toBe(400);
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'commission')).toHaveLength(1);
  });

  it('removes a commission with its post and lets the piece be commissioned again', async () => {
    const w = world();
    await dailyPost(w);
    const made = await commissionToday(w, 'alice');
    w.as('bob');
    w.setNow(T0 + 60_000);
    open(w, made.postId);
    const init = await w.call<InitResponse>('GET', '/api/init');
    await w.call('POST', '/api/attempt', { log: init.json.order.master });

    await w.call('POST', '/internal/triggers/on-post-delete', { type: 'PostDelete', postId: made.postId });
    expect(await w.store.get(`comm:${made.cid}`)).toBeUndefined();
    expect(await w.store.zCard(`commweek:${SUN}`)).toBe(0);
    expect(await w.store.zCard(`answers:${made.postId}`)).toBe(0);
    expect(w.store.keysWithoutTtl()).toEqual([]);
    // The deleted post no longer opens.
    expect((await w.call('GET', '/api/init')).status).toBe(404);

    w.as('alice');
    w.setNow(T0 + 120_000);
    const second = await w.call<CommissionResponse>('POST', '/api/commission', { day: SAT });
    expect(second.json.created).toBe(true);
    expect(second.json.postId).not.toBe(made.postId);
  });
});

describe('community Sunday', () => {
  it('serves the best order of the week, chosen by votes and by who played it', async () => {
    const w = world();
    await dailyPost(w);
    const a = await commissionToday(w, 'alice');
    w.setNow(T0 + 5_000);
    const c = await commissionToday(w, 'carol');

    // Carol's post gets more votes: she leads.
    w.reddit.scores.set(a.postId, 2);
    w.reddit.scores.set(c.postId, 6);
    w.as('dave');
    let list = await w.call<CommissionsResponse>('GET', '/api/commissions');
    expect(list.json.sunday).toBe(SUN);
    expect(list.json.items.map((i) => [i.by, i.leading])).toEqual([
      ['carol', true],
      ['alice', false],
    ]);

    // Three players answer alice's order: playing counts more than a vote, she takes the lead.
    for (const [i, name] of ['bob', 'erin', 'frank'].entries()) {
      w.as(name);
      w.setNow(T0 + 60_000 + i * 10_000);
      open(w, a.postId);
      const init = await w.call<InitResponse>('GET', '/api/init');
      await w.call('POST', '/api/attempt', { log: init.json.order.master });
    }
    list = await w.call<CommissionsResponse>('GET', '/api/commissions');
    expect(list.json.items[0]).toMatchObject({ by: 'alice', leading: true, players: 3 });

    // Sunday starts: the daily post carries alice's order, signed.
    w.setNow(T0 + DAY_MS);
    w.setScene({ postId: null, postData: null });
    await w.call('POST', '/internal/scheduler/daily-post', {});
    const sunday = w.reddit.posts.filter((p) => p.postData.kind === 'daily' && p.postData.day === SUN).at(-1)!;
    expect(sunday.title).toMatch(/Order by u\/alice$/);
    expect(sunday.postData).toMatchObject({ kind: 'daily', day: SUN, by: 'alice' });
    open(w, sunday.id);
    w.as('bob');
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.json).toMatchObject({ by: 'alice', isToday: true });
    expect(init.json.order).toMatchObject({ day: SUN, kind: 'commission', author: 'alice' });
    expect(init.json.commission).toMatchObject({ by: 'alice', srcDay: SAT });
    const play = await w.call<AttemptResponse>('POST', '/api/attempt', { log: init.json.order.master });
    expect(play.json).toMatchObject({ stored: true, rank: 1, streak: 1 });
    expect(play.json.result.score).toBe(init.json.order.par.score);
    const preview = await w.call<PreviewResponse>('GET', '/api/preview');
    expect(preview.json).toMatchObject({ by: 'alice', day: SUN });
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('lets a moderator put a chosen order on Sunday before its post exists', async () => {
    const w = world();
    await dailyPost(w);
    const a = await commissionToday(w, 'alice');
    w.setNow(T0 + 5_000);
    const c = await commissionToday(w, 'carol');
    w.reddit.scores.set(c.postId, 9);
    const toast = async (day: string, post: string) =>
      (await w.call<{ showToast: string }>('POST', '/internal/form/pick-commission', { day, post })).json.showToast;

    expect(await toast(SAT, a.url)).toMatch(/Sundays/);
    expect(await toast(SUN, 'not a link')).toMatch(/link/);
    expect(await toast(SUN, `https://www.reddit.com/r/x/comments/${a.postId.slice(3)}/title/`)).toMatch(/u\/alice/);

    w.setNow(T0 + DAY_MS);
    w.setScene({ postId: null, postData: null });
    await w.call('POST', '/internal/scheduler/daily-post', {});
    const sunday = w.reddit.posts.filter((p) => p.postData.kind === 'daily' && p.postData.day === SUN).at(-1)!;
    expect(sunday.postData).toMatchObject({ by: 'alice' });
    // Too late once the post exists.
    expect(await toast(SUN, c.postId)).toMatch(/already exists/);
  });

  it('skips commissions whose post is gone, and falls back to the generator with none', async () => {
    const w = world();
    await dailyPost(w);
    const a = await commissionToday(w, 'alice');
    w.reddit.scores.delete(a.postId);
    w.setNow(T0 + DAY_MS);
    w.setScene({ postId: null, postData: null });
    await w.call('POST', '/internal/scheduler/daily-post', {});
    const sunday = w.reddit.posts.filter((p) => p.postData.kind === 'daily' && p.postData.day === SUN).at(-1)!;
    expect(sunday.postData).not.toHaveProperty('by');
    expect(sunday.title).not.toMatch(/Order by/);
    const order = generateOrder(SUN);
    expect(sunday.postData).toMatchObject({ day: SUN, title: order.title });
    open(w, sunday.id);
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.json.by).toBeNull();
    expect(init.json.commission).toBeNull();
  });
});

describe('a community order that stops working', () => {
  it('does not take Sunday down: the generator serves the day instead', async () => {
    const w = world();
    await dailyPost(w);
    const a = await commissionToday(w, 'alice');
    // Break the stored proof (as a later physics change would): the simulation refuses to serve it.
    const key = `comm:${a.cid}`;
    const rec = JSON.parse((await w.store.get(key)) as string) as { order: { master: { ev: number[]; endTick: number } } };
    rec.order.master = { ...rec.order.master, ev: [], endTick: 10 };
    await w.store.set(key, JSON.stringify(rec), { expiration: new Date(w.now() + 86_400_000) });
    w.setNow(T0 + DAY_MS);
    w.setScene({ postId: null, postData: null });
    await w.call('POST', '/internal/scheduler/daily-post', {});
    const sunday = w.reddit.posts.filter((p) => p.postData.kind === 'daily' && p.postData.day === SUN).at(-1)!;
    expect(sunday.postData).not.toHaveProperty('by');
    expect(sunday.postData).toMatchObject({ day: SUN, title: generateOrder(SUN).title });
  });
});

describe('week shelf', () => {
  it('fills one place a day, counts whole pieces and lights up at seven', async () => {
    const w = world(Date.UTC(2026, 11, 7, 10, 0, 0));
    for (let d = 0; d < 7; d++) {
      w.setNow(Date.UTC(2026, 11, 7 + d, 10, 0, 0));
      await dailyPost(w);
      w.as('alice');
      await w.call('POST', '/api/attempt', { log: masterLog(todayKey(w.now())) });
      const shelf = await w.call<ShelfResponse>('GET', '/api/shelf');
      expect(shelf.json.week.weekStart).toBe('2026-12-07');
      expect(shelf.json.week.filled).toBe(d + 1);
      expect(shelf.json.week.complete).toBe(d === 6);
      expect(shelf.json.week.slots[d]).toMatchObject({ isToday: true, isFuture: false });
      expect(shelf.json.week.slots[d]?.piece?.outcome).toBe('intact');
      if (d < 6) expect(shelf.json.week.slots[d + 1]).toMatchObject({ isFuture: true, piece: null });
    }
    const last = await w.call<ShelfResponse>('GET', '/api/shelf');
    expect(last.json.week).toMatchObject({ filled: 7, whole: 7, complete: true });
    expect(last.json.week.slots.map((s) => s.technique)).toEqual(['breath', 'fire', 'jacks', 'gravity', 'spin', 'master', 'commission']);
    expect(last.json.pieces).toHaveLength(7);
    // Another week of the same player is empty and reachable by any of its days.
    const before = await w.call<ShelfResponse>('GET', '/api/shelf?week=2026-12-02');
    expect(before.json.week).toMatchObject({ weekStart: '2026-11-30', filled: 0, complete: false });
    expect((await w.call('GET', '/api/shelf?week=soon')).status).toBe(400);
  });
});

describe('an empty subreddit', () => {
  it('answers every read with a sensible empty state', async () => {
    const w = world();
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.status).toBe(200);
    expect(init.json).toMatchObject({ day: SAT, isToday: true, by: null, commission: null, post: { kind: 'unknown' } });
    expect(init.json.stats).toMatchObject({ players: 0, attempts: 0, top: [] });
    const preview = await w.call<PreviewResponse>('GET', '/api/preview');
    expect(preview.json).toMatchObject({ players: 0, challenge: null, by: null });
    const board = await w.call<LeaderboardResponse>('GET', '/api/leaderboard');
    expect(board.json).toMatchObject({ top: [], me: null, players: 0 });
    const list = await w.call<CommissionsResponse>('GET', '/api/commissions');
    expect(list.json).toMatchObject({ sunday: SUN, items: [] });
    const ghost = await w.call<GhostResponse>('GET', '/api/ghost');
    expect(ghost.json).toMatchObject({ kind: 'master' });
    const shelf = await w.call<ShelfResponse>('GET', '/api/shelf');
    expect(shelf.json).toMatchObject({ pieces: [], week: { filled: 0, complete: false } });
    expect((await w.call('GET', '/api/replay')).status).toBe(404);
    expect((await w.call('GET', '/api/comment/preview')).status).toBe(409);
    expect((await w.call('POST', '/api/flair', {})).status).toBe(409);
    expect((await w.call('POST', '/api/challenge', {})).status).toBe(409);
    // The first player ever is first on the board.
    const first = await w.call<AttemptResponse>('POST', '/api/attempt', { log: masterLog(SAT) });
    expect(first.json).toMatchObject({ rank: 1, players: 1, percentile: 100, streak: 1 });
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('plays a commission post with nobody else around', async () => {
    const w = world();
    const made = await (async () => {
      await dailyPost(w);
      return commissionToday(w, 'alice');
    })();
    open(w, made.postId);
    w.as('alice');
    w.setNow(T0 + 60_000);
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.json.stats).toMatchObject({ players: 0, top: [] });
    expect(init.json.commission).toMatchObject({ players: 0, mine: null });
    const log: GestureLog = init.json.order.master;
    const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log });
    expect(res.json).toMatchObject({ rank: 1, players: 1 });
    const again = await w.call<InitResponse>('GET', '/api/init');
    expect(again.json.commission?.players).toBe(0); // the author's own play does not count as another player
    expect(again.json.commission?.mine).toBe(res.json.result.score);
  });
});
