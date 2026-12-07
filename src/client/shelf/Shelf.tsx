// The player's shelf: a wall of the shop under the window, a plank for every week, each day's best
// piece standing in its place in real glass from its profile. Moonlight from the window passes
// through the pieces and leaves their colour on the wall; a full week of seven lights the plank.
// A missed day leaves only a ring; today's place holds the ghost of today's order until a piece
// stands there. The chosen piece is lit, and its returned order opens beside it.
// The room grows: every new week adds a plank on top.

import '@kit/surfaces.css';
import '../result/room.css';
import './shelf.css';

import { useEffect, useMemo, useRef, useState } from 'react';
import { targetSvg, drawingSvg } from '@kit/object/drawing';
import { glassSvg } from '@kit/object/glass';
import { GLASS } from '@kit/object/profiles';
import type { PieceSummary as BasePiece, ShelfResponse, WeekSlot } from '../../shared/api';
import { addDays, dayNumber, todayKey, weekday, type DayKey } from '../../shared/day';
import { GLASS_INFO, type GlassId, type Order, type QuantProfile } from '../../shared/sim';
import { api, isError } from '../lib/api';
import { icon, shopMark } from '../game/hud/kit';
import { boxAt, commonScale, glassKey, html, kitProfile, layerKeys, REMARK, shortDate, weekdayDate, WEEKDAY_LETTER } from '../result/format';

type Props = {
  /** The order the player just blew: its ghost stands in today's place until a piece does. */
  today: Order | null;
  streak?: number;
  onClose(): void;
  /** Data given directly (previews); otherwise the shelf asks the server. */
  data?: ShelfResponse | null;
};

/** Newer records also keep the sort of glass and the order's silhouette of that day. */
type PieceSummary = BasePiece & { glass?: GlassId; target?: QuantProfile };
type Slot = { day: DayKey; weekday: number; piece: PieceSummary | null; state: 'done' | 'today' | 'missed' | 'future' | 'none'; target?: QuantProfile };
type Week = { start: DayKey; label: string; slots: Slot[]; complete: boolean };

export function Shelf({ today, streak = 0, onClose, data }: Props) {
  const [shelf, setShelf] = useState<ShelfResponse | null>(data ?? null);
  const [failed, setFailed] = useState<string | null>(null);
  const [chosen, setChosen] = useState<DayKey | null>(null);
  const [wide, setWide] = useState(() => innerWidth >= 900);

  const request = () =>
    api.shelf().then((r) => {
      if (isError(r)) setFailed(r.error.message);
      else setShelf(r);
    });
  const load = () => {
    setFailed(null);
    void request();
  };
  useEffect(() => {
    if (!data) void request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onResize = () => setWide(innerWidth >= 900);
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);

  // the piece just blown carries its order's glass and silhouette even where the record does not
  const known = useMemo<ShelfResponse | null>(() => {
    if (!shelf || !today) return shelf;
    const fill = (p: PieceSummary): PieceSummary => (p.day === today.day ? { glass: today.glass, target: today.target, ...p } : p);
    return { ...shelf, pieces: shelf.pieces.map(fill), week: { ...shelf.week, slots: shelf.week.slots.map((s) => (s.piece ? { ...s, piece: fill(s.piece) } : s)) } };
  }, [shelf, today]);
  const weeks = useMemo(() => (known ? buildWeeks(known, today) : null), [known, today]);
  const pieces = known?.pieces ?? [];
  const selected = pieces.find((p) => p.day === chosen) ?? pieces.find((p) => p.day === today?.day) ?? pieces[0] ?? null;
  // every piece on the wall at one scale, so their real sizes compare
  const scale = useMemo(() => {
    const all = (shelf?.pieces ?? []).map((p) => kitProfile(p.profile));
    if (today) all.push(kitProfile(today.target));
    return all.length ? commonScale(all, wide ? 104 : 44, wide ? 136 : 66, 3) : 1;
  }, [shelf, today, wide]);

  const room = useRef<HTMLDivElement>(null);
  useEffect(() => room.current?.focus({ preventScroll: true }), []);

  return (
    <div ref={room} tabIndex={-1} className="af-room screen screen--shelf" role="dialog" aria-modal="true" aria-labelledby="shelf-title" onKeyDown={layerKeys(onClose)}>
      <div className="shelf__wall" aria-hidden="true" />
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label="Back to your piece" onClick={onClose} dangerouslySetInnerHTML={html(icon.back())} />
        <h1 id="shelf-title" className="topbar__title">
          Your shelf
        </h1>
      </header>

      {selected && <Detail piece={selected} wide={wide} today={today} />}

      <section className="shelf__planks af-planks" aria-label="Your pieces by week" aria-busy={!weeks || undefined}>
        <div className="af-window" aria-hidden="true" />
        {failed && (
          <div className="paper order order--bare af-room__note" style={{ ['--tilt' as string]: '-0.8deg' }} role="alert">
            <p className="t-label">{failed}</p>
            <button type="button" className="btn btn--quiet" onClick={load}>
              <span>Try again</span>
            </button>
          </div>
        )}
        {!weeks && !failed && <Plank week={emptyWeek(today)} wide={wide} scale={scale} skeleton streak={0} />}
        {weeks?.map((w, i) => (
          <Plank key={w.start} week={w} wide={wide} scale={scale} streak={i === 0 ? streak : 0} selected={selected?.day ?? null} onPick={setChosen} />
        ))}
        {weeks && pieces.length === 0 && (
          <p className="af-room__empty">
            <span className="tag" style={{ ['--r' as string]: '-1.5deg' }}>
              Every day’s piece stands here
            </span>
          </p>
        )}
      </section>
    </div>
  );
}

type PlankProps = { week: Week; wide: boolean; scale: number; streak: number; selected?: DayKey | null; skeleton?: boolean; onPick?(d: DayKey): void };

function Plank({ week, wide, scale, streak, selected = null, skeleton = false, onPick }: PlankProps) {
  return (
    <div className={`plank af-plank${week.complete ? ' is-complete' : ''}${skeleton ? ' is-skeleton' : ''}`}>
      <div className="af-plank__head">
        <span className="tag tag--s plank__head" style={{ ['--r' as string]: week.label === 'This week' ? '-2deg' : '1.5deg' }}>
          {week.label}
        </span>
        {streak > 1 && (
          <span className="tag tag--s af-plank__streak" style={{ ['--r' as string]: '2.5deg' }}>
            {streak} days running
          </span>
        )}
      </div>
      <ol className="plank__row">
        {week.slots.map((s) => {
          const letter = WEEKDAY_LETTER[s.weekday];
          if (s.state === 'done' && s.piece) {
            const p = s.piece;
            const on = selected === s.day;
            const tint = GLASS[glassKey(p.glass)].tint;
            return (
              <li key={s.day} style={{ ['--tint' as string]: tint }}>
                <button
                  type="button"
                  className={`plank__slot af-slot${on ? ' is-selected' : ''}`}
                  aria-pressed={on}
                  aria-label={`${weekdayDate(s.day, s.weekday)}: ${p.title}, ${Math.round(p.matchPm / 10)}%${p.outcome === 'intact' ? '' : `, ${p.outcome}`}`}
                  onClick={() => onPick?.(s.day)}
                  dangerouslySetInnerHTML={html(shelfPiece(p, scale, wide))}
                />
                <small aria-hidden="true">{letter}</small>
              </li>
            );
          }
          if (s.state === 'today') {
            return (
              <li key={s.day}>
                <span className="plank__slot is-today" aria-label="Today, not blown yet" dangerouslySetInnerHTML={html(todayGhost(s, scale))} />
                <small aria-hidden="true">{letter}</small>
              </li>
            );
          }
          return (
            <li key={s.day}>
              <span className={`plank__slot is-${s.state === 'none' ? 'future' : s.state}`} aria-label={s.state === 'missed' ? `${weekdayDate(s.day, s.weekday)}: missed` : 'Still to come'} />
              <small aria-hidden="true">{letter}</small>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Drawn pieces by day, size and scale: picking another piece redraws nothing on the wall. */
const drawn = new Map<string, string>();

function shelfPiece(p: PieceSummary, scale: number, wide: boolean): string {
  const key = `${p.day}:${p.score}:${p.matchPm}:${scale.toFixed(3)}:${wide}`;
  let svg = drawn.get(key);
  if (!svg) {
    const profile = kitProfile(p.profile);
    svg = glassSvg({
      profile,
      id: `sh-${p.day}`,
      glass: glassKey(p.glass),
      ...boxAt(profile, scale, 3),
      shelf: true,
      pad: 3,
      thumb: !wide,
      cracked: p.outcome === 'cracked' || p.outcome === 'shattered',
    });
    drawn.set(key, svg);
  }
  return svg;
}

function todayGhost(s: Slot, scale: number): string {
  if (!s.target) return '';
  const key = `ghost:${s.day}:${scale.toFixed(3)}`;
  let g = drawn.get(key);
  if (!g) {
    const profile = kitProfile(s.target);
    g = targetSvg({ order: profile, ...boxAt(profile, scale, 3), pad: 3 });
    drawn.set(key, g);
  }
  return g;
}

function Detail({ piece, wide, today }: { piece: PieceSummary; wide: boolean; today: Order | null }) {
  const profile = kitProfile(piece.profile);
  const target = piece.target ?? (today && today.day === piece.day ? today.target : null);
  const g = GLASS_INFO[piece.glass ?? 'clear'];
  const lit = glassSvg({
    profile,
    id: `sel-${piece.day}`,
    glass: glassKey(piece.glass),
    width: wide ? 240 : 128,
    height: wide ? 300 : 168,
    shelf: true,
    pad: 12,
    label: `${piece.title}, blown ${shortDate(piece.day)}`,
    cracked: piece.outcome === 'cracked' || piece.outcome === 'shattered',
  });
  const drawing = drawingSvg(
    target
      ? { order: kitProfile(target), yours: profile, width: 56, height: 72, pad: 2, label: 'Your piece on the left half, the order on the right' }
      : { order: profile, width: 56, height: 72, pad: 2, label: 'Your piece in half section' }
  );
  return (
    <section className="shelf__detail af-detail" aria-live="polite" style={{ ['--tint' as string]: GLASS[glassKey(piece.glass)].tint }}>
      <div className="shelf__lit af-detail__lit" dangerouslySetInnerHTML={html(lit)} />
      <div className="shelf__card">
        <article className="paper order" style={{ ['--tilt' as string]: '-0.8deg' }}>
          <span className="tape tape--top" aria-hidden="true" />
          <div className="order__head">
            <span className="order__shop">
              <i dangerouslySetInnerHTML={html(shopMark())} />
              Glowblown hot shop
            </span>
            {piece.dayNumber > 0 && <span className="order__no">No. {piece.dayNumber}</span>}
          </div>
          <div className="wk-rsheet__top">
            <figure className="order__drawing" dangerouslySetInnerHTML={html(drawing)} />
            <div className="wk-rsheet__marks">
              <h2 className="remark">{piece.title}</h2>
              <div className="mark">
                <span className="mark__value af-detail__fit">
                  {Math.round(piece.matchPm / 10)}
                  <small>%</small>
                </span>
                {piece.outcome !== 'intact' && <span className="mark__caption">{REMARK[piece.outcome]}</span>}
              </div>
            </div>
          </div>
          <dl className="tblock" style={{ ['--cols' as string]: 2 }}>
            <div>
              <dt>Glass</dt>
              <dd>{g.name}</dd>
            </div>
            <div>
              <dt>Blown</dt>
              <dd>{weekdayDate(piece.day, weekday(piece.day))}</dd>
            </div>
          </dl>
        </article>
      </div>
    </section>
  );
}

// ---- weeks from the server's records -------------------------------------------------------

const weekStart = (day: DayKey) => addDays(day, -weekday(day));

function label(start: DayKey, current: DayKey): string {
  if (start === current) return 'This week';
  if (start === addDays(current, -7)) return 'Last week';
  return `${shortDate(start)} to ${shortDate(addDays(start, 6))}`;
}

function buildWeeks(shelf: ShelfResponse, today: Order | null): Week[] {
  const current = shelf.week.weekStart;
  const todayDay = shelf.week.slots.find((s) => s.isToday)?.day ?? todayKey();
  const byDay = new Map(shelf.pieces.map((p) => [p.day, p] as const));
  const weeks: Week[] = [
    {
      start: current,
      label: 'This week',
      complete: shelf.week.complete,
      slots: shelf.week.slots.map((s) => fromServer(s, byDay.get(s.day) ?? s.piece, today)),
    },
  ];
  const older = [...new Set(shelf.pieces.map((p) => weekStart(p.day)))].filter((s) => s < current).sort().reverse();
  for (const start of older) {
    const slots: Slot[] = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, i);
      const piece = byDay.get(day) ?? null;
      return { day, weekday: i, piece, state: piece ? 'done' : day < todayDay && dayNumber(day) >= 1 ? 'missed' : 'none' };
    });
    weeks.push({ start, label: label(start, current), slots, complete: slots.every((s) => s.piece) });
  }
  return weeks;
}

function fromServer(s: WeekSlot, piece: PieceSummary | null, today: Order | null): Slot {
  if (piece) return { day: s.day, weekday: s.weekday, piece, state: 'done' };
  if (s.isToday) return { day: s.day, weekday: s.weekday, piece: null, state: 'today', ...(today && today.day === s.day ? { target: today.target } : {}) };
  if (s.isFuture) return { day: s.day, weekday: s.weekday, piece: null, state: 'future' };
  return { day: s.day, weekday: s.weekday, piece: null, state: s.dayNumber >= 1 ? 'missed' : 'none' };
}

function emptyWeek(today: Order | null): Week {
  const now = today?.day ?? todayKey();
  const start = weekStart(now);
  return {
    start,
    label: 'This week',
    complete: false,
    slots: Array.from({ length: 7 }, (_, i) => ({ day: addDays(start, i), weekday: i, piece: null, state: 'none' as const })),
  };
}
