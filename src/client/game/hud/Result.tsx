// What came of the piece, beside it on the sill. A working stand-in until the result screen of
// stage 03 takes this place: the same data, the kit's parts, one action that matters.

import type { AttemptResponse, Me } from '../../../shared/api';
import { conditionText, TICK_HZ, type Order, type ReplayResult } from '../../../shared/sim';
import { drawingSvg } from './kit';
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

const TITLE: Record<ReplayResult['outcome'], string> = {
  intact: 'Whole and clear',
  cracked: 'Cracked as it cooled',
  shattered: 'Shattered as it cooled',
  burst: 'The bubble burst',
  dropped: 'It slid off the pipe',
  unfinished: 'It set on the pipe',
};

export function Result({ apprentice, order, local, sent, me, onAgain, onToday, onResend, onChallenge, onComment }: Props) {
  const res = sent.state === 'ok' ? sent.res.result : local;
  const intact = res.outcome === 'intact';
  const whole = intact || res.outcome === 'cracked' || res.outcome === 'shattered';
  const fit = Math.round(res.matchPm / 10);
  const caption = intact ? 'fit to the order' : whole ? 'fit before it cracked' : 'fit when it broke';
  const ok = sent.state === 'ok' ? sent.res : null;
  const social = !apprentice && me?.loggedIn && ok?.stored;
  const drawing = drawingSvg({
    order: orderProfile(order),
    yours: quantDraw(res.profile),
    width: 120,
    height: 150,
    pad: 8,
    theme: 'dark',
    label: 'Your piece on the left half, the order on the right',
  });
  const beads: Array<[string, boolean]> = [
    ['Survived cooling', intact],
    ['Fit over 90%', intact && res.matchPm >= 900],
    ...order.conditions.map((c, i): [string, boolean] => [conditionText(c), intact && (res.conditions[i] ?? false)]),
  ];

  return (
    <section className={`wk-result${apprentice ? ' is-apprentice' : ''}`} aria-live="polite">
      <div className="wk-result__head">
        <h2 className="t-title wk-result__title">{apprentice ? (intact ? 'Your first piece' : TITLE[res.outcome]) : TITLE[res.outcome]}</h2>
        <div className="wk-result__fit">
          <div className="figure">
            <span className="figure__value">
              {fit}
              <small>%</small>
            </span>
            <span className="figure__caption">{caption}</span>
          </div>
          <figure className="wk-result__compare" dangerouslySetInnerHTML={{ __html: drawing }} />
        </div>
      </div>

      <ul className="beads wk-result__beads">
        {beads.map(([w, on]) => (
          <li key={w} className={`bead${on ? ' is-earned' : ''}`}>
            <i aria-hidden="true" />
            <span>{w}</span>
            <span className="visually-hidden">{on ? 'earned' : 'not earned'}</span>
          </li>
        ))}
      </ul>

      {!apprentice && (
        <dl className="wk-facts">
          <div>
            <dt>Your time</dt>
            <dd className="num">{clock(res.timeTicks)}</dd>
          </div>
          <div>
            <dt>The master's time</dt>
            <dd className="num">{clock(order.par.timeTicks)}</dd>
          </div>
          {ok && ok.percentile !== null && ok.percentile > 0 && ok.players > 1 && (
            <div>
              <dt>Today</dt>
              <dd>better than {ok.percentile}% of {ok.players} glassblowers</dd>
            </div>
          )}
          {ok && ok.rank !== null && (
            <div>
              <dt>Your place</dt>
              <dd className="num">No. {ok.rank}</dd>
            </div>
          )}
          {ok && ok.streak > 0 && (
            <div>
              <dt>Streak</dt>
              <dd className="num">{ok.streak} {ok.streak === 1 ? 'day' : 'days'}</dd>
            </div>
          )}
        </dl>
      )}

      {sent.state === 'sending' && <p className="t-label q2 wk-result__note">Weighing the piece against today's order</p>}
      {sent.state === 'failed' && (
        <div className="wk-result__note wk-result__failed" role="alert">
          <p className="t-label">{sent.message} Your piece is kept on this device.</p>
          <button type="button" className="btn btn--quiet" onClick={onResend}>
            <span>Send it again</span>
          </button>
        </div>
      )}

      <div className="wk-result__actions">
        {apprentice ? (
          <>
            <button type="button" className="btn btn--hot btn--block" onClick={onToday} autoFocus>
              <span>Blow today's order</span>
            </button>
            <button type="button" className="btn btn--steel btn--block" onClick={onAgain}>
              <span>Blow another ball</span>
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn--hot btn--block" onClick={onAgain} autoFocus>
              <span>Blow again</span>
            </button>
            {social && (
              <div className="wk-result__social">
                <button type="button" className="btn btn--steel" onClick={onChallenge}>
                  <span>Challenge</span>
                </button>
                <button type="button" className="btn btn--steel" onClick={onComment}>
                  <span>Comment</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
