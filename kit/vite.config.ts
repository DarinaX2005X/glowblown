import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const pages = ['inline', 'start', 'hud', 'result', 'challenge', 'shelf', 'leaderboard'];
export default defineConfig({
  server: { host: 'localhost', port: 5188, strictPort: false },
  build: {
    rollupOptions: {
      input: Object.fromEntries([['index', resolve(__dirname, 'index.html')], ...pages.map((p) => [p, resolve(__dirname, `surfaces/${p}.html`)])]),
    },
  },
});
