// Inline view in the feed. Light by rule: React + 2D canvas, no three.js, no audio.
// First paint uses post data only (no request); /api/preview adds the personal line after.
// PLACEHOLDER layout: the screen builder composes it with the kit.

import '../index.css';

import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import type { PreviewResponse } from '../../shared/api';
import { parsePostData } from '../../shared/postdata';
import { decodeProfile } from '../../shared/sim/codec';
import { api, isError } from '../lib/api';
import { drawProfile, fitCanvas } from '../lib/drawProfile';

function Splash() {
  const post = parsePostData(context?.postData);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);

  useEffect(() => {
    let alive = true;
    void api.preview().then((r) => {
      if (alive && !isError(r)) setPreview(r);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !post) return;
    const ctx = fitCanvas(el);
    const shape = decodeProfile(post.kind === 'challenge' ? post.piece : post.target);
    if (ctx && shape) drawProfile(ctx, shape, { fill: 'rgba(255,138,42,0.25)', stroke: '#ff8a2a' });
  }, [post]);

  if (!post) {
    return (
      <main className="inline" style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
        <p>This post has no order. Ask a moderator to post today’s order.</p>
      </main>
    );
  }

  const best = preview?.me.best;
  return (
    <main className="inline" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 16, gap: 8 }}>
      <header>
        <div style={{ color: 'var(--muted)', fontSize: 13 }}>Gaffer #{post.dayNumber}</div>
        <h1 style={{ margin: 0, fontSize: 22 }}>
          {post.kind === 'challenge' ? `${post.from.username} challenges you` : `Today’s order: ${post.title}`}
        </h1>
        <div style={{ color: 'var(--muted)', fontSize: 14 }}>{post.glass} glass</div>
      </header>
      <canvas ref={canvas} style={{ flex: 1, width: '100%', minHeight: 0 }} />
      <footer style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ color: 'var(--muted)', fontSize: 13 }}>
          {best ? `Your best: ${Math.round(best.matchPm / 10)}% match` : preview ? `${preview.players} glassblowers today` : ''}
        </span>
        <button className="primary" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
          {post.kind === 'challenge' ? 'Blow a better one' : best ? 'Blow again' : 'Start blowing'}
        </button>
      </footer>
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
