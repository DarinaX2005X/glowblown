import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { devvitDeps } from './adapters/devvit';
import { createApp } from './app';

const app = createApp(devvitDeps);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
