// Expanded view: the workshop. PLACEHOLDER controls (buttons) prove the path
// init -> live session -> log -> server replay -> result card -> social actions.
// The workshop builder replaces controls and screens; keeps the session/loop/api contracts.

import '../index.css';

import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type { AttemptResponse, InitResponse } from '../../shared/api';
import { createSession, type Field, type Session } from '../../shared/sim';
import { api, isError } from '../lib/api';
import { withConsent } from '../lib/userAction';
import { runLoop, type Loop } from './loop';
import { createGovernor, initialTier } from './quality';
import type { Scene } from './scene';

type Phase =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'playing' }
  | { kind: 'scoring' }
  | { kind: 'result'; res: AttemptResponse };

function Workshop() {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const canvas = useRef<HTMLCanvasElement>(null);
  const session = useRef<Session | null>(null);
  const scene = useRef<Scene | null>(null);
  const loop = useRef<Loop | null>(null);

  useEffect(() => {
    void api.init().then((r) => {
      if (isError(r)) setPhase({ kind: 'failed', message: r.error.message });
      else setInit(r);
    });
    return () => {
      loop.current?.stop();
      scene.current?.dispose();
    };
  }, []);

  const finish = useCallback(async (s: Session) => {
    setPhase({ kind: 'scoring' });
    const local = s.result();
    const res = await api.attempt({ log: s.log(), client: { score: local.score, hash: local.hash } });
    if (isError(res)) setPhase({ kind: 'failed', message: res.error.message });
    else setPhase({ kind: 'result', res });
  }, []);

  const start = useCallback(async () => {
    if (!init || !canvas.current) return;
    loop.current?.stop();
    const s = createSession(init.order);
    session.current = s;
    if (!scene.current) {
      const { createScene } = await import('./scene');
      scene.current = createScene(canvas.current, 'medium');
    }
    const tier = initialTier(scene.current.gl);
    scene.current.setTier(tier);
    const governor = createGovernor(tier);
    setPhase({ kind: 'playing' });
    loop.current = runLoop(
      s,
      (frameMs) => {
        const lower = governor.sample(frameMs);
        if (lower) scene.current?.setTier(lower);
        scene.current?.render(s.state);
      },
      () => void finish(s)
    );
  }, [init, finish]);

  const set = (field: Field, value: number) => session.current?.set(field, value);

  return (
    <main className="expanded" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <canvas ref={canvas} style={{ flex: 1, width: '100%', minHeight: 0 }} />
      <section style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {phase.kind === 'loading' && <p>{init ? 'Ready.' : 'Lighting the furnace…'}</p>}
        {phase.kind === 'failed' && <p role="alert">{phase.message}</p>}
        {init && (phase.kind === 'loading' || phase.kind === 'failed') && (
          <button className="primary" onClick={() => void start()}>
            Start: {init.order.title}
          </button>
        )}
        {phase.kind === 'playing' && (
          <>
            <button onClick={() => set('flick', 160)}>Spin</button>
            <button onPointerDown={() => set('blow', 255)} onPointerUp={() => set('blow', 0)}>
              Hold to blow
            </button>
            <button onClick={() => set('furnace', session.current?.state.c.furnace ? 0 : 1)}>Furnace</button>
            <button className="primary" onClick={() => set('done', 1)}>
              Finish
            </button>
          </>
        )}
        {phase.kind === 'scoring' && <p>Annealing…</p>}
        {phase.kind === 'result' && init && (
          <>
            <p style={{ width: '100%', textAlign: 'center' }}>
              {phase.res.result.outcome} · {Math.round(phase.res.result.matchPm / 10)}% match · {phase.res.result.stars}★
              {phase.res.rank ? ` · #${phase.res.rank} of ${phase.res.players}` : ''}
            </p>
            <button className="primary" onClick={() => void start()}>
              Blow again
            </button>
            {init.me.loggedIn && (
              <>
                <button
                  onClick={(e) =>
                    void withConsent(e.nativeEvent, () => api.challenge(init.day)).then((r) => {
                      if (r) showToast(isError(r) ? r.error.message : 'Challenge posted from your account.');
                    })
                  }
                >
                  Challenge
                </button>
                <button
                  onClick={(e) =>
                    void withConsent(e.nativeEvent, () => api.comment(init.day)).then((r) => {
                      if (r) showToast(isError(r) ? r.error.message : 'Score commented from your account.');
                    })
                  }
                >
                  Comment my score
                </button>
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Workshop />
    </StrictMode>
  );
}
