import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';

// Local development without Devvit: the client pages run on http://localhost:5173
// and /api/* is answered by the real route code with in-memory Redis and a fake Reddit.
// Open /splash.html (inline view) or /game.html (expanded view).
// Query params: ?day=YYYY-MM-DD picks the order day, ?post=daily|challenge|commission|sunday picks
// the post, ?user=anon|<name> picks the player, ?crowd=0 is an empty subreddit (see src/server/local/scene.ts).

const root = path.resolve(import.meta.dirname);

type Listener = (req: IncomingMessage, res: ServerResponse) => void;

function localApi(): Plugin {
  let server: ViteDevServer | undefined;
  return {
    name: 'gaffer-local-api',
    configureServer(s) {
      server = s;
      s.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        if (!server) return next();
        server
          .ssrLoadModule(path.join(root, 'src/server/local/dev-api.ts'))
          .then((mod) => {
            const listener = (mod as { listener: Listener }).listener;
            listener(req, res);
          })
          .catch((error: unknown) => {
            console.error('[local api]', error);
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: { code: 'server', message: 'Local API failed' } }));
          });
      });
    },
  };
}

export default defineConfig({
  root: path.join(root, 'src/client'),
  publicDir: path.join(root, 'public'),
  plugins: [react(), localApi()],
  resolve: {
    alias: {
      '@kit': path.join(root, 'kit/src'),
      '@devvit/web/client': path.join(root, 'src/client/local/devvit-client-shim.ts'),
    },
  },
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: 'localhost',
  },
});
