// Local development only: turns the page's query string into the post and viewer that Reddit would
// provide, and fills the in-memory world with a few rivals so every screen has something to show.
//
//   ?day=YYYY-MM-DD    order day (default today, UTC; up to 29 days back)
//   ?post=daily        the daily post of that day (default)
//   ?post=challenge    a challenge post from molten_rival for that day (with his ghost)
//   ?post=commission   a community order posted by molten_rival
//   ?post=sunday       the last Sunday, served as a community order by molten_rival
//   ?user=anon         logged out; ?user=<name> plays as that name (default local_gaffer)
//   ?crowd=0           no seeded rivals (an empty subreddit)

import { addDays, isDayKey, todayKey, weekday, type DayKey } from '../../shared/day';
import { replay, type GestureLog, type Order } from '../../shared/sim';
import type { PostData } from '../contract-next';
import type { FakeReddit } from '../adapters/memory';
import { memoryDeps, type MemoryStore } from '../adapters/memory';
import { createCommission } from '../core/commissions';
import { getDayOrder } from '../core/orders';
import { submitAttempt } from '../core/game';
import { K, expiry } from '../core/keys';
import { createChallenge, ensureDailyPost } from '../core/posts';
import type { Deps, Viewer } from '../core/ports';

export type LocalScene = {
  day: DayKey;
  kind: 'daily' | 'challenge' | 'commission';
  postId: string;
  postData: PostData;
  userId: string | null;
  username: string | null;
};

type SceneKind = 'daily' | 'challenge' | 'commission' | 'sunday';

const RIVALS = ['molten_rival', 'ember_ada', 'cold_kit', 'gaffer_bo'];

function viewerFor(name: string): Viewer {
  return { userId: `t2_${name.toLowerCase()}`, username: name };
}

export function parseViewer(search: string): Viewer {
  const user = new URLSearchParams(search).get('user');
  if (user === 'anon') return { userId: null, username: null };
  const name = user && /^[A-Za-z0-9_-]{3,20}$/.test(user) ? user : 'local_gaffer';
  return viewerFor(name);
}

function lastSunday(today: DayKey): DayKey {
  return addDays(today, -((weekday(today) + 1) % 7));
}

function shifted(log: GestureLog, ticks: number): GestureLog {
  const ev = log.ev.slice();
  for (let i = 0; i < ev.length; i += 3) ev[i] = (ev[i] ?? 0) + ticks;
  return { ...log, ev, endTick: log.endTick + ticks };
}

/** A few different runs of one order: the master's own and slightly late copies of it. */
function rivalLogs(order: Order): GestureLog[] {
  const out: GestureLog[] = [order.master];
  for (const ticks of [9, 21, 38]) {
    try {
      const log = shifted(order.master, ticks);
      if (replay(order, log).outcome !== 'unfinished') out.push(log);
    } catch {
      // A variant the sim refuses is simply not used.
    }
  }
  return out;
}

export type LocalWorld = { store: MemoryStore; reddit: FakeReddit; now: () => number };

/** Builds scenes over one in-memory world; each distinct post is seeded once. */
export function createScenes(world: LocalWorld) {
  const seeded = new Map<string, Omit<LocalScene, 'userId' | 'username'>>();

  function depsAs(viewer: Viewer): Deps {
    return memoryDeps(() => ({ postId: null, postData: null, viewer }), { store: world.store, reddit: world.reddit, now: world.now });
  }

  /** Seeding is not a player in a hurry: forget the pauses the rate limits keep per player. */
  async function resting(viewer: Viewer): Promise<void> {
    if (!viewer.userId) return;
    await world.store.del(K.rate(viewer.userId), K.rateOp('commission', viewer.userId));
  }

  /** Rivals already seeded per day, so two scenes of one day do not play the same names twice. */
  const played = new Map<DayKey, number>();

  async function seedRivals(day: DayKey, count: number): Promise<void> {
    const have = played.get(day) ?? 0;
    if (have >= count) return;
    const order = (await getDayOrder(depsAs(viewerFor(RIVALS[0] as string)), day)).order;
    const logs = rivalLogs(order);
    for (let i = have; i < count; i++) {
      const rival = viewerFor(RIVALS[i] as string);
      const log = logs[i % logs.length] as GestureLog;
      try {
        await resting(rival);
        await submitAttempt(depsAs(rival), rival, { kind: 'day', day, challengePostId: null }, { log, client: { score: 0, hash: '' } });
      } catch (error) {
        console.warn(`[local] could not seed ${rival.username}:`, error instanceof Error ? error.message : error);
      }
    }
    played.set(day, count);
  }

  function postOf(id: string) {
    const post = world.reddit.posts.find((p) => p.id === id);
    if (!post) throw new Error(`seeded post ${id} missing`);
    return post;
  }

  async function seed(day: DayKey, kind: SceneKind, crowd: number): Promise<Omit<LocalScene, 'userId' | 'username'>> {
    // One author per kind of scene, so the seeding calls never hit each other's rate limits.
    const authorIndex = kind === 'sunday' ? 1 : kind === 'commission' ? 2 : 0;
    const author = viewerFor(RIVALS[authorIndex] as string);
    const authorDeps = depsAs(author);
    const sceneDay = kind === 'sunday' ? lastSunday(todayKey(world.now())) : day;
    if (kind !== 'daily' || crowd > 0) await seedRivals(sceneDay, Math.max(crowd, kind === 'daily' ? 0 : authorIndex + 1));

    if (kind === 'sunday') {
      // The week's winner: the rival's commission becomes the order of that Sunday.
      await resting(author);
      const made = await createCommission(authorDeps, author, { day: sceneDay });
      await world.store.set(K.pick(sceneDay), made.cid, { expiration: expiry(world.now()) });
      await world.store.del(K.order(sceneDay));
    }
    if (kind === 'challenge') {
      const made = await createChallenge(authorDeps, author, day, undefined);
      const post = postOf(made.postId);
      return { day, kind: 'challenge', postId: post.id, postData: post.postData };
    }
    if (kind === 'commission') {
      await resting(author);
      const made = await createCommission(authorDeps, author, { day });
      const post = postOf(made.postId);
      return { day: post.postData.day, kind: 'commission', postId: post.id, postData: post.postData };
    }
    const made = await ensureDailyPost(authorDeps, sceneDay);
    if (!made.postId) throw new Error('daily post was not created');
    const post = postOf(made.postId);
    return { day: sceneDay, kind: 'daily', postId: post.id, postData: post.postData };
  }

  return {
    async scene(search: string): Promise<LocalScene> {
      const q = new URLSearchParams(search);
      const dayParam = q.get('day');
      const day = dayParam && isDayKey(dayParam) ? dayParam : todayKey(world.now());
      const raw = q.get('post');
      const kind: SceneKind = raw === 'challenge' || raw === 'commission' || raw === 'sunday' ? raw : 'daily';
      const crowd = q.get('crowd') === '0' ? 0 : q.get('crowd') === null ? RIVALS.length : Math.min(RIVALS.length, Math.max(0, Number(q.get('crowd')) || 0));
      const key = `${kind}:${day}:${crowd}`;
      let base = seeded.get(key);
      if (!base) {
        base = await seed(day, kind, crowd);
        seeded.set(key, base);
      }
      const viewer = parseViewer(search);
      return { ...base, userId: viewer.userId, username: viewer.username };
    },
  };
}
