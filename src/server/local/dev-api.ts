// Local development: the real /api routes over in-memory Redis and a fake Reddit.
// Loaded by vite.local.config.ts; never part of the Devvit build (src/server/index.ts does not import it).
//
// The page's own query string (the Referer of every request) decides which post and player this is,
// see ./scene.ts. The client shim asks GET /api/_local/scene?<same query> once at load for its
// `context` (post id, post data, player). `?crowd=0` opens an empty subreddit: a world of its own
// without the seeded rivals, so both can be tried side by side.

import { getRequestListener } from '@hono/node-server';
import { fakeReddit, memoryDeps, memoryStore } from '../adapters/memory';
import { createApp } from '../app';
import { createScenes, type LocalScene } from './scene';

function buildWorld() {
  const store = memoryStore();
  const reddit = fakeReddit();
  const scenes = createScenes({ store, reddit, now: () => Date.now() });
  let current: LocalScene | null = null;
  const deps = memoryDeps(
    () => ({
      postId: current?.postId ?? null,
      postData: current?.postData ?? null,
      viewer: { userId: current?.userId ?? null, username: current?.username ?? null },
    }),
    { store, reddit }
  );
  const handle = getRequestListener(createApp(deps).fetch);
  return {
    store,
    reddit,
    scene: (search: string) => scenes.scene(search),
    use(scene: LocalScene) {
      current = scene;
    },
    handle,
  };
}

const worlds = { crowd: buildWorld(), empty: buildWorld() };

function worldFor(search: string) {
  return new URLSearchParams(search).get('crowd') === '0' ? worlds.empty : worlds.crowd;
}

function searchOf(req: { headers: { referer?: string | string[] | undefined }; url?: string | undefined }): string {
  if (req.url?.startsWith('/api/_local/scene')) return `?${new URL(req.url, 'http://localhost').searchParams.toString()}`;
  const referer = req.headers.referer;
  if (typeof referer !== 'string') return '';
  try {
    return new URL(referer).search;
  } catch {
    return '';
  }
}

// One request at a time: the post and player live in the world's `current`, so two tabs on
// different posts must not interleave. Requests are cheap; the queue is invisible.
let queue: Promise<void> = Promise.resolve();

export const listener: ReturnType<typeof getRequestListener> = (req, res) => {
  const search = searchOf(req);
  const finished = new Promise<void>((resolve) => {
    res.once('close', () => resolve());
  });
  const run = async (): Promise<void> => {
    try {
      const world = worldFor(search);
      const scene = await world.scene(search);
      if (req.url?.startsWith('/api/_local/scene')) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(scene));
      } else {
        world.use(scene);
        await world.handle(req, res);
      }
    } catch (error) {
      console.error('[local api]', error);
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: { code: 'server', message: 'Local scene failed. See the dev server log.' } }));
    }
    await finished;
  };
  queue = queue.then(run, run);
  return queue;
};

export const localState = worlds;
