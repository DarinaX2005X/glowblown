// Expanded view: the workshop. A new player first blows the apprentice ball with Sal's help (not
// sent, not counted), then today's order. A returning player goes straight to the order.
// Attempt path: first touch starts the clock -> play -> Finish -> the log goes to the server while
// the glass cools -> the piece on the sill with the server's verdict -> Blow again at once.

import '../index.css';
import '@kit/tokens.css';
import '@kit/base.css';
import '@kit/components.css';
import '@kit/scene.css';
import './hud/hud.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type { InitResponse } from '../../shared/api';
import { apprenticeOrder, type Order, type Session } from '../../shared/sim';
import { workshopAudio } from '../audio';
import { api, isError } from '../lib/api';
import { withConsent } from '../lib/userAction';
import { apprenticeDone, clearLive, loadLive, markApprenticeDone, seenTechniques } from './input/persist';
import { Hud } from './hud/Hud';
import { Poster } from './hud/Poster';
import { Result, type Sent } from './hud/Result';
import { Race } from '../result/Race';
import { Workshop as WorkshopLoop, type FastEls, type HudSnap, type Mode } from './loop';

type Shown = { order: Order; mode: Mode; session: Session; sent: Sent };

function Workshop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const ws = useRef<WorkshopLoop | null>(null);
  const sentFor = useRef(new WeakSet<Session>());
  const [init, setInit] = useState<InitResponse | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [snap, setSnap] = useState<HudSnap | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  // the loop as state too, for the challenge race beside it (a ref cannot be read while rendering)
  const [shop, setShop] = useState<WorkshopLoop | null>(null);
  const muted = useSyncExternalStore(workshopAudio.subscribeMuted, () => workshopAudio.muted);
  const seenKey = `${snap?.stage}:${snap?.armed}:${snap?.hint?.kind}`;
  const seen = useMemo(() => (seenKey ? seenTechniques() : new Set<string>()), [seenKey]);

  const send = useCallback(async (session: Session, attemptOrder: Order) => {
    const local = session.result();
    setShown({ order: attemptOrder, mode: 'order', session, sent: { state: 'sending' } });
    let res = await api.attempt({ log: session.log(), client: { score: local.score, hash: local.hash } });
    // the server takes one attempt per player every few seconds; a fast Blow again waits once
    if (isError(res) && res.error.code === 'rate_limited') {
      await new Promise((r) => setTimeout(r, 3200));
      res = await api.attempt({ log: session.log(), client: { score: local.score, hash: local.hash } });
    }
    const sent: Sent = isError(res) ? { state: 'failed', message: res.error.message } : { state: 'ok', res };
    if (!isError(res)) clearLive();
    setShown((cur) => (cur && cur.session === session ? { ...cur, sent } : cur));
  }, []);

  const begin = useCallback((o: Order, mode: Mode) => {
    setShown(null);
    setOrder(o);
    ws.current?.start(o, mode);
  }, []);

  useEffect(() => {
    let alive = true;
    const boot = async () => {
      const r = await api.init();
      if (!alive) return;
      if (isError(r)) {
        setFailure(r.error.message);
        return;
      }
      setInit(r);
      // what to blow first is known before three.js arrives: the poster shows its order meanwhile
      const live = loadLive(r.day);
      // someone who came through a Challenge or a commission came to answer it: straight to that
      // order (the coach still teaches the basics on it); the practice ball is for the daily post
      const answering = r.post.kind === 'challenge' || r.post.kind === 'commission';
      const newcomer = !live && !answering && !r.me.best && r.me.playedDays === 0 && !apprenticeDone();
      const apprentice = newcomer ? tryApprentice(r) : null;
      const first: { order: Order; mode: Mode } = apprentice ? { order: apprentice, mode: 'apprentice' } : { order: r.order, mode: 'order' };
      setOrder(first.order);
      if (!canvas.current || !layer.current) return;
      const loop = new WorkshopLoop(canvas.current, layer.current, {
        onSnap: (s) => setSnap(s),
        onEnded: (session, mode) => {
          if (mode === 'apprentice') {
            markApprenticeDone();
            setShown({ order: session.order, mode, session, sent: { state: 'local' } });
            return;
          }
          if (sentFor.current.has(session)) return;
          sentFor.current.add(session);
          void send(session, session.order);
        },
        onSettled: () => setSnap((s) => (s ? { ...s, stage: 'done' } : s)),
      });
      ws.current = loop;
      setShop(loop);
      // test scripts read the live attempt through this handle (local development only)
      if (location.hostname === 'localhost') (window as unknown as { wk?: WorkshopLoop }).wk = loop;
      await loop.init();
      if (!alive) return;
      if (live) loop.start(r.order, 'order', live);
      else begin(first.order, first.mode);
    };
    void boot().catch((e: unknown) => {
      console.error('[workshop]', e);
      if (alive) setFailure('The workshop could not start on this device. Reload the post to try again.');
    });
    return () => {
      alive = false;
      ws.current?.dispose();
      ws.current = null;
    };
  }, [begin, send]);

  const bind = useCallback((els: FastEls) => ws.current?.bindFast(els), []);
  // the shelf and the leaderboard cover the whole scene: nothing is drawn under them
  const cover = useCallback((covered: boolean) => ws.current?.hold(covered), []);
  const finish = useCallback(() => ws.current?.finish(), []);
  const mute = useCallback(() => {
    workshopAudio.unlock();
    workshopAudio.toggleMute();
  }, []);

  const again = useCallback(() => {
    if (!shown) return;
    if (shown.mode === 'apprentice') {
      const next = init ? tryApprentice(init) : null;
      if (next) begin(next, 'apprentice');
      return;
    }
    begin(shown.order, 'order');
  }, [shown, init, begin]);

  const today = useCallback(() => {
    if (init) begin(init.order, 'order');
  }, [init, begin]);

  const resend = useCallback(() => {
    if (shown && shown.mode === 'order') void send(shown.session, shown.order);
  }, [shown, send]);

  const social = useCallback(
    (kind: 'challenge' | 'comment') => (e: React.MouseEvent) => {
      if (!init) return;
      const done = (r: { ok: boolean; error?: { message: string } } | null, said: string) => {
        if (!r) return;
        showToast(r.ok ? said : (r.error?.message ?? 'Nothing was posted.'));
      };
      if (kind === 'challenge') void withConsent(e.nativeEvent, () => api.challenge(init.day)).then((r) => done(r, 'Challenge posted from your account.'));
      else void withConsent(e.nativeEvent, () => api.comment(init.day)).then((r) => done(r, 'Your piece is in the comments.'));
    },
    [init]
  );

  // the painted poster gives way to the live workshop once its first frame is out
  const [posterGone, setPosterGone] = useState(false);
  const running = snap !== null;
  useEffect(() => {
    if (!running) return;
    const t = window.setTimeout(() => setPosterGone(true), 700);
    return () => window.clearTimeout(t);
  }, [running]);

  // the first order is already taped up on the loading screen: the HUD's copy takes its place
  // without an entrance, until that order flies to its pin
  const [quietIntro, setQuietIntro] = useState(true);
  if (quietIntro && snap?.armed) setQuietIntro(false);

  const resultOpen = shown !== null && snap?.stage === 'done';

  return (
    <main className={`expanded wk scene-host${resultOpen ? ' has-result' : ''}${quietIntro ? ' has-poster' : ''}`}>
      <canvas ref={canvas} className="wk-canvas" />
      <div ref={layer} className="wk-touch" />
      {snap && order && !resultOpen && (
        <Hud snap={snap} order={order} seen={seen} muted={muted} onFinish={finish} onMute={mute} bind={bind} />
      )}
      {resultOpen && shown && (
        <Result
          apprentice={shown.mode === 'apprentice'}
          order={shown.order}
          local={shown.session.result()}
          sent={shown.sent}
          me={init?.me ?? null}
          onAgain={again}
          onToday={today}
          onResend={resend}
          onChallenge={social('challenge')}
          onComment={social('comment')}
          init={init}
          onCover={cover}
        />
      )}
      {init && <Race workshop={shop} init={init} />}
      {!posterGone && !failure && <Poster order={order} leaving={running} />}
      {failure && (
        <div className="wk-wait wk-wait--failed" role="alert">
          <p className="t-label">{failure}</p>
          <button type="button" className="btn btn--steel" onClick={() => location.reload()}>
            <span>Reload</span>
          </button>
        </div>
      )}
    </main>
  );
}

/** The forgiving first ball, if the sim offers one today. */
function tryApprentice(init: InitResponse): Order | null {
  try {
    return apprenticeOrder(init.day);
  } catch {
    return null;
  }
}

// a hot reload in development re-runs this module: keep one root, so one WebGL context
const host = document.getElementById('root') as (HTMLElement & { wkRoot?: Root }) | null;
if (host) {
  host.wkRoot ??= createRoot(host);
  host.wkRoot.render(
    <StrictMode>
      <Workshop />
    </StrictMode>
  );
}
