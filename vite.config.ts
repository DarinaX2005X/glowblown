import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devvit } from '@devvit/start/vite';

// Production build for Devvit: client -> dist/client, server -> dist/server/index.cjs.
// Client source maps are off to keep the uploaded client small; the server keeps them for logs.
export default defineConfig({
  resolve: { alias: { '@kit': path.resolve(import.meta.dirname, 'kit/src') } },
  plugins: [
    react(),
    devvit({
      client: { build: { sourcemap: false } },
    }),
  ],
});
