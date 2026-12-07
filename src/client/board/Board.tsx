// The day's log. At the top, the display plank under the window: the three best pieces of the order
// stand there in glass, each maker's name on a strip of tape stuck to the plank's edge. Below it the
// annealer log, the shop's ruled form where every piece that went in is written down: the place, the
// piece drawn in section, the name by hand, the fit and the time printed. Your line is run over with
// the molten highlighter; the master's piece closes the log. Nobody here yet: the master's piece and
// yours stand on the plank, your line is the log's first, and the master's line below it is the
// order itself (always a full fit), with the time it was blown in.

import '@kit/surfaces.css';
import '../result/room.css';
import './board.css';

import { useEffect, useRef, useState } from 'react';
import { drawingSvg, targetSvg } from '@kit/object/drawing';
import { glassSvg } from '@kit/object/glass';
import type { Profile } from '@kit/object/profiles';
import type { LeaderboardResponse, LeaderboardRow as BaseRow } from '../../shared/api';
import type { Order, QuantProfile } from '../../shared/sim';
import { api, isError } from '../lib/api';
import { icon, shopMark } from '../game/hud/kit';
import { boxAt, clock, commonScale, fitPct, glassKey, html, kitProfile, layerKeys } from '../result/format';

/** Newer rows also carry the piece and its time. */
type Row = BaseRow & { profile?: QuantProfile; timeTicks?: number };
type Scope = 'day' | 'post';

type Props = {
  order: Order;
  postKind: string;
  username: string | null;
  onClose(): void;
  /** Data given directly (previews); otherwise the log asks the server. */
  data?: LeaderboardResponse | null;
  /** The player's own best piece, known on this device: draws their line when the record has no piece. */
  mine?: { profile: QuantProfile; timeTicks: number } | null;
};

export function Board({ order, postKind, username, onClose, data, mine = null }: Props) {
  const challenge = postKind === 'challenge';
  const commission = postKind === 'commission';
  const [scope, setScope] = useState<Scope>(commission ? 'post' : 'day');
  const [board, setBoard] = useState<LeaderboardResponse | null>(data ?? null);
  const [failed, setFailed] = useState<string | null>(null);
  const [wide, setWide] = useState(() => innerWidth >= 900);

  const request = (s: Scope) =>
    api.leaderboard(s === 'day' ? order.day : undefined, s === 'post' ? 'post' : undefined).then((r) => {
      if (isError(r)) setFailed(r.error.message);
      else setBoard(r);
    });
  const load = (s: Scope) => {
    setFailed(null);
    setBoard(null);
    void request(s);
  };
  useEffect(() => {
    if (!data) void request(scope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onResize = () => setWide(innerWidth >= 900);
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);

  const pick = (s: Scope) => {
    if (s === scope) return;
    setScope(s);
    load(s);
  };

  const target = kitProfile(order.target);
  const glass = glassKey(order.glass);
  const own = (r: Row): Row => (mine && r.username === username && !r.profile ? { ...r, profile: mine.profile, timeTicks: r.timeTicks ?? mine.timeTicks } : r);
  const top = ((board?.top ?? []) as Row[]).map(own);
  const me = board?.me ? own(board.me as Row) : null;
  const others = top.filter((r) => r.username !== username);
  const empty = board !== null && others.length === 0;
  const master = order.kind === 'commission' && order.author ? `u/${order.author}’s piece` : 'Master’s piece';
  const title = commission && order.author ? `u/${order.author}’s order: ${order.title}` : order.title;
  const pw = wide ? 150 : 96;
  const ph = wide ? 196 : 128;

  // the display plank: the three best, or the piece to beat and yours
  type Shown = { key: string; rank: string; name: string; fit: number; piece: Profile | null; you: boolean };
  const shown: Shown[] = empty
    ? [
        { key: 'master', rank: '', name: master, fit: order.par.matchPm, piece: target, you: false },
        ...(me ? [{ key: 'me', rank: '', name: 'You', fit: me.matchPm, piece: me.profile ? kitProfile(me.profile) : null, you: true }] : []),
      ]
    : top.slice(0, 3).map((r) => ({
        key: r.username,
        rank: String(r.rank),
        name: r.username === username ? 'You' : `u/${r.username}`,
        fit: r.matchPm,
        piece: r.profile ? kitProfile(r.profile) : null,
        you: r.username === username,
      }));

  const rest = empty ? [] : top.slice(3);
  const meBelow = me && !top.some((r) => r.username === me.username) ? me : null;
  // one scale on the plank so the pieces compare; the best one stands a size larger, nearest the window
  const scale = commonScale([target, ...shown.flatMap((r) => (r.piece ? [r.piece] : []))], pw, ph, 6);
  const glassOf = (r: Shown, i: number) => {
    const piece = r.piece ?? target;
    const s = i === 0 && !empty ? scale * 1.22 : scale;
    const box = boxAt(piece, s, 6);
    return r.piece
      ? glassSvg({ profile: piece, id: `v-${i}-${r.key}`, glass, ...box, shelf: true, pad: 6, label: `${r.name}, ${fitPct(r.fit)}` })
      : targetSvg({ order: target, ...box, pad: 6 });
  };

  const room = useRef<HTMLDivElement>(null);
  useEffect(() => room.current?.focus({ preventScroll: true }), []);

  return (
    <div ref={room} tabIndex={-1} className="af-room screen screen--board" role="dialog" aria-modal="true" aria-labelledby="lb-title" onKeyDown={layerKeys(onClose)}>
      <div className="board__light" aria-hidden="true" />
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label="Back to your piece" onClick={onClose} dangerouslySetInnerHTML={html(icon.back())} />
        <h1 id="lb-title" className="topbar__title">
          {title}
        </h1>
      </header>

      <ol
        className={`vitrine af-vitrine${empty ? ' is-empty' : ''}${board && shown.length === 1 ? ' is-single' : ''}`}
        aria-label={empty ? 'The piece to beat' : 'Top three'}
        aria-busy={!board || undefined}
      >
        {(board ? shown : SKELETON).map((r, i) => (
          <li key={r.key} className={`vitrine__item${i === 0 && !empty ? ' is-first' : ''}${r.you ? ' is-you' : ''}`}>
            <span
              className="af-vitrine__glass"
              dangerouslySetInnerHTML={html(board ? glassOf(r, i) : '')}
            />
            {board && (
              <div className="vitrine__cap">
                {r.rank && <span className="vitrine__rank num">{r.rank}</span>}
                <span className="tag" style={{ ['--r' as string]: `${[-2, 1.5, -1][i] ?? 0}deg` }}>
                  {r.name}
                </span>
                <b className="num">{fitPct(r.fit)}</b>
              </div>
            )}
          </li>
        ))}
      </ol>

      <section className="log-sheet af-log" aria-label="Annealer log">
        {challenge && (
          <div className="log-sheet__tabs">
            <div className="tabs" role="tablist" aria-label="Whose pieces">
              <button type="button" role="tab" className="tab" aria-selected={scope === 'day'} onClick={() => pick('day')}>
                Today
              </button>
              <button type="button" role="tab" className="tab" aria-selected={scope === 'post'} onClick={() => pick('post')}>
                This challenge
              </button>
            </div>
          </div>
        )}
        <article className="paper order">
          <div className="order__head">
            <span className="order__shop">
              <i dangerouslySetInnerHTML={html(shopMark())} />
              Annealer log
            </span>
            <span>
              {board && board.players > 0 && <span className="af-log__count num">{board.players === 1 ? '1 piece' : `${board.players} pieces`}</span>}
              {order.dayNumber > 0 && <span className="order__no"> No. {order.dayNumber}</span>}
            </span>
          </div>
          {failed && (
            <div className="af-log__failed" role="alert">
              <p className="t-label">{failed}</p>
              <button type="button" className="btn btn--quiet" onClick={() => load(scope)}>
                <span>Try again</span>
              </button>
            </div>
          )}
          {!board && !failed && (
            <ol className="log af-log__rows" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="row af-row--blank" />
              ))}
            </ol>
          )}
          {board && empty && (
            <p className="board__empty">
              {me ? 'Nobody else has blown this order yet, so yours is the first line. ' : 'Nobody has blown this order yet. '}
              {commission && order.author ? master : `The ${master.toLowerCase()}`} at the foot is the order itself, blown in {clock(order.par.timeTicks)}.
            </p>
          )}
          {board && (
            <ol className="log af-log__rows">
              {rest.map((r) => (
                <LogRow key={r.username} row={r} you={r.username === username} />
              ))}
              {empty && me && <LogRow row={me} you />}
              {meBelow && !empty && (
                <>
                  <li className="af-log__gap" aria-hidden="true" />
                  <LogRow row={meBelow} you />
                </>
              )}
              <li className="row row--master">
                <span className="row__rank" />
                <span className="row__piece" dangerouslySetInnerHTML={html(section(target))} />
                <span className="row__name">{master}</span>
                <span className="row__fit">{fitPct(order.par.matchPm)}</span>
                <span className="row__time">{clock(order.par.timeTicks)}</span>
              </li>
            </ol>
          )}
        </article>
      </section>
    </div>
  );
}

const SKELETON = [0, 1, 2].map((i) => ({ key: `s${i}`, rank: '', name: '', fit: 0, piece: null, you: false }));

const sections = new Map<string, string>();
function section(p: Profile, key?: string): string {
  const k = key ?? '';
  const have = k ? sections.get(k) : undefined;
  if (have) return have;
  const svg = drawingSvg({ order: p, width: 40, height: 52, pad: 2 });
  if (k) sections.set(k, svg);
  return svg;
}

function LogRow({ row, you }: { row: Row; you: boolean }) {
  const drawing = row.profile ? section(kitProfile(row.profile), `${row.username}:${row.score}`) : '';
  return (
    <li className={`row${you ? ' is-you' : ''}`}>
      <span className="row__rank">{row.rank}</span>
      <span className="row__piece" dangerouslySetInnerHTML={html(drawing)} />
      <span className="row__name">{you ? 'You' : `u/${row.username}`}</span>
      <span className="row__fit">{fitPct(row.matchPm)}</span>
      <span className="row__time">{row.timeTicks !== undefined ? clock(row.timeTicks) : ''}</span>
    </li>
  );
}
