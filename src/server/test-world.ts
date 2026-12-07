// Shared set-up of the server tests: an app over in-memory Redis and a fake Reddit, with a clock
// the test moves and a viewer/post the test switches. Not a test file itself.

import { generateOrder, type GestureLog } from '../shared/sim';
import { fakeReddit, memoryDeps, memoryStore, type MemoryScene } from './adapters/memory';
import { createApp } from './app';

/** Saturday 12 December 2026, 10:00 UTC. Sunday the 13th is the first community Sunday. */
export const T0 = Date.UTC(2026, 11, 12, 10, 0, 0);
export const DAY_MS = 86_400_000;

export type World = ReturnType<typeof world>;

export function world(start: number = T0) {
  let now = start;
  const store = memoryStore(() => now);
  const reddit = fakeReddit();
  let scene: MemoryScene = { postId: null, postData: null, viewer: { userId: 't2_alice', username: 'alice' } };
  const deps = memoryDeps(() => scene, { store, reddit, now: () => now });
  const app = createApp(deps);
  return {
    store,
    reddit,
    app,
    deps,
    now: () => now,
    setNow: (ms: number) => {
      now = ms;
    },
    setScene: (s: Partial<MemoryScene>) => {
      scene = { ...scene, ...s };
    },
    as(name: string) {
      scene = { ...scene, viewer: { userId: `t2_${name}`, username: name } };
    },
    anonymous() {
      scene = { ...scene, viewer: { userId: null, username: null } };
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

/** Creates the daily post of the clock's day and opens it as the current post. */
export async function dailyPost(w: World) {
  await w.call('POST', '/internal/scheduler/daily-post', {});
  const post = w.reddit.posts.filter((p) => p.postData.kind === 'daily').at(-1);
  if (!post) throw new Error('no daily post');
  w.setScene({ postId: post.id, postData: post.postData });
  return post;
}

/** Opens a post the fake Reddit holds as the current post. */
export function open(w: World, postId: string) {
  const post = w.reddit.posts.find((p) => p.id === postId);
  if (!post) throw new Error(`no post ${postId}`);
  w.setScene({ postId: post.id, postData: post.postData });
  return post;
}

/** The master's own run of the day: an intact piece that scores exactly par. */
export function masterLog(day: string): GestureLog {
  return generateOrder(day).master;
}

/** A tiny but valid PNG header of 96 x 96 pixels, enough for the card checks. */
export function pngDataUrl(width = 96, height = 96): string {
  const bytes = new Uint8Array(64);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const dv = new DataView(bytes.buffer);
  dv.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  dv.setUint32(16, width);
  dv.setUint32(20, height);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `data:image/png;base64,${btoa(bin)}`;
}
