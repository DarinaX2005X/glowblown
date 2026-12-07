// Local development: the real /api routes over in-memory Redis and a fake Reddit.
// Loaded by vite.local.config.ts; never part of the Devvit build (src/server/index.ts does not import it).

import { getRequestListener } from '@hono/node-server';
import { localScene, type LocalScene } from '../../shared/localScene';
import { fakeReddit, memoryDeps, memoryStore } from '../adapters/memory';
import { createApp } from '../app';

const store = memoryStore();
const reddit = fakeReddit();
let current: LocalScene = localScene('');

const deps = memoryDeps(
  () => ({
    postId: current.postId,
    postData: current.postData,
    viewer: { userId: current.userId, username: current.username },
  }),
  { store, reddit }
);

const app = createApp(deps);
const handle = getRequestListener(app.fetch);

/** The page's own query string (from the Referer header) decides which post and player this is. */
export const listener: ReturnType<typeof getRequestListener> = (req, res) => {
  const referer = req.headers.referer;
  let search = '';
  if (typeof referer === 'string') {
    try {
      search = new URL(referer).search;
    } catch {
      search = '';
    }
  }
  current = localScene(search);
  return handle(req, res);
};

export const localState = { store, reddit };
