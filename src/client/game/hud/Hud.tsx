// The workshop HUD over the 3D scene: only what the hands need while the glass is hot, and
// every word on something the shop really has.
//   before the first touch: the work order, taped up large in the quiet part of the frame
//   while working:          the same order pinned small at the top (your piece traced on its
//                           drawing, the clock in its letterhead); its tear-off stub is Finish
//   bottom:                 the place for the thumb, a dial in the drafting line (pressure arc)
//   over the scene:         one drawn gesture at a time; the heat word tied to Sal when the glass
//                           stiffens (the colour of the glass says the rest)

import { useEffect, useRef, useState } from 'react';
import { conditionText, GLASS_INFO, type Order } from '../../../shared/sim';
import type { FastEls, HudSnap } from '../loop';
import type { HintKind } from './coach';
import { breathDial, drawingSvg, esc, hand, heatState, hintPress, hintSwipe, icon, shopMark } from './kit';
import { markSvg, TECHNIQUE_NAME } from './marks';
import { orderProfile } from './readout';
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

/** What the stub of the order says once the piece is off the pipe. */
const OUTCOME_WORD: Record<string, string> = {
  intact: 'Cooling',
  cracked: 'Cooling',
  shattered: 'Cooling',
  burst: 'The bubble burst',
  dropped: 'It fell off the pipe',
  unfinished: 'Set on the pipe',
};

const html = (s: string) => ({ __html: s });

export function Hud({ snap, order, seen, muted, onFinish, onMute, bind }: Props) {
  const mouth = useRef<HTMLDivElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bind({ mouth: mouth.current, drawing: drawing.current });
    return () => bind({});
  }, [bind]);

  const playing = snap.stage === 'play';
  const intro = playing && !snap.armed && snap.mode === 'order';
  // the big order flies up to its pin when the first touch lands
  const [leaving, setLeaving] = useState(false);
  const wasIntro = useRef(intro);
  useEffect(() => {
    const was = wasIntro.current;
    wasIntro.current = intro;
    if (!was || intro) return;
    setLeaving(true);
    const t = window.setTimeout(() => setLeaving(false), 620);
    return () => window.clearTimeout(t);
  }, [intro]);

  const heat = heatState(snap.tempC);
  const setting = heat.word === 'Stiffening' || heat.word === 'Set';
  const mm = Math.floor(snap.seconds / 60);
  const ss = String(snap.seconds % 60).padStart(2, '0');
  const calling = snap.hint?.kind === 'blow';
  const marks = order.techniques.length ? order.techniques : (['spin', 'breath'] as Technique[]);
  const settling = snap.stage === 'settling';
  const stubShown = settling || (playing && snap.finish !== 'hidden');
  const stubHot = playing && snap.finish === 'hot';
  const stubWord = settling ? OUTCOME_WORD[snap.outcome ?? 'intact'] : 'Finish';
  const showHeat = playing && snap.armed && setting && snap.hint?.kind !== 'fire';

  return (
    <div
      className={`wk-hud is-${snap.stage}${intro ? ' is-intro' : ''}${snap.desktop ? ' is-desk' : ''}`}
      style={{ ['--breath-top' as string]: `${snap.breathTop}px` }}
    >
      <header className="wk-top">
        <section className="paper order wk-order" style={{ ['--tilt' as string]: '-1.4deg' }} aria-label={`Work order: ${order.title}`}>
          <span className="tape tape--top" aria-hidden="true" />
          <div className="order__head">
            <span className="order__shop">
              <i dangerouslySetInnerHTML={html(shopMark())} />
              {order.dayNumber > 0 && <span className="order__no">No. {order.dayNumber}</span>}
            </span>
            <span className="wk-clock" role="timer" aria-label={`Time ${mm} minutes ${ss} seconds`}>
              {mm}:{ss}
            </span>
          </div>
          <div className="wk-order__body">
            <div ref={drawing} className="wk-order__drawing" aria-hidden="true" />
            <div className="wk-order__text">
              <p className="wk-order__name">{order.title}</p>
              <span className="wk-marks" aria-label={`Today: ${marks.map((t) => TECHNIQUE_NAME[t]).join(', ')}`}>
                {marks.map((t) => (
                  <i key={t} className={seen.has(t) ? '' : 'is-new'} dangerouslySetInnerHTML={html(markSvg(t) + (seen.has(t) ? '' : hand.ring()))} />
                ))}
              </span>
            </div>
          </div>
          <div className={`wk-finish${stubShown ? '' : ' is-away'}`}>
            <div className="wk-finish__in">
              <button
                type="button"
                className={`btn stub ${stubHot ? 'btn--hot' : 'btn--paper'}`}
                aria-hidden={!stubShown}
                aria-disabled={settling || undefined}
                tabIndex={stubShown && !settling ? 0 : -1}
                onClick={settling ? undefined : onFinish}
              >
                <span>{stubWord}</span>
              </button>
            </div>
          </div>
        </section>
        <button
          type="button"
          className="icon-btn wk-mute"
          aria-label={muted ? 'Sound off' : 'Sound on'}
          aria-pressed={muted}
          onClick={onMute}
          dangerouslySetInnerHTML={html(muted ? icon.soundOff() : icon.soundOn())}
        />
      </header>

      {(intro || leaving) && <Intro order={order} seen={seen} desktop={snap.desktop} leaving={leaving} />}

      <div className="wk-breath" aria-hidden={!playing}>
        <div
          ref={mouth}
          className={`mouthpiece wk-mouth${snap.blowing ? ' is-blowing' : ''}${snap.danger ? ' is-danger' : ''}${calling ? ' is-calling' : ''}`}
          role="presentation"
          dangerouslySetInnerHTML={html(breathDial())}
        />
        {snap.desktop && <span className="key wk-breath__key">Space</span>}
        {calling && snap.hint?.caption && <p className="t-label wk-caption wk-caption--breath">{CAPTION.blow[snap.desktop ? 1 : 0]}</p>}
      </div>

      {snap.hint && snap.hint.kind !== 'blow' && playing && (
        <div
          className={`wk-hint wk-hint--${snap.hint.kind}`}
          style={{ left: snap.hint.x, top: snap.hint.y, ['--r' as string]: `${snap.hint.r}px` }}
          aria-hidden="true"
        >
          <span
            dangerouslySetInnerHTML={html(
              // the swipe is drawn across the whole drop, so the gesture reads at the size it is done
              snap.hint.kind === 'spin' || snap.hint.kind === 'tilt' ? hintSwipe(Math.round(Math.min(220, Math.max(160, snap.hint.r * 2.6)))) : hintPress()
            )}
          />
          {snap.hint.caption && <p className="t-label wk-caption">{CAPTION[snap.hint.kind][snap.desktop ? 1 : 0]}</p>}
        </div>
      )}

      {/* the heat word, tied to the one who brings the fire */}
      <p className="visually-hidden" aria-live="polite">
        {playing && snap.armed ? `${heat.word}${heat.hint ? `, ${heat.hint}` : ''}` : ''}
      </p>
      {showHeat && (
        <div
          className={`callout wk-heat is-setting${snap.sal ? '' : ' is-free'}`}
          style={snap.sal ? { left: snap.sal.x - snap.sal.r * 0.35, top: snap.sal.y - snap.sal.r * 0.95 } : undefined}
          aria-hidden="true"
        >
          <b>{heat.word}</b>
          {heat.hint && <span>{heat.hint}</span>}
          {snap.sal && (
            <svg className="callout__leader" width="40" height="34" aria-hidden="true">
              <path d="M2 2 L32 28" stroke="currentColor" strokeWidth="1.25" strokeDasharray="5 2 1 2" fill="none" />
              <circle cx="32" cy="28" r="2.2" fill="currentColor" />
            </svg>
          )}
        </div>
      )}

      {snap.desktop && playing && snap.sal && (
        <span className="key wk-salkey" style={{ left: snap.sal.x, top: snap.sal.y + snap.sal.r * 0.9 }} aria-hidden="true">
          F
        </span>
      )}
    </div>
  );
}

function Intro({ order, seen, desktop, leaving }: { order: Order; seen: ReadonlySet<string>; desktop: boolean; leaving: boolean }) {
  const g = GLASS_INFO[order.glass];
  const draw = desktop ? { width: 150, height: 168 } : { width: 124, height: 140 };
  const drawing = drawingSvg({ order: orderProfile(order), ...draw, pad: 4, dims: true, label: esc(`${order.title}, drawn in half section`) });
  return (
    <section className={`wk-intro${leaving ? ' is-leaving' : ''}`} aria-label="Today's order" aria-hidden={leaving || undefined}>
      <article className="paper order wk-introsheet" style={{ ['--tilt' as string]: desktop ? '-1.6deg' : '-0.8deg' }}>
        <span className="tape tape--tl" aria-hidden="true" />
        <span className="tape tape--tr" aria-hidden="true" />
        <div className="order__head">
          <span className="order__shop">
            <i dangerouslySetInnerHTML={html(shopMark())} />
            Glowblown hot shop
          </span>
          {order.dayNumber > 0 && <span className="order__no">No. {order.dayNumber}</span>}
        </div>
        <div className="field">
          <span className="field__label">Form</span>
          <h1 className="order__name">{order.title}</h1>
        </div>
        <div className="order__body">
          <div className="wk-introsheet__main">
            <div className="fields">
              <div className="field">
                <span className="field__label">Glass</span>
                <span className="field__value">
                  {g.name}, {g.line.toLowerCase()}
                </span>
              </div>
              {order.author && (
                <div className="field">
                  <span className="field__label">Ordered by</span>
                  <span className="field__value">u/{order.author}</span>
                </div>
              )}
              {order.conditions.map((c, i) => (
                <div className="field" key={i}>
                  <span className="field__label">Keep to</span>
                  <span className="field__value">{conditionText(c)}</span>
                </div>
              ))}
            </div>
            {order.techniques.length > 0 && (
              <ul className="signs" aria-label="Techniques today">
                {order.techniques.map((t) => {
                  const fresh = !seen.has(t);
                  return (
                    <li key={t} className={fresh ? 'is-new' : ''}>
                      <i dangerouslySetInnerHTML={html(markSvg(t) + (fresh ? hand.ring() : ''))} />
                      <span>
                        {TECHNIQUE_NAME[t]}
                        {fresh && <span className="visually-hidden">, new today</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <figure className="order__drawing" dangerouslySetInnerHTML={html(drawing)} />
        </div>
        <p className="order__foot">
          <svg viewBox="-14 -8 28 16" aria-hidden="true">
            <path d="M-12 3Q0 -5 12 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" />
            <circle cx="8" cy="1" r="3" fill="currentColor" />
          </svg>
          {desktop ? 'Drag across the glass to start' : 'Swipe across the glass to start'}
        </p>
      </article>
    </section>
  );
}
