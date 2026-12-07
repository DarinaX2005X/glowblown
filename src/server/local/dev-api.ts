// Local development: the real /api routes over in-memory Redis and a fake Reddit.
// Loaded by vite.local.config.ts; never part of the Devvit build (src/server/index.ts does not import it).
//
// The page's own query string (the Referer of every request) decides which post and player this is,
// see ./scene.ts. The client shim asks GET /api/_local/scene?<same query> once at load for its
// `context` (post id, post data, player).

import { getRequestListener } from '@hono/node-server';
import { fakeReddit, memoryDeps, memoryStore } from '../adapters/memory';
import { createApp } from '../app';
import { createScenes, type LocalScene } from './scene';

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

const app = createApp(deps);
const handle = getRequestListener(app.fetch);

function searchOf(req: { headers: { referer?: string | string[] | undefined }; url?: string | undefined }): string {
  const own = req.url ? new URL(req.url, 'http://localhost').searchParams : null;
  if (req.url?.startsWith('/api/_local/scene')) return own ? `?${own.toString()}` : '';
  const referer = req.headers.referer;
  if (typeof referer !== 'string') return '';
  try {
    return new URL(referer).search;
  } catch {
    return '';
  }
}

// One request at a time: the post and player live in `current`, so two tabs on different posts
// must not interleave. Requests are cheap; the queue is invisible.
let queue: Promise<unknown> = Promise.resolve();

export const listener: ReturnType<typeof getRequestListener> = (req, res) => {
  const search = searchOf(req);
  const finished = new Promise<void>((resolve) => {
    res.once('close', () => resolve());
  });
  const run = async (): Promise<void> => {
    try {
      const scene = await scenes.scene(search);
      if (req.url?.startsWith('/api/_local/scene')) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(scene));
        return;
      }
      current = scene;
      await handle(req, res);
    } catch (error) {
      console.error('[local api]', error);
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: { code: 'server', message: 'Local scene failed. See the dev server log.' } }));
    }
    await finished;
  };
  queue = queue.then(run, run);
};

export const localState = { store, reddit };
