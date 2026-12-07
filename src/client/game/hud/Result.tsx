// What came of the piece: the work order comes back, marked by the master. The piece itself stands
// cooled on the sill in the 3D scene; the sheet stands in the quiet part of the frame beside it.
// Its stubs are what to do next. A working stand-in until the result screen of stage 03 takes this
// place: the same data and the kit's parts.

import type { AttemptResponse, Me } from '../../../shared/api';
import { conditionText, TICK_HZ, type Order, type ReplayResult } from '../../../shared/sim';
import { drawingSvg, hand, icon, shopMark } from './kit';
import { orderProfile, quantDraw } from './readout';

export type Sent =
  | { state: 'local' }
  | { state: 'sending' }
  | { state: 'ok'; res: AttemptResponse }
  | { state: 'failed'; message: string };

type Props = {
  apprentice: boolean;
  order: Order;
  local: ReplayResult;
  sent: Sent;
  me: Me | null;
  onAgain(): void;
  onToday(): void;
  onResend(): void;
  onChallenge(e: React.MouseEvent): void;
  onComment(e: React.MouseEvent): void;
};

const clock = (ticks: number) => {
  const s = Math.round(ticks / TICK_HZ);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The master's remark, written at the top of the returned order. */
const REMARK: Record<ReplayResult['outcome'], string> = {
  intact: 'Whole and clear',
  cracked: 'Cracked as it cooled',
  shattered: 'Shattered as it cooled',
  burst: 'The bubble burst',
  dropped: 'It slid off the pipe',
  unfinished: 'It set on the pipe',
};

const html = (s: string) => ({ __html: s });

export function Result({ apprentice, order, local, sent, me, onAgain, onToday, onResend, onChallenge, onComment }: Props) {
  const res = sent.state === 'ok' ? sent.res.result : local;
  const intact = res.outcome === 'intact';
  const whole = intact || res.outcome === 'cracked' || res.outcome === 'shattered';
  const fit = Math.round(res.matchPm / 10);
  const caption = intact ? 'fit to the order' : whole ? 'fit before it cracked' : 'fit when it broke';
  const ok = sent.state === 'ok' ? sent.res : null;
  const social = !apprentice && me?.loggedIn && ok?.stored;
  const remark = apprentice && intact ? 'Your first piece' : REMARK[res.outcome];
  const drawing = drawingSvg({
    order: orderProfile(order),
    yours: quantDraw(res.profile),
    width: 92,
    height: 116,
    pad: 4,
    label: 'Your piece on the left half, the order on the right',
  });
  const checks: Array<[string, boolean]> = [
    ['Survived cooling', intact],
    ['Fit over 90%', intact && res.matchPm >= 900],
    ...order.conditions.map((c, i): [string, boolean] => [conditionText(c), intact && (res.conditions[i] ?? false)]),
  ];
  const cells: Array<[string, string]> = apprentice
    ? []
    : [
        ['Your time', clock(res.timeTicks)],
        ['Master', clock(order.par.timeTicks)],
        ...(ok && ok.rank !== null ? [['Place', `No. ${ok.rank}`] as [string, string]] : []),
        ...(ok && ok.streak > 0 ? [['Streak', `${ok.streak} ${ok.streak === 1 ? 'day' : 'days'}`] as [string, string]] : []),
      ];
  const better = ok && ok.percentile !== null && ok.percentile > 0 && ok.players > 1 ? `Better than ${ok.percentile}% of today's ${ok.players} glassblowers` : '';

  return (
    <section className={`wk-result${apprentice ? ' is-apprentice' : ''}`} aria-live="polite">
      <article className="paper order wk-rsheet" style={{ ['--tilt' as string]: '0.9deg' }} aria-labelledby="wk-remark">
        <span className="tape tape--tl" aria-hidden="true" />
        <span className="tape tape--tr" aria-hidden="true" />
        <div className="order__head">
          <span className="order__shop">
            <i dangerouslySetInnerHTML={html(shopMark())} />
            {order.title}
          </span>
          {order.dayNumber > 0 && <span className="order__no">No. {order.dayNumber}</span>}
        </div>

        <div className="wk-rsheet__top">
          <figure className="order__drawing wk-rsheet__drawing" dangerouslySetInnerHTML={html(drawing)} />
          <div className="wk-rsheet__marks">
            <h2 id="wk-remark" className="remark">
              {remark}
            </h2>
            <div className="mark">
              <span className="mark__value">
                {fit}
                <small>%</small>
              </span>
              <span className="mark__caption">{caption}</span>
            </div>
          </div>
        </div>

        <ul className="checks wk-rsheet__checks">
          {checks.map(([w, on]) => (
            <li key={w} className={`check${on ? ' is-met' : ''}`}>
              <span className="check__box" aria-hidden="true" dangerouslySetInnerHTML={html(on ? hand.tick() : hand.cross())} />
              <span>{w}</span>
              <span className="visually-hidden">{on ? 'done' : 'not done'}</span>
            </li>
          ))}
        </ul>

        {cells.length > 0 && (
          <dl className="tblock wk-rsheet__block" style={{ ['--cols' as string]: cells.length }}>
            {cells.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {better && <p className="wk-rsheet__note">{better}</p>}

        {sent.state === 'sending' && <p className="wk-rsheet__note">Weighing the piece against today's order</p>}
        {sent.state === 'failed' && (
          <div className="wk-rsheet__note wk-rsheet__failed" role="alert">
            <p>{sent.message} Your piece is kept on this device.</p>
            <button type="button" className="btn btn--quiet" onClick={onResend}>
              <span>Send it again</span>
            </button>
          </div>
        )}

        <div className="wk-rsheet__actions">
          {apprentice ? (
            <>
              <button type="button" className="btn btn--hot stub" onClick={onToday} autoFocus>
                <span>Blow today's order</span>
              </button>
              <button type="button" className="btn btn--paper stub" onClick={onAgain}>
                <span>Blow another ball</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn--hot stub" onClick={onAgain} autoFocus>
                <span>Blow again</span>
              </button>
              {social && (
                <div className="stub-pair">
                  <button type="button" className="btn btn--paper stub" onClick={onChallenge}>
                    <i aria-hidden="true" dangerouslySetInnerHTML={html(icon.challenge())} />
                    <span>Challenge</span>
                  </button>
                  <button type="button" className="btn btn--paper stub" onClick={onComment}>
                    <i aria-hidden="true" dangerouslySetInnerHTML={html(icon.comment())} />
                    <span>Comment</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </article>
    </section>
  );
}
