// In-memory platform for local development and tests. Behaves like the subset of Devvit Redis
// in ports.ts (including TTL), records what would have been posted to Reddit.

import type { PostData } from '../contract-next';
import type { CreatedThing, Deps, RedditPort, RequestContext, Store, UploadedImage, Viewer, ZMember } from '../core/ports';

type Entry =
  | { kind: 'str'; value: string; expiresAt: number | null }
  | { kind: 'hash'; value: Map<string, string>; expiresAt: number | null }
  | { kind: 'zset'; value: Map<string, number>; expiresAt: number | null };

export type MemoryStore = Store & {
  dump(): Record<string, unknown>;
  /** Keys that would live forever. Devvit Rules want user data to expire; tests keep this empty. */
  keysWithoutTtl(): string[];
};

export function memoryStore(now: () => number = Date.now): MemoryStore {
  const data = new Map<string, Entry>();

  function live(key: string): Entry | undefined {
    const e = data.get(key);
    if (e && e.expiresAt !== null && e.expiresAt <= now()) {
      data.delete(key);
      return undefined;
    }
    return e;
  }
  function hash(key: string): Map<string, string> {
    const e = live(key);
    if (e?.kind === 'hash') return e.value;
    if (e) throw new Error(`WRONGTYPE ${key}`);
    const value = new Map<string, string>();
    data.set(key, { kind: 'hash', value, expiresAt: null });
    return value;
  }
  function zset(key: string): Map<string, number> {
    const e = live(key);
    if (e?.kind === 'zset') return e.value;
    if (e) throw new Error(`WRONGTYPE ${key}`);
    const value = new Map<string, number>();
    data.set(key, { kind: 'zset', value, expiresAt: null });
    return value;
  }
  function sorted(key: string): ZMember[] {
    const e = live(key);
    if (!e || e.kind !== 'zset') return [];
    return [...e.value.entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0));
  }

  return {
    async get(key) {
      const e = live(key);
      return e?.kind === 'str' ? e.value : undefined;
    },
    async set(key, value, options) {
      data.set(key, { kind: 'str', value, expiresAt: options?.expiration ? options.expiration.getTime() : null });
      return 'OK';
    },
    async del(...keys) {
      for (const k of keys) data.delete(k);
    },
    async expire(key, seconds) {
      const e = live(key);
      if (e) e.expiresAt = now() + seconds * 1000;
    },
    async mGet(keys) {
      return keys.map((k) => {
        const e = live(k);
        return e?.kind === 'str' ? e.value : null;
      });
    },
    async hGet(key, field) {
      const e = live(key);
      return e?.kind === 'hash' ? e.value.get(field) : undefined;
    },
    async hSet(key, fieldValues) {
      const h = hash(key);
      let added = 0;
      for (const [f, v] of Object.entries(fieldValues)) {
        if (!h.has(f)) added++;
        h.set(f, v);
      }
      return added;
    },
    async hSetNX(key, field, value) {
      const h = hash(key);
      if (h.has(field)) return 0;
      h.set(field, value);
      return 1;
    },
    async hGetAll(key) {
      const e = live(key);
      return e?.kind === 'hash' ? Object.fromEntries(e.value) : {};
    },
    async hDel(key, fields) {
      const e = live(key);
      if (e?.kind !== 'hash') return 0;
      let n = 0;
      for (const f of fields) if (e.value.delete(f)) n++;
      return n;
    },
    async hIncrBy(key, field, value) {
      const h = hash(key);
      const next = Number(h.get(field) ?? 0) + value;
      h.set(field, String(next));
      return next;
    },
    async zAdd(key, ...members) {
      const z = zset(key);
      let added = 0;
      for (const m of members) {
        if (!z.has(m.member)) added++;
        z.set(m.member, m.score);
      }
      return added;
    },
    async zScore(key, member) {
      const e = live(key);
      return e?.kind === 'zset' ? e.value.get(member) : undefined;
    },
    async zRank(key, member) {
      const i = sorted(key).findIndex((m) => m.member === member);
      return i < 0 ? undefined : i;
    },
    async zCard(key) {
      const e = live(key);
      return e?.kind === 'zset' ? e.value.size : 0;
    },
    async zRange(key, start, stop, options) {
      const list = sorted(key);
      if (options.reverse) list.reverse();
      const end = stop < 0 ? list.length + stop : stop;
      return list.slice(start, end + 1);
    },
    async zRem(key, members) {
      const e = live(key);
      if (e?.kind !== 'zset') return 0;
      let n = 0;
      for (const m of members) if (e.value.delete(m)) n++;
      return n;
    },
    dump() {
      const out: Record<string, unknown> = {};
      for (const k of [...data.keys()].sort()) {
        const e = live(k);
        if (!e) continue;
        out[k] = e.kind === 'str' ? e.value : Object.fromEntries(e.value);
      }
      return out;
    },
    keysWithoutTtl() {
      return [...data.keys()].filter((k) => live(k)?.expiresAt === null).sort();
    },
  };
}

export type FakeReddit = RedditPort & {
  posts: { id: string; title: string; postData: PostData; asUser: boolean; shareImageUrl: string | null }[];
  comments: { id: string; parentId: string; text: string; asUser: boolean; imageUrl: string | null }[];
  flairs: { username: string; text: string }[];
  uploads: { mediaId: string; mediaUrl: string; dataUrl: string }[];
  /** Net votes per post id; posts without an entry count 1 (their author's own vote). Delete a post to make it vanish. */
  scores: Map<string, number>;
  /** Post ids a moderator removed (still readable, but gone from the feed). */
  removed: Set<string>;
  /** Post ids the app deleted for good. */
  deleted: Set<string>;
  /** Make the next call of that kind fail, to exercise the "Reddit said no" paths. */
  failNext: { post: boolean; comment: boolean; flair: boolean; upload: boolean };
};

export function fakeReddit(): FakeReddit {
  let n = 0;
  const posts: FakeReddit['posts'] = [];
  const comments: FakeReddit['comments'] = [];
  const flairs: FakeReddit['flairs'] = [];
  const uploads: FakeReddit['uploads'] = [];
  const scores = new Map<string, number>();
  const removed = new Set<string>();
  const deleted = new Set<string>();
  const failNext = { post: false, comment: false, flair: false, upload: false };
  const thing = (prefix: string): CreatedThing => {
    n++;
    const id = `${prefix}_local${n}`;
    return { id, url: `http://localhost/${id}` };
  };
  const trip = (kind: keyof typeof failNext): void => {
    if (failNext[kind]) {
      failNext[kind] = false;
      throw new Error(`fake reddit refused: ${kind}`);
    }
  };
  return {
    posts,
    comments,
    flairs,
    uploads,
    scores,
    removed,
    deleted,
    failNext,
    async submitDailyPost({ title, postData, shareImageUrl }) {
      trip('post');
      const t = thing('t3');
      posts.push({ id: t.id, title, postData, asUser: false, shareImageUrl: shareImageUrl ?? null });
      scores.set(t.id, 1);
      return t;
    },
    async submitUserPost({ title, postData, shareImageUrl }) {
      trip('post');
      const t = thing('t3');
      posts.push({ id: t.id, title, postData, asUser: true, shareImageUrl: shareImageUrl ?? null });
      scores.set(t.id, 1);
      return t;
    },
    async submitPinnedComment(postId, text) {
      trip('comment');
      const t = thing('t1');
      comments.push({ id: t.id, parentId: postId, text, asUser: false, imageUrl: null });
      return t.id;
    },
    async submitUserReply(parentId, text, imageUrl) {
      trip('comment');
      const t = thing('t1');
      comments.push({ id: t.id, parentId, text, asUser: true, imageUrl: imageUrl ?? null });
      return t;
    },
    async setUserFlair(username, text) {
      trip('flair');
      flairs.push({ username, text });
    },
    async snoovatarUrl() {
      return null;
    },
    async postScore(postId) {
      return scores.get(postId) ?? null;
    },
    async postGone(postId) {
      return removed.has(postId);
    },
    async deleteAppPost(postId) {
      const post = posts.find((p) => p.id === postId);
      if (!post || post.asUser || deleted.has(postId)) return 'foreign';
      scores.delete(postId);
      deleted.add(postId);
      return 'deleted';
    },
    async uploadImage(dataUrl): Promise<UploadedImage> {
      trip('upload');
      const id = `img${uploads.length + 1}`;
      const asset = { mediaId: id, mediaUrl: `https://i.redd.it/${id}.png`, dataUrl };
      uploads.push(asset);
      return { mediaId: asset.mediaId, mediaUrl: asset.mediaUrl };
    },
  };
}

export type MemoryScene = {
  postId: string | null;
  postData: PostData | null;
  viewer: Viewer;
};

/** Deps whose request context is whatever `scene()` returns at call time. */
export function memoryDeps(scene: () => MemoryScene, options: { now?: () => number; store?: Store; reddit?: RedditPort } = {}): Deps {
  const now = options.now ?? Date.now;
  return {
    store: options.store ?? memoryStore(now),
    reddit: options.reddit ?? fakeReddit(),
    now,
    ctx(): RequestContext {
      const s = scene();
      return {
        postId: s.postId,
        subredditName: 'glowblown_local',
        postData: s.postData,
        viewer: async () => s.viewer,
      };
    },
  };
}
