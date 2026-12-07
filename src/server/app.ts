import { Hono } from 'hono';
import type { Deps } from './core/ports';
import { createApi } from './routes/api';
import { createInternal } from './routes/internal';

/** The whole HTTP surface of the app, independent of where it runs. */
export function createApp(deps: Deps): Hono {
  const app = new Hono();
  app.route('/api', createApi(deps));
  app.route('/internal', createInternal(deps));
  return app;
}
