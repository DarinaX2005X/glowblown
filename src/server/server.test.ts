import { describe, expect, it } from 'vitest';
import type { AttemptResponse, ChallengeResponse, CommentResponse } from '../shared/api';
import { addDays, todayKey } from '../shared/day';
import { SIM_VERSION, type GestureLog } from '../shared/sim';
import type {
  CommentPreviewResponse,
  FlairResponse,
  GhostResponse,
  ImageResponse,
  InitResponse,
  LeaderboardResponse,
  PostData,
  PreviewResponse,
} from './contract-next';
import { getDayOrder } from './core/orders';
import { postDataSize } from './core/postdata';
import { dailyPost, DAY_MS, masterLog, open, pngDataUrl, T0, world } from './test-world';

describe('daily post', () => {
  it('is created once per UTC day whatever calls it, with its Workshop talk pinned', async () => {
    const w = world();
    await w.call('POST', '/internal/scheduler/daily-post', {});
    await w.call('POST', '/internal/scheduler/daily-post', {});
    await w.call('POST', '/internal/menu/daily-post', {});
    await w.call('POST', '/internal/triggers/on-app-upgrade', {});
    const daily = w.reddit.posts.filter((p) => p.postData.kind === 'daily');
    expect(daily).toHaveLength(1);
    const post = daily[0]!;
    expect(post.asUser).toBe(false);
    expect(post.postData.day).toBe(todayKey(T0));
    expect(postDataSize(post.postData)).toBeLessThanOrEqual(2048);
    expect(post.title).toMatch(/^Glowblown #\d+ · /);

    // The pinned comment is the app's, made once, and carries the prompt of the day.
    const pinned = w.reddit.comments.filter((c) => c.parentId === post.id);
    expect(pinned).toHaveLength(1);
    expect(pinned[0]!.asUser).toBe(false);
    expect(pinned[0]!.text).toMatch(/^\*\*Workshop talk:\*\* /);

    w.setNow(T0 + DAY_MS);
    await w.call('POST', '/internal/scheduler/daily-post', {});
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'daily')).toHaveLength(2);
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('can be recreated after a moderator deletes it', async () => {
    const w = world();
    const post = await dailyPost(w);
    await w.call('POST', '/internal/triggers/on-post-delete', { type: 'PostDelete', postId: post.id });
    await w.call('POST', '/internal/menu/daily-post', {});
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'daily')).toHaveLength(2);
    // Deleting twice is harmless.
    await w.call('POST', '/internal/triggers/on-post-delete', { type: 'PostDelete', postId: post.id });
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('makes a new post when the post of the day was removed, and keeps the results', async () => {
    const w = world();
    const first = await dailyPost(w);
    const day = todayKey(T0);
    const dailyPosts = () => w.reddit.posts.filter((p) => p.postData.kind === 'daily');
    // Without a removal the menu is idempotent.
    await w.call('POST', '/internal/menu/daily-post', {});
    expect(dailyPosts()).toHaveLength(1);
    w.reddit.removed.add(first.id);
    await w.call('POST', '/internal/menu/daily-post', {});
    expect(dailyPosts()).toHaveLength(2);
    const second = dailyPosts()[1]!;
    expect(w.store.keysWithoutTtl()).toEqual([]);
    // The new post is the day's post now: asking again does nothing.
    await w.call('POST', '/internal/menu/daily-post', {});
    await w.call('POST', '/internal/scheduler/daily-post', {});
    expect(dailyPosts()).toHaveLength(2);
    expect((await w.store.hGetAll(`daily:${day}`)).postId).toBe(second.id);
    // Removing the old post's record later does not touch the day's key.
    await w.call('POST', '/internal/triggers/on-post-delete', { type: 'PostDelete', postId: first.id });
    expect((await w.store.hGetAll(`daily:${day}`)).postId).toBe(second.id);
  });

  it('replaces a live post only when the form asks for it', async () => {
    const w = world();
    const first = await dailyPost(w);
    const day = todayKey(T0);
    const dailyPosts = () => w.reddit.posts.filter((p) => p.postData.kind === 'daily');
    await w.call('POST', '/internal/form/date-post', { day, replace: false });
    await w.call('POST', '/internal/form/date-post', { day });
    expect(dailyPosts()).toHaveLength(1);
    await w.call('POST', '/internal/form/date-post', { day, replace: true });
    expect(dailyPosts()).toHaveLength(2);
    const second = dailyPosts()[1]!;
    expect(second.id).not.toBe(first.id);
    expect((await w.store.hGetAll(`daily:${day}`)).postId).toBe(second.id);
    // The old post stays as it was.
    expect(w.reddit.removed.has(first.id)).toBe(false);
    // A past day works the same way.
    const past = addDays(day, -1);
    await w.call('POST', '/internal/form/date-post', { day: past });
    await w.call('POST', '/internal/form/date-post', { day: past });
    expect(dailyPosts()).toHaveLength(3);
    await w.call('POST', '/internal/form/date-post', { day: past, replace: true });
    expect(dailyPosts()).toHaveLength(4);
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('survives Reddit refusing the post and tries again on the next call', async () => {
    const w = world();
    w.reddit.failNext.post = true;
    await w.call('POST', '/internal/scheduler/daily-post', {});
    expect(w.reddit.posts).toHaveLength(0);
    await w.call('POST', '/internal/scheduler/daily-post', {});
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'daily')).toHaveLength(1);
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
    expect(init.json.talk.prompt.length).toBeGreaterThan(10);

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
    w.as('bob');
    await w.call('POST', '/api/attempt', { log: early, client: { score: 0, hash: '' } });
    const board = await w.call<LeaderboardResponse>('GET', '/api/leaderboard');
    expect(board.json.scope).toBe('day');
    expect(board.json.top.map((r) => r.username)).toEqual(['alice', 'bob']);
    expect(board.json.me).toMatchObject({ rank: 2, username: 'bob' });
    // Rows carry the silhouette and time for the board's mini glass.
    expect(board.json.top[0]?.profile).toEqual(first.json.result.profile);
    expect(board.json.top[0]?.timeTicks).toBe(first.json.result.timeTicks);
    expect(board.json.me?.profile).toBeDefined();
    expect(board.json.me?.timeTicks).toBeGreaterThan(0);
    // The stored piece remembers the order's glass and silhouette; the preview tells the viewer's rank.
    const mine = await w.call<InitResponse>('GET', '/api/init');
    expect(mine.json.me.best?.glass).toBe(init.json.order.glass);
    expect(mine.json.me.best?.target).toEqual(init.json.order.target);
    const pre = await w.call<PreviewResponse>('GET', '/api/preview');
    expect(pre.json.me.rank).toBe(2);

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
    w.anonymous();
    const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log: masterLog(todayKey(T0)) });
    expect(res.json).toMatchObject({ stored: false, rank: null });
    const shelf = await w.call('GET', '/api/shelf');
    expect(shelf.status).toBe(401);
    expect((await w.call('POST', '/api/image', { image: pngDataUrl() })).status).toBe(401);
  });

  it('counts the streak only for the order of the current day', async () => {
    const w = world();
    for (let d = 0; d < 3; d++) {
      w.setNow(T0 + d * DAY_MS);
      await dailyPost(w);
      const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log: masterLog(todayKey(T0 + d * DAY_MS)) });
      expect(res.json.streak).toBe(d + 1);
    }
    // Skipping a day resets it.
    w.setNow(T0 + 5 * DAY_MS);
    await dailyPost(w);
    const res = await w.call<AttemptResponse>('POST', '/api/attempt', { log: masterLog(todayKey(T0 + 5 * DAY_MS)) });
    expect(res.json.streak).toBe(1);
  });
});

describe('challenge and ghost', () => {
  it('posts one challenge from the player, keeps the rival run as a ghost and counts answers', async () => {
    const w = world();
    await dailyPost(w);
    const day = todayKey(T0);
    const noPiece = await w.call('POST', '/api/challenge', { day });
    expect(noPiece.status).toBe(409);
    const log = masterLog(day);
    await w.call('POST', '/api/attempt', { log });

    const a = await w.call<ChallengeResponse>('POST', '/api/challenge', { day });
    const b = await w.call<ChallengeResponse>('POST', '/api/challenge', { day });
    expect(a.json.postId).toBe(b.json.postId);
    const challenge = w.reddit.posts.find((p) => p.id === a.json.postId)!;
    expect(challenge.asUser).toBe(true);
    // No card came from the player: the post gets the server's silhouette card.
    expect(challenge.shareImageUrl).toMatch(/^https:\/\/i\.redd\.it\//);
    const data: PostData = challenge.postData;
    expect(data.kind).toBe('challenge');
    expect(postDataSize(data)).toBeLessThanOrEqual(2048);
    expect(w.reddit.comments.some((c) => c.parentId === challenge.id && /Workshop talk/.test(c.text))).toBe(true);

    // Bob opens the challenge post: the ghost is alice's run exactly as she posted it.
    w.as('bob');
    open(w, challenge.id);
    w.setNow(T0 + 60_000);
    const ghost = await w.call<GhostResponse>('GET', '/api/ghost');
    expect(ghost.json).toMatchObject({ ok: true, kind: 'rival', username: 'alice' });
    expect(ghost.json.log).toEqual(log);
    expect(ghost.json.score).toBeGreaterThan(0);

    await w.call('POST', '/api/attempt', { log });
    const init = await w.call<InitResponse>('GET', '/api/init');
    expect(init.json.challenge).toMatchObject({ from: 'alice', answers: 1 });
    const board = await w.call<LeaderboardResponse>('GET', '/api/leaderboard?scope=post');
    expect(board.json).toMatchObject({ scope: 'post', players: 1 });
    expect(board.json.top[0]).toMatchObject({ username: 'bob', rank: 1 });
    expect(board.json.top[0]?.profile).toBeDefined();
    expect(board.json.top[0]?.timeTicks).toBeGreaterThan(0);

    // Deleting the challenge post removes everything scoped to it, and alice may challenge again.
    await w.call('POST', '/internal/triggers/on-post-delete', { type: 'PostDelete', postId: challenge.id });
    expect(await w.store.get(`ghost:${challenge.id}`)).toBeUndefined();
    expect(await w.store.zCard(`answers:${challenge.id}`)).toBe(0);
    expect(w.store.keysWithoutTtl()).toEqual([]);
    w.as('alice');
    w.setNow(T0 + 120_000);
    const again = await w.call<ChallengeResponse>('POST', '/api/challenge', { day });
    expect(again.json.postId).not.toBe(challenge.id);
  });

  it('serves the master as the ghost of a daily post, and the first place on request', async () => {
    const w = world();
    await dailyPost(w);
    const day = todayKey(T0);
    const master = await w.call<GhostResponse>('GET', '/api/ghost');
    expect(master.json).toMatchObject({ kind: 'master', outcome: 'intact' });
    expect(master.json.log).toEqual(masterLog(day));
    // With nobody on the board, "top" falls back to the master.
    expect((await w.call<GhostResponse>('GET', '/api/ghost?who=top')).json.kind).toBe('master');
    await w.call('POST', '/api/attempt', { log: masterLog(day) });
    const top = await w.call<GhostResponse>('GET', '/api/ghost?who=top');
    expect(top.json).toMatchObject({ kind: 'top', username: 'alice' });
  });
});

describe('score comment, card and flair', () => {
  it('comments the score as the player under the pinned thread, with the piece in blocks', async () => {
    const w = world();
    const post = await dailyPost(w);
    const day = todayKey(T0);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });

    const preview = await w.call<CommentPreviewResponse>('GET', '/api/comment/preview');
    expect(preview.json.text).toMatch(/^Glowblown No\. \d+ · .+ · \d+% · \d+ heats?/);
    expect(preview.json.text).toMatch(/[▁▂▃▄▅▆▇█]{6}/);

    await w.call('POST', '/api/comment', { day });
    await w.call('POST', '/api/comment', { day });
    w.as('bob');
    w.setNow(T0 + 60_000);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });
    await w.call('POST', '/api/comment', { day });
    const pinned = w.reddit.comments.filter((c) => !c.asUser);
    const replies = w.reddit.comments.filter((c) => c.asUser);
    expect(pinned).toHaveLength(1);
    expect(pinned[0]!.parentId).toBe(post.id);
    expect(replies).toHaveLength(2);
    expect(replies.every((r) => r.parentId === pinned[0]!.id)).toBe(true);
    expect(replies[0]!.text).toBe(preview.json.text);
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('uploads a card, attaches only that card, and refuses anything else', async () => {
    const w = world();
    await dailyPost(w);
    const day = todayKey(T0);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });

    expect((await w.call('POST', '/api/image', { image: 'not an image' })).status).toBe(400);
    expect((await w.call('POST', '/api/image', { image: pngDataUrl(8, 8) })).status).toBe(400);
    expect((await w.call('POST', '/api/image', { image: `data:image/png;base64,${'A'.repeat(900_000)}` })).status).toBe(400);
    // Only the server's own silhouette card of the daily post was uploaded so far, nothing of these.
    expect(w.reddit.uploads).toHaveLength(1);

    const up = await w.call<ImageResponse>('POST', '/api/image', { image: pngDataUrl() });
    expect(up.status).toBe(200);
    expect(up.json.mediaUrl).toMatch(/^https:\/\/i\.redd\.it\//);
    // Another player cannot use alice's card, and an invented link is refused.
    w.as('bob');
    w.setNow(T0 + 60_000);
    await w.call('POST', '/api/attempt', { log: masterLog(day) });
    expect((await w.call('POST', '/api/comment', { day, image: up.json.mediaUrl })).status).toBe(400);
    expect((await w.call('POST', '/api/comment', { day, image: 'https://evil.example/x.png' })).status).toBe(400);

    w.as('alice');
    w.setNow(T0 + 120_000);
    const comment = await w.call<CommentResponse>('POST', '/api/comment', { day, image: up.json.mediaUrl });
    expect(comment.status).toBe(200);
    expect(w.reddit.comments.find((c) => c.id === comment.json.commentId)?.imageUrl).toBe(up.json.mediaUrl);
    const ch = await w.call<ChallengeResponse>('POST', '/api/challenge', { day, image: up.json.mediaUrl });
    expect(w.reddit.posts.find((p) => p.id === ch.json.postId)?.shareImageUrl).toBe(up.json.mediaUrl);

    // Reddit refusing the upload says so and posts nothing.
    w.setNow(T0 + 180_000);
    w.reddit.failNext.upload = true;
    expect((await w.call('POST', '/api/image', { image: pngDataUrl() })).status).toBe(403);
    expect(w.store.keysWithoutTtl()).toEqual([]);
  });

  it('sets flair with the rank and the number of whole pieces, only when asked', async () => {
    const w = world();
    await dailyPost(w);
    await w.call('POST', '/api/attempt', { log: masterLog(todayKey(T0)) });
    expect(w.reddit.flairs).toHaveLength(0);
    const res = await w.call<FlairResponse>('POST', '/api/flair', {});
    expect(res.json).toMatchObject({ text: 'Apprentice · 1 piece', rank: 'Apprentice', pieces: 1 });
    expect(w.reddit.flairs).toEqual([{ username: 'alice', text: 'Apprentice · 1 piece' }]);
    w.reddit.failNext.flair = true;
    expect((await w.call('POST', '/api/flair', {})).status).toBe(403);
  });
});

describe('deleting a Glowblown post from the menu', () => {
  it('deletes the app post, frees the day for a new post and keeps the results', async () => {
    const w = world();
    const post = await dailyPost(w);
    const day = todayKey(T0);
    await w.store.zAdd(`board:${day}`, { member: 't2_alice', score: 5 });
    const res = await w.call<{ showToast: { text: string } }>('POST', '/internal/menu/delete-post', { location: 'post', targetId: post.id });
    expect(res.json.showToast.text).toBe('Post deleted');
    expect(w.reddit.deleted.has(post.id)).toBe(true);
    expect(await w.store.hGetAll(`daily:${day}`)).toEqual({});
    expect(await w.store.zCard(`board:${day}`)).toBe(1);
    await w.call('POST', '/internal/menu/daily-post', {});
    expect(w.reddit.posts.filter((p) => p.postData.kind === 'daily')).toHaveLength(2);
    // The delete trigger that follows does not touch the day's data either.
    await w.call('POST', '/internal/triggers/on-post-delete', { type: 'PostDelete', postId: post.id });
    expect(await w.store.zCard(`board:${day}`)).toBe(1);
  });

  it('refuses a post written by a player or one that does not exist', async () => {
    const w = world();
    const post = await dailyPost(w);
    const day = todayKey(T0);
    const mine = await w.reddit.submitUserPost({ title: 't', postData: post.postData, text: 'x' });
    const a = await w.call<{ showToast: string }>('POST', '/internal/menu/delete-post', { location: 'post', targetId: mine.id });
    expect(a.json.showToast).toBe('Only Glowblown posts can be deleted here');
    const b = await w.call<{ showToast: string }>('POST', '/internal/menu/delete-post', { location: 'post', targetId: 't3_nope' });
    expect(b.json.showToast).toBe('Only Glowblown posts can be deleted here');
    expect(w.reddit.deleted.size).toBe(0);
    expect((await w.store.hGetAll(`daily:${day}`)).postId).toBe(post.id);
  });

  it('numbers a post by its date even when the order was cached under the old numbering', async () => {
    const w = world(Date.UTC(2026, 11, 8, 10, 0, 0));
    for (const [day, n] of [['2026-12-07', 7], ['2026-12-08', 8]] as const) {
      const { order } = await getDayOrder(w.deps, day);
      await w.store.set(`order:${day}`, JSON.stringify({ order: { ...order, dayNumber: n - 1 } }));
      await w.call('POST', '/internal/form/date-post', { day });
      expect(w.reddit.posts.at(-1)!.title).toMatch(new RegExp(`^Glowblown #${n} · `));
    }
  });
});
