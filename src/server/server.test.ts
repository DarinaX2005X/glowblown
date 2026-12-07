import { describe, expect, it } from 'vitest';
import type { AttemptResponse, ChallengeResponse, InitResponse, LeaderboardResponse, PostData } from '../shared/api';
import { addDays, todayKey } from '../shared/day';
import { postDataSize } from '../shared/postdata';
import { generateOrder, SIM_VERSION, type GestureLog } from '../shared/sim';
import { fakeReddit, memoryDeps, memoryStore, type MemoryScene } from './adapters/memory';
import { createApp } from './app';

const T0 = Date.UTC(2026, 11, 12, 10, 0, 0);

function world() {
  let now = T0;
  const store = memoryStore(() => now);
  const reddit = fakeReddit();
  let scene: MemoryScene = { postId: null, postData: null, viewer: { userId: 't2_alice', username: 'alice' } };
  const deps = memoryDeps(() => scene, { store, reddit, now: () => now });
  const app = createApp(deps);
  return {
    store,
    reddit,
    app,
    setNow: (ms: number) => {
      now = ms;
    },
    setScene: (s: Partial<MemoryScene>) => {
      scene = { ...scene, ...s };
    },
    async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; json: T }> {
      const res = await app.request(path, {
        method,
        headers: { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, json: (await res.json()) as T };
    },
  };
}

async function dailyPost(w: ReturnType<typeof world>) {
  await w.call('POST', '/internal/scheduler/daily-post', {});
  const post = w.reddit.posts.at(-1);
  if (!post) throw new Error('no post');
  w.setScene({ postId: post.id, postData: post.postData });
  return post;
}

function masterLog(day: string): GestureLog {
  return generateOrder(day).master;
}

describe('daily post', () => {
  it('is created once per UTC day whatever calls it', async () => {
    const w = world();
    await w.call('POST', '/internal/scheduler/daily-post', {});
    await w.call('POST', '/internal/scheduler/daily-post', {});
    await w.call('POST', '/internal/menu/daily-post', {});
    await w.call('POST', '/internal/triggers/on-app-upgrade', {});
    expect(w.reddit.posts).toHaveLength(1);
    const post = w.reddit.posts[0]!;
    expect(post.asUser).toBe(false);
    expect(post.postData.kind).toBe('daily');
    expect(post.postData.day).toBe(todayKey(T0));
    expect(postDataSize(post.postData)).toBeLessThanOrEqual(2048);
    expect(post.title).toMatch(/^Gaffer #\d+ · /);

    w.setNow(T0 + 86_400_000);
    await w.call('POST', '/internal/scheduler/daily-post', {});
    expect(w.reddit.posts).toHaveLength(2);
  });

  it('can be recreated after a moderator deletes it', async () => {
    const w = world();
    const post = await dailyPost(w);
    await w.call('POST', '/internal/triggers/on-post-delete', { type: 'PostDelete', postId: post.id });
    await w.call('POST', '/internal/menu/daily-post', {});
    expect(w.reddit.posts).toHaveLength(2);
  });
});

describe('attempts', () => {
  it('replays on the server, keeps the best and ranks it', async () => {
    const w = world();
    await dailyPost(w);
    const day = todayKey(T0);
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.status).toBe(200);
    expect(init.json.order.day).toBe(day);

    const log = masterLog(day);
    const first = await w.call<AttemptResponse>('POST', '/api/attempt', { log, client: { score: 0, hash: '' } });
    expect(first.status).toBe(200);
    expect(first.json.result.score).toBe(init.json.order.par.score);
    expect(first.json).toMatchObject({ improved: true, stored: true, rank: 1, players: 1, streak: 1 });

    // A worse attempt (stopped early) does not replace the best.
    w.setNow(T0 + 10_000);
    const cut = log.ev.findIndex((v, i) => i % 3 === 0 && v > 30);
    const early: GestureLog = { ...log, ev: cut < 0 ? log.ev : log.ev.slice(0, cut), endTick: 30 };
    const second = await w.call<AttemptResponse>('POST', '/api/attempt', { log: early, client: { score: 0, hash: 'x' } });
    expect(second.json).toMatchObject({ improved: false, stored: false, diverged: true });
    expect(second.json.result.outcome).toBe('unfinished');

    // Bob plays worse; alice stays first.
    w.setNow(T0 + 20_000);
    w.setScene({ viewer: { userId: 't2_bob', username: 'bob' } });
    await w.call('POST', '/api/attempt', { log: early, client: { score: 0, hash: '' } });
    const board = await w.call<LeaderboardResponse>('GET', '/api/leaderboard');
    expect(board.json.top.map((r) => r.username)).toEqual(['alice', 'bob']);
    expect(board.json.me?.rank).toBe(2);

    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('refuses tampered, foreign, stale and too fast attempts', async () => {
    const w = world();
    await dailyPost(w);
    const day = todayKey(T0);
    const log = masterLog(day);
    const bad = await w.call<{ ok: false; error: { code: string } }>('POST', '/api/attempt', {
      log: { ...log, ev: [0, 42, 0] },
    });
    expect(bad.status).toBe(400);
    const foreign = await w.call('POST', '/api/attempt', { log: masterLog(addDays(day, -1)) });
    expect(foreign.status).toBe(400);
    const stale = await w.call('POST', '/api/attempt', { log: { ...log, v: SIM_VERSION + 1 } });
    expect(stale.status).toBe(409);
    await w.call('POST', '/api/attempt', { log });
    const fast = await w.call('POST', '/api/attempt', { log });
    expect(fast.status).toBe(429);
  });

  it('lets logged-out players play without storing anything personal', async () => {
    const w = world();
    await dailyPost(w);
    w.setScene({ viewer: { userId: null, username: null } });
    const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log: masterLog(todayKey(T0)) });
    expect(res.json).toMatchObject({ stored: false, rank: null });
    const shelf = await w.call('GET', '/api/shelf');
    expect(shelf.status).toBe(401);
  });

  it('counts the streak only for the order of the current day', async () => {
    const w = world();
    for (let d = 0; d < 3; d++) {
      w.setNow(T0 + d * 86_400_000);
      await dailyPost(w);
      const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log: masterLog(todayKey(T0 + d * 86_400_000)) });
      expect(res.json.streak).toBe(d + 1);
    }
    // Skipping a day resets it.
    w.setNow(T0 + 5 * 86_400_000);
    await dailyPost(w);
    const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log: masterLog(todayKey(T0 + 5 * 86_400_000)) });
    expect(res.json.streak).toBe(1);
  });
});

describe('social actions', () => {
  it('creates one challenge post from the player and counts answers to it', async () => {
    const w = world();
    await dailyPost(w);
    const day = todayKey(T0);
    const noPiece = await w.call('POST', '/api/challenge', { day });
    expect(noPiece.status).toBe(409);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });
    const a = await w.call<ChallengeResponse>('POST', '/api/challenge', { day });
    const b = await w.call<ChallengeResponse>('POST', '/api/challenge', { day });
    expect(a.json.postId).toBe(b.json.postId);
    const challenge = w.reddit.posts.find((p) => p.id === a.json.postId)!;
    expect(challenge.asUser).toBe(true);
    const data: PostData = challenge.postData;
    expect(data.kind).toBe('challenge');
    expect(postDataSize(data)).toBeLessThanOrEqual(2048);

    w.setScene({ postId: challenge.id, postData: data, viewer: { userId: 't2_bob', username: 'bob' } });
    w.setNow(T0 + 60_000);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.json.challenge).toMatchObject({ from: 'alice', answers: 1 });
  });

  it('comments the score as the player, replying to one pinned app comment', async () => {
    const w = world();
    const post = await dailyPost(w);
    const day = todayKey(T0);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });
    await w.call('POST', '/api/comment', { day });
    await w.call('POST', '/api/comment', { day });
    w.setScene({ viewer: { userId: 't2_bob', username: 'bob' } });
    w.setNow(T0 + 60_000);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });
    await w.call('POST', '/api/comment', { day });
    const pinned = w.reddit.comments.filter((c) => !c.asUser);
    const replies = w.reddit.comments.filter((c) => c.asUser);
    expect(pinned).toHaveLength(1);
    expect(pinned[0]!.parentId).toBe(post.id);
    expect(replies).toHaveLength(2);
    expect(replies.every((r) => r.parentId === pinned[0]!.id)).toBe(true);
  });

  it('sets flair only when asked', async () => {
    const w = world();
    await dailyPost(w);
    await w.call('POST', '/api/attempt', { log: masterLog(todayKey(T0)) });
    expect(w.reddit.flairs).toHaveLength(0);
    const res = await w.call<{ ok: true; text: string }>('POST', '/api/flair', {});
    expect(res.json.text).toBe('Apprentice');
    expect(w.reddit.flairs).toEqual([{ username: 'alice', text: 'Apprentice' }]);
  });
});
