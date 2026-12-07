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
import { breathDial, drawingSvg, esc, hand, heatState, hintPress, hintTilt, hintTurn, icon, shopMark } from './kit';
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

/** The word under a drawn gesture: what to do, then how (two short lines that fit beside the glass). */
const CAPTION: Record<HintKind, [touch: [string, string], desk: [string, string]]> = {
  spin: [
    ['Swipe across the glass', 'to turn the pipe'],
    ['Drag across the glass', 'or hold A or D to turn the pipe'],
  ],
  blow: [
    ['Hold here to blow', ''],
    ['Hold here or hold Space to blow', ''],
  ],
  fire: [
    ['Touch Sal', 'his fire heats the glass'],
    ['Hold Sal or F', 'his fire heats the glass'],
  ],
  jacks: [
    ['Hold a finger still on the glass', 'to pinch it'],
    ['Hold the mouse still on the glass', 'to pinch it'],
  ],
  tilt: [
    ['Swipe down on the glass', 'to tip the pipe'],
    ['Drag down on the glass', 'or hold S to tip the pipe'],
  ],
  marver: [
    ['Hold the steel table', 'to roll the glass on it'],
    ['Hold the table or hold E', 'to roll the glass on it'],
  ],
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
  // the apprentice ball waits on its own big order too: the clock starts with the first touch
  const intro = playing && !snap.armed;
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
  // the glass looks dark: the word is tied to Sal, and says what he is for
  const callFire = snap.hint?.kind === 'fire';
  const showHeat = playing && snap.armed && (setting || callFire);
  const heatWord = setting ? heat.word : 'More heat';
  const heatSub = snap.desktop ? 'hold Sal or F for his fire' : 'touch Sal for his fire';
  // blowing on past the order's line is a warning too, even where the wall would hold
  const straining = snap.danger || (snap.blowing && snap.over);
  const hint = snap.hint && snap.hint.kind !== 'blow' && playing ? snap.hint : null;
  const turnAxis = snap.techniques.includes('tilt') ? 'x' : 'y';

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
              {order.kind === 'apprentice' ? <span className="order__no">Practice</span> : order.dayNumber > 0 && <span className="order__no">No. {order.dayNumber}</span>}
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
          className={`mouthpiece wk-mouth${snap.blowing ? ' is-blowing' : ''}${straining ? ' is-danger' : ''}${calling ? ' is-calling' : ''}`}
          role="presentation"
          dangerouslySetInnerHTML={html(breathDial())}
        />
        {snap.desktop && <span className="key wk-breath__key">Space</span>}
        {calling && snap.hint?.caption && <p className="t-label wk-caption wk-caption--breath">{CAPTION.blow[snap.desktop ? 1 : 0][0]}</p>}
      </div>

      {hint && (
        <div
          className={`wk-hint wk-hint--${hint.kind}`}
          style={{ left: hint.x, top: hint.y, ['--r' as string]: `${hint.r}px` }}
          aria-hidden="true"
        >
          <span
            dangerouslySetInnerHTML={html(
              // the turn is drawn as a ring round the drop itself, so it reads as turning the glass,
              // never as the drawing's axis line along the pipe
              hint.kind === 'spin' ? hintTurn(hint.r, turnAxis) : hint.kind === 'tilt' ? hintTilt(Math.round(Math.max(90, hint.r * 2.4))) : hintPress()
            )}
          />
        </div>
      )}
      {/* the word goes beside the glass in the quiet part of the frame, tied to it by a leader */}
      {hint && hint.caption && hint.kind !== 'fire' && <HintWord hint={hint} words={CAPTION[hint.kind][snap.desktop ? 1 : 0]} desktop={snap.desktop} />}

      {/* the heat word, tied to the one who brings the fire */}
      <p className="visually-hidden" aria-live="polite">
        {playing && snap.armed ? `${heat.word}${setting ? `, ${heatSub}` : ''}` : ''}
      </p>
      {showHeat && (
        <div
          className={`callout wk-heat is-setting${snap.sal ? '' : ' is-free'}`}
          style={snap.sal ? { left: snap.sal.x - snap.sal.r * 0.35, top: snap.sal.y - snap.sal.r * 0.95 } : undefined}
          aria-hidden="true"
        >
          <b>{heatWord}</b>
          <span>{heatSub}</span>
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

/**
 * A hint's word: down and to the left of the thing, where the frame is quiet (the table under the
 * pipe; Sal sits to the right of the drop), right-aligned and tied to it by a short leader.
 */
function HintWord({ hint, words, desktop }: { hint: { x: number; y: number; r: number }; words: [string, string]; desktop: boolean }) {
  const R = Math.max(40, hint.r * 1.12);
  // a wide screen has open table straight under the drop (the order sheet is to the left, Sal far
  // right): the word stands centred there; a phone's Sal sits just under it, so the word goes left
  if (desktop) {
    return (
      <div className="callout wk-hintword wk-hintword--under" style={{ left: hint.x, top: Math.round(hint.y + R + 26) }} aria-hidden="true">
        <b>{words[0]}</b>
        {words[1] && <span>{words[1]}</span>}
      </div>
    );
  }
  const edge = Math.round(hint.x - R * 0.55);
  const top = Math.round(hint.y + R + 22);
  // leader from the word's upper right corner up to the bottom of the ring
  const dx = Math.round(R * 0.45);
  const dy = Math.round(top - (hint.y + R * 0.9));
  return (
    <div
      className="callout wk-hintword"
      style={{ right: `calc(100% - ${edge}px)`, top, maxWidth: Math.max(150, edge - 12) }}
      aria-hidden="true"
    >
      <b>{words[0]}</b>
      {words[1] && <span>{words[1]}</span>}
      <svg className="callout__leader" width={dx + 6} height={dy + 6} style={{ right: -dx - 2, top: -dy - 2 }} aria-hidden="true">
        <path d={`M2 ${dy + 2} L${dx} 4`} stroke="currentColor" strokeWidth="1.25" strokeDasharray="5 2 1 2" fill="none" />
        <circle cx={dx} cy={4} r="2.2" fill="currentColor" />
      </svg>
    </div>
  );
}

export function Intro({ order, seen, desktop, leaving }: { order: Order; seen: ReadonlySet<string>; desktop: boolean; leaving: boolean }) {
  const g = GLASS_INFO[order.glass];
  const draw = desktop ? { width: 150, height: 168 } : { width: 124, height: 140 };
  const drawing = drawingSvg({ order: orderProfile(order), ...draw, pad: 4, dims: true, label: esc(`${order.title}, drawn in half section`) });
  const practice = order.kind === 'apprentice';
  return (
    <section className={`wk-intro${leaving ? ' is-leaving' : ''}`} aria-label={practice ? 'Your first order' : "Today's order"} aria-hidden={leaving || undefined}>
      <article className="paper order wk-introsheet" style={{ ['--tilt' as string]: desktop ? '-1.6deg' : '-0.8deg' }}>
        <span className="tape tape--tl" aria-hidden="true" />
        <span className="tape tape--tr" aria-hidden="true" />
        <div className="order__head">
          <span className="order__shop">
            <i dangerouslySetInnerHTML={html(shopMark())} />
            Glowblown hot shop
          </span>
          {practice ? <span className="order__no">Practice</span> : order.dayNumber > 0 && <span className="order__no">No. {order.dayNumber}</span>}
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
              {practice && (
                <div className="field">
                  <span className="field__label">For</span>
                  <span className="field__value">Learning the pipe, not scored</span>
                </div>
              )}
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
          {/* the same ring the scene draws round the drop: turn the glass */}
          <svg viewBox="-9 -12 18 24" aria-hidden="true">
            <path d="M0 10 A4 10 0 0 1 0 -10" fill="none" stroke="currentColor" strokeWidth="1.1" strokeDasharray="1.5 2.5" opacity="0.6" />
            <path d="M0 -10 A4 10 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M4 7.2 L-0.5 10 L4 12.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {desktop ? 'Drag across the glass to start' : 'Swipe across the glass to start'}
        </p>
      </article>
    </section>
  );
}
