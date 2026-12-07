// The one end screen. The piece stands cooled on the sill in the 3D scene; beside it, in the quiet
// part of the frame, the work order comes back marked by the master: your half traced against the
// order, the fit written large, the master's boxes ticked or crossed, the figures in the title block
// (your time against the master's, place, streak), the customer's word on the piece. Its stubs say what
// next: Blow again, and the coupons that post from the player's account (Challenge, Comment,
// Commission it), each through its own slip. Tape labels on the wall open the shelf and the log.

import './after.css';

import { useEffect, useMemo, useRef, useState } from 'react';
import { context, showLoginPrompt } from '@devvit/web/client';
import type { AttemptResponse, GhostResponse, InitResponse, Me } from '../../shared/api';
import { reactionFor } from '../../shared/content';
import { conditionText, type Order, type ReplayResult } from '../../shared/sim';
import { workshopAudio } from '../audio';
import { useMuted } from '../audio/useMuted';
import { api, isError } from '../lib/api';
import { drawingSvg, hand, icon, shopMark } from '../game/hud/kit';
import { Board } from '../board/Board';
import { Shelf } from '../shelf/Shelf';
import type { PostKind } from './actions';
import { grabFrame, makeCard } from './card';
import { clock, FIRST_WORD, fitPct, glassKey, html, kitProfile, REMARK, sizeAgainst, stands } from './format';
import { Slip } from './Slip';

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
  /** Kept for the old wiring; the coupons now open their own slips here. */
  onChallenge?(e: React.MouseEvent): void;
  onComment?(e: React.MouseEvent): void;
  /** What the post is (challenge, commission) and today's numbers. */
  init?: InitResponse | null;
  /** The shelf or the log covers the whole workshop: the scene may stop drawing meanwhile. */
  onCover?(covered: boolean): void;
};

type Open = null | { slip: PostKind } | 'shelf' | 'board';

/** The best piece of a day this page has seen stored: what a comment or a challenge will carry. */
const bestSeen: { v: { day: string; result: ReplayResult } | null } = { v: null };

export function Result({ apprentice, order, local, sent, me, onAgain, onToday, onResend, init, onCover }: Props) {
  const res = sent.state === 'ok' ? sent.res.result : local;
  const ok = sent.state === 'ok' ? sent.res : null;
  const intact = res.outcome === 'intact';
  const whole = stands(res.outcome);
  const fit = Math.round(res.matchPm / 10);
  const caption = intact ? 'fit to the order' : whole ? 'fit before it cracked' : 'fit when it broke';
  const postKind = init?.post.kind ?? (context.postData as { kind?: string } | undefined)?.kind ?? 'daily';
  const loggedIn = me?.loggedIn ?? false;
  const username = me?.username ?? null;
  const [muted, toggleMute] = useMuted();
  const [open, setOpen] = useState<Open>(null);
  const [posted, setPosted] = useState<Partial<Record<PostKind, string>>>({});
  const [made, setMade] = useState<{ key: string; card: string | null } | null>(null);
  const [rival, setRival] = useState<GhostResponse | null>(null);
  // a new attempt gives a new card (the local result is a fresh object on every render: key by its hash)
  const resKey = `${res.hash}:${res.score}`;
  const card = made && made.key === resKey ? made.card : null;

  // what the coupons post is the best stored piece of the day, which may be an earlier one
  useEffect(() => {
    if (ok?.stored) bestSeen.v = { day: order.day, result: ok.result };
  }, [ok, order.day]);
  const earlier = bestSeen.v && bestSeen.v.day === order.day ? bestSeen.v.result : me?.best && me.best.day === order.day ? me.best : null;
  const best: { result: Pick<ReplayResult, 'outcome' | 'matchPm' | 'profile' | 'timeTicks'>; fresh: boolean } | null = ok?.stored
    ? { result: res, fresh: true }
    : earlier
      ? { result: earlier, fresh: false }
      : null;

  const commissionPost = postKind === 'commission';
  const canPost = !apprentice && loggedIn && sent.state === 'ok' && best !== null;
  const coupons: PostKind[] = canPost
    ? commissionPost
      ? ['comment']
      : ['challenge', 'comment', ...(best.result.outcome === 'intact' ? (['commission'] as PostKind[]) : [])]
    : [];

  // on a challenge post the rival's run is what this piece answers
  useEffect(() => {
    if (postKind !== 'challenge') return;
    let alive = true;
    void api.ghost().then((g) => {
      if (alive && !isError(g)) setRival(g);
    });
    return () => {
      alive = false;
    };
  }, [postKind]);

  const cover = useRef(onCover);
  useEffect(() => {
    cover.current = onCover;
  }, [onCover]);
  useEffect(() => {
    const covered = open === 'shelf' || open === 'board';
    cover.current?.(covered);
    return () => {
      if (covered) cover.current?.(false);
    };
  }, [open]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reaction = useMemo(() => reactionFor(order, res), [order, resKey]);
  const drawing = useMemo(
    () =>
      drawingSvg({
        order: kitProfile(order.target),
        yours: kitProfile(res.profile),
        width: 112,
        height: 140,
        pad: 4,
        label: 'Your piece on the left half, the order on the right',
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [order, resKey]
  );

  const checks: Array<[string, boolean]> = apprentice
    ? // the practice ball is marked only for what went right
      ([
        ['Survived cooling', intact],
        ['Fit over 90%', intact && res.matchPm >= 900],
      ] as Array<[string, boolean]>).filter(([, on]) => on)
    : [
        ['Survived cooling', intact],
        ['Fit over 90%', intact && res.matchPm >= 900],
        ...order.conditions.map((c, i): [string, boolean] => [conditionText(c), intact && (res.conditions[i] ?? false)]),
      ];
  const masterWord = order.kind === 'commission' ? 'Author' : 'Master';
  const cells: Array<[string, string]> = apprentice
    ? []
    : [
        ['Your time', clock(res.timeTicks)],
        [masterWord, clock(order.par.timeTicks)],
        ...(ok && ok.rank !== null ? [['Place', `No. ${ok.rank}`] as [string, string]] : []),
        ...(ok && ok.streak > 0 && !commissionPost ? [['Streak', `${ok.streak} ${ok.streak === 1 ? 'day' : 'days'}`] as [string, string]] : []),
      ];
  const better =
    ok && ok.percentile !== null && ok.percentile > 0 && ok.players > 1
      ? commissionPost
        ? `Better than ${ok.percentile}% of the ${ok.players} who blew this order`
        : `Better than ${ok.percentile}% of today's ${ok.players} glassblowers`
      : '';
  const remark = apprentice && intact ? 'Your first piece' : REMARK[res.outcome];
  // the first piece gets no figure: the master says what came out, the drawing shows it
  const first: [string, string] | null = apprentice
    ? whole
      ? FIRST_WORD[sizeAgainst(res.profile, order.target)]
      : FIRST_FAIL[res.outcome] ?? ['', '']
    : null;
  const nextOrder = apprentice ? (init?.order.title ?? null) : null;

  /** The card is drawn when a slip opens, so the post can go on the same click. */
  const prepareCard = async () => {
    if (card || !best) return;
    const key = resKey;
    const wide = innerWidth >= 900 && innerWidth >= innerHeight;
    const frame = best.fresh ? await grabFrame(document.querySelector<HTMLCanvasElement>('.wk-canvas')) : null;
    const drawn = await makeCard({
      frame,
      wide,
      piece: kitProfile(best.result.profile),
      glass: glassKey(order.glass),
      cracked: best.result.outcome === 'cracked' || best.result.outcome === 'shattered',
      text: {
        number: order.dayNumber > 0 ? `No. ${order.dayNumber}` : '',
        title: order.title,
        fit: `${Math.round(best.result.matchPm / 10)}%`,
        caption: best.result.outcome === 'intact' ? 'fit to the order' : 'fit before it cracked',
        by: username,
      },
    });
    setMade({ key, card: drawn });
  };

  const openSlip = (kind: PostKind) => {
    setOpen({ slip: kind });
    void prepareCard();
  };

  const mute = () => {
    workshopAudio.unlock();
    toggleMute();
  };

  // the shelf and the log stand over the sill's frame: the order and the labels step out of the way
  const roomed = open === 'shelf' || open === 'board';
  const rivalLine = rival && postKind === 'challenge' && sent.state === 'ok' ? rivalVerdict(rival, res) : null;

  return (
    <>
      <nav className={`af-wall${roomed ? ' is-roomed' : ''}`} aria-label="The shop">
        {!apprentice && loggedIn && (
          <button type="button" className="af-label" aria-haspopup="dialog" onClick={() => setOpen('shelf')}>
            <span className="tag" style={{ ['--r' as string]: '-2.5deg' }}>
              Your shelf
            </span>
          </button>
        )}
        {!apprentice && (
          <button type="button" className="af-label" aria-haspopup="dialog" onClick={() => setOpen('board')}>
            <span className="tag" style={{ ['--r' as string]: '1.5deg' }}>
              {commissionPost ? 'This order’s log' : 'Today’s log'}
            </span>
          </button>
        )}
      </nav>
      <button
        type="button"
        className={`icon-btn af-mute${roomed ? ' is-roomed' : ''}`}
        aria-label={muted ? 'Sound off' : 'Sound on'}
        aria-pressed={muted}
        onClick={mute}
        dangerouslySetInnerHTML={html(muted ? icon.soundOff() : icon.soundOn())}
      />

      <section className={`wk-result af-result${apprentice ? ' is-apprentice' : ''}${open ? ' is-under' : ''}${roomed ? ' is-roomed' : ''}`} aria-live="polite" aria-hidden={open !== null || undefined}>
        <aside className="paper af-note af-note--wall" style={{ ['--tilt' as string]: '-2.2deg' }} aria-label={`${reaction.customer.name} on your piece`}>
          <span className="tape tape--top" aria-hidden="true" />
          <p className="af-note__text">{reaction.text}</p>
          <p className="af-note__who">
            {reaction.customer.name}, {reaction.customer.role}
          </p>
        </aside>

        <article className="paper order wk-rsheet af-sheet" style={{ ['--tilt' as string]: '0.9deg' }} aria-labelledby="wk-remark">
          <span className="tape tape--tl" aria-hidden="true" />
          <span className="tape tape--tr" aria-hidden="true" />
          <div className="order__head">
            <span className="order__shop">
              <i dangerouslySetInnerHTML={html(shopMark())} />
              {order.title}
            </span>
            {apprentice ? <span className="order__no">Practice</span> : order.dayNumber > 0 && <span className="order__no">No. {order.dayNumber}</span>}
          </div>

          <div className="wk-rsheet__top">
            {apprentice ? (
              <figure className="order__drawing wk-rsheet__drawing af-drawing">
                <span dangerouslySetInnerHTML={html(drawing)} />
                <figcaption className="af-drawing__legend" aria-hidden="true">
                  <span>yours</span>
                  <span>order</span>
                </figcaption>
              </figure>
            ) : (
              <figure className="order__drawing wk-rsheet__drawing" dangerouslySetInnerHTML={html(drawing)} />
            )}
            <div className="wk-rsheet__marks">
              <h2 id="wk-remark" className="remark">
                {remark}
              </h2>
              {first ? (
                <div className="mark af-first">
                  <span className="af-first__word">{first[0]}</span>
                  <span className="mark__caption">{first[1]}</span>
                </div>
              ) : (
                <div className="mark">
                  <span className="mark__value">
                    {fit}
                    <small>%</small>
                  </span>
                  <span className="mark__caption">{caption}</span>
                </div>
              )}
            </div>
          </div>

          <div className="field af-said">
            <span className="field__label">
              {reaction.customer.name}, {reaction.customer.role}
            </span>
            <p className="af-said__text">{reaction.text}</p>
          </div>

          {rivalLine && (
            <div className="af-rival">
              <span className="tag tag--s" style={{ ['--r' as string]: '-2deg' }}>
                u/{rival?.username}
              </span>
              <span className="af-rival__fit num">{fitPct(rival?.matchPm ?? 0)}</span>
              <span className="af-rival__word">{rivalLine}</span>
            </div>
          )}

          {checks.length > 0 && (
          <ul className={`checks wk-rsheet__checks${order.conditions.length === 0 || apprentice ? ' af-checks--plain' : ''}`}>
            {checks.map(([w, on], i) => (
              <li key={w} className={`check${on ? ' is-met' : ''}${i < 2 ? ' af-check--plain' : ''}`}>
                <span className="check__box" aria-hidden="true" dangerouslySetInnerHTML={html(on ? hand.tick() : hand.cross())} />
                <span>{w}</span>
                <span className="visually-hidden">{on ? 'done' : 'not done'}</span>
              </li>
            ))}
          </ul>
          )}
          {nextOrder && (
            <p className="af-next">
              <span className="field__label">Next</span>
              <span className="af-next__text">Today’s order, {nextOrder}. This one counts.</span>
            </p>
          )}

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

          {sent.state === 'sending' && <p className="wk-rsheet__note">Weighing the piece against the order</p>}
          {sent.state === 'failed' && (
            <div className="wk-rsheet__note wk-rsheet__failed" role="alert">
              <p>{sent.message} Your piece is kept on this device.</p>
              <button type="button" className="btn btn--quiet" onClick={onResend}>
                <span>Send it again</span>
              </button>
            </div>
          )}
          {!apprentice && !loggedIn && sent.state === 'ok' && (
            <div className="wk-rsheet__note af-login">
              <p>Log in to keep your pieces on a shelf and challenge other players.</p>
              <button type="button" className="btn btn--quiet" onClick={() => showLoginPrompt()}>
                <span>Log in</span>
              </button>
            </div>
          )}

          <div className="wk-rsheet__actions">
            {apprentice ? (
              <>
                <button type="button" className="btn btn--hot stub" onClick={onToday}>
                  <span>Blow today's order</span>
                </button>
                <button type="button" className="btn btn--paper stub" onClick={onAgain}>
                  <span>Blow another ball</span>
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn--hot stub" onClick={onAgain}>
                  <span>Blow again</span>
                </button>
                {coupons.length > 0 && (
                  <div className={`stub-pair af-coupons af-coupons--${coupons.length}`}>
                    {coupons.map((k) => (
                      <button
                        key={k}
                        type="button"
                        className={`btn btn--paper stub${posted[k] ? ' is-done' : ''}`}
                        aria-haspopup="dialog"
                        onClick={() => openSlip(k)}
                      >
                        <i aria-hidden="true" dangerouslySetInnerHTML={html(posted[k] ? hand.tick() : COUPON[k].icon())} />
                        <span>{posted[k] ? 'Posted' : COUPON[k].label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </article>
      </section>

      {open !== null && typeof open === 'object' && (
        <Slip
          kind={open.slip}
          day={order.day}
          title={order.title}
          username={username}
          card={card}
          fit={best ? Math.round(best.result.matchPm / 10) : fit}
          done={posted[open.slip] ?? null}
          onPosted={(url) => setPosted((p) => ({ ...p, [open.slip]: url }))}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'shelf' && <Shelf today={order} streak={ok?.streak ?? me?.streak ?? 0} onClose={() => setOpen(null)} />}
      {open === 'board' && (
        <Board
          order={order}
          postKind={postKind}
          username={username}
          mine={best ? { profile: best.result.profile, timeTicks: best.result.timeTicks } : null}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** The practice ball that did not come off whole: what happened and what to do next time. */
const FIRST_FAIL: Partial<Record<ReplayResult['outcome'], [string, string]>> = {
  burst: ['Blown too far', 'Let go of the breath when the dial turns red'],
  dropped: ['It slid off the pipe', 'Keep the pipe turning and the drop stays on'],
  unfinished: ['It set on the pipe', 'When the glass darkens, Sal’s fire brings it back'],
};

const COUPON: Record<PostKind, { label: string; icon: () => string }> = {
  challenge: { label: 'Challenge', icon: () => icon.challenge() },
  comment: { label: 'Comment', icon: () => icon.comment() },
  commission: { label: 'Commission it', icon: () => icon.share() },
};

function rivalVerdict(rival: GhostResponse, mine: ReplayResult): string {
  if (mine.score > rival.score) return 'You blew a better one';
  if (mine.score === rival.score) return 'Dead level';
  return 'Not better yet';
}
