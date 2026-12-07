// The workshop HUD over the 3D scene: only what the hands need while the glass is hot.
//   top:     the paper work order (live drawing: your piece left, the order right; fill gauge;
//            the day's technique signs; the clock), Finish once there is a piece, sound
//   bottom:  the breath zone, its mouthpiece ring (pressure) and the heat word
//   over the scene: one drawn gesture at a time, where it is to be done
// Before the first touch of a daily order the order itself stands on the floor, large.

import { useEffect, useRef } from 'react';
import { conditionText, GLASS_INFO, type Order } from '../../../shared/sim';
import type { FastEls, HudSnap } from '../loop';
import type { HintKind } from './coach';
import { heatState, hintPress, hintSwipe, icon } from './kit';
import { markSvg, TECHNIQUE_NAME } from './marks';
import type { Technique } from '../input/controls';

type Props = {
  snap: HudSnap;
  order: Order;
  seen: ReadonlySet<string>;
  muted: boolean;
  onFinish(): void;
  onMute(): void;
  bind(els: FastEls): void;
};

const CAPTION: Record<HintKind, [touch: string, desk: string]> = {
  spin: ['Swipe across the glass to turn it', 'Drag across the glass or hold A or D'],
  blow: ['Hold here to blow', 'Hold here or hold Space to blow'],
  fire: ['Touch Sal to heat the glass', 'Hold Sal or hold F to heat the glass'],
  jacks: ['Hold a finger still on the glass to pinch', 'Hold the mouse still on the glass to pinch'],
  tilt: ['Swipe down on the glass to tip the pipe', 'Drag down on the glass or hold S'],
  marver: ['Hold the steel table to roll the glass', 'Hold the table or hold E'],
};

const OUTCOME_WORD: Record<string, string> = {
  intact: 'Cooling',
  cracked: 'Cooling',
  shattered: 'Cooling',
  burst: 'Burst',
  dropped: 'Fell off the pipe',
  unfinished: 'Set',
};

export function Hud({ snap, order, seen, muted, onFinish, onMute, bind }: Props) {
  const mouth = useRef<HTMLDivElement>(null);
  const gauge = useRef<HTMLDivElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bind({ mouth: mouth.current, gauge: gauge.current, drawing: drawing.current });
    return () => bind({});
  }, [bind]);

  const playing = snap.stage === 'play';
  const intro = playing && !snap.armed && snap.mode === 'order';
  const heat = heatState(snap.tempC);
  const setting = heat.word === 'Stiffening' || heat.word === 'Set';
  const mm = Math.floor(snap.seconds / 60);
  const ss = String(snap.seconds % 60).padStart(2, '0');
  const calling = snap.hint?.kind === 'blow';
  const marks = order.techniques.length ? order.techniques : (['spin', 'breath'] as Technique[]);

  return (
    <div className={`wk-hud is-${snap.stage}${intro ? ' is-intro' : ''}${snap.desktop ? ' is-desk' : ''}`} style={{ ['--breath-top' as string]: `${snap.breathTop}px` }}>
      <header className="wk-top">
        <div className="ticket ticket--mini wk-ticket" role="group" aria-label={`Order: ${order.title}`}>
          <div ref={drawing} className="wk-ticket__drawing" aria-hidden="true" />
          <div className="wk-ticket__side">
            <div ref={gauge} className={`wk-gauge${snap.fill >= 0.85 ? ' is-full' : ''}${snap.over ? ' is-over' : ''}`} role="meter" aria-label="Form filled" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, snap.fill) * 100)}>
              <i />
            </div>
            <div className="wk-ticket__row">
              <span className="wk-marks" aria-label={`Today: ${marks.map((t) => TECHNIQUE_NAME[t]).join(', ')}`}>
                {marks.map((t) => (
                  <i key={t} className={seen.has(t) ? '' : 'is-new'} dangerouslySetInnerHTML={{ __html: markSvg(t) }} />
                ))}
              </span>
              <span className="wk-clock" role="timer" aria-label={`Time ${mm} minutes ${ss} seconds`}>
                {mm}:{ss}
              </span>
            </div>
          </div>
        </div>
        <div className="wk-top__end">
          <span className={`wk-finish${snap.finish === 'hidden' ? ' is-away' : ''}`}>
            <button
              type="button"
              className={`btn btn--small ${snap.finish === 'hot' ? 'btn--hot' : 'btn--steel'}`}
              aria-hidden={snap.finish === 'hidden'}
              tabIndex={snap.finish === 'hidden' ? -1 : 0}
              onClick={onFinish}
            >
              <span>Finish</span>
            </button>
          </span>
          <button type="button" className="icon-btn" aria-label={muted ? 'Sound off' : 'Sound on'} aria-pressed={muted} onClick={onMute} dangerouslySetInnerHTML={{ __html: muted ? icon.soundOff() : icon.soundOn() }} />
        </div>
      </header>

      {intro && <Intro order={order} seen={seen} desktop={snap.desktop} />}

      <div className="wk-breath" aria-hidden={!playing}>
        <div className="wk-breath__row">
          <div className={`heatword wk-heat${setting ? ' is-setting' : ''}`} aria-live="polite">
            <b>{heat.word}</b>
            {heat.hint && <span>{heat.hint}</span>}
          </div>
          <div className="wk-mouthwrap">
            <div ref={mouth} className={`mouthpiece wk-mouth${snap.blowing ? ' is-blowing' : ''}${snap.danger ? ' is-danger' : ''}${calling ? ' is-calling' : ''}`} role="presentation">
              <svg viewBox="0 0 104 104" aria-hidden="true">
                <circle className="track" cx="52" cy="52" r="48" fill="none" strokeWidth="5" />
                <circle className="fill" cx="52" cy="52" r="48" fill="none" strokeWidth="5" strokeLinecap="round" />
              </svg>
            </div>
            {calling && <span className="wk-mouth__press" dangerouslySetInnerHTML={{ __html: hintPress() }} />}
          </div>
          <div className="wk-breath__key">{snap.desktop && <span className="key">Space</span>}</div>
        </div>
        {calling && snap.hint?.caption && <p className="t-note wk-caption wk-caption--breath">{CAPTION.blow[snap.desktop ? 1 : 0]}</p>}
      </div>

      {snap.hint && snap.hint.kind !== 'blow' && playing && (
        <div
          className={`wk-hint wk-hint--${snap.hint.kind}`}
          style={{ left: snap.hint.x, top: snap.hint.y, ['--r' as string]: `${snap.hint.r}px` }}
          aria-hidden="true"
        >
          <span
            dangerouslySetInnerHTML={{
              // the swipe is drawn across the whole drop, so the gesture reads at the size it is done
              __html: snap.hint.kind === 'spin' || snap.hint.kind === 'tilt' ? hintSwipe(Math.round(Math.min(220, Math.max(160, snap.hint.r * 2.6)))) : hintPress(),
            }}
          />
          {snap.hint.caption && <p className="t-note wk-caption">{CAPTION[snap.hint.kind][snap.desktop ? 1 : 0]}</p>}
        </div>
      )}

      {snap.desktop && playing && snap.sal && (
        <span className="key wk-salkey" style={{ left: snap.sal.x, top: snap.sal.y + snap.sal.r * 0.9 }} aria-hidden="true">
          F
        </span>
      )}

      {snap.stage === 'settling' && (
        <p className="t-title wk-cooling" aria-live="polite">
          {OUTCOME_WORD[snap.outcome ?? 'intact']}
        </p>
      )}
    </div>
  );
}

function Intro({ order, seen, desktop }: { order: Order; seen: ReadonlySet<string>; desktop: boolean }) {
  const g = GLASS_INFO[order.glass];
  return (
    <section className="wk-intro" aria-label="Today's order">
      <p className="t-label wk-intro__no">
        No. <b className="num">{order.dayNumber}</b>
        {order.author && <span>Order by u/{order.author}</span>}
      </p>
      <h1 className="wk-intro__name">{order.title}</h1>
      <ul className="wk-intro__facts">
        <li>
          <b>{g.name} glass</b>
          <span>{g.line}</span>
        </li>
        {order.conditions.map((c, i) => (
          <li key={i} dangerouslySetInnerHTML={{ __html: `${icon.reheat()}<b>${escapeText(conditionText(c))}</b>` }} />
        ))}
      </ul>
      <ul className="wk-intro__marks" aria-label="Techniques today">
        {order.techniques.map((t) => (
          <li key={t} className={seen.has(t) ? '' : 'is-new'}>
            <i dangerouslySetInnerHTML={{ __html: markSvg(t) }} />
            <span>{TECHNIQUE_NAME[t]}</span>
          </li>
        ))}
      </ul>
      <p className="t-label wk-intro__go">{desktop ? 'Drag across the glass to start' : 'Swipe across the glass to start'}</p>
    </section>
  );
}

function escapeText(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
