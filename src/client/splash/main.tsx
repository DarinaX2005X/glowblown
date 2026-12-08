// Inline view in the feed: one shot of the hot shop. Light by rule: React, a baked frame of the 3D
// workshop, one small raw-WebGL shader for the glass, no three.js, no audio. The first paint comes
// from the post data alone; /api/preview adds who has blown it and your own piece after.
// Tap only: the stub (or anywhere on the post) opens the workshop; the feed keeps its scroll.

import '../index.css';
import '@kit/surfaces.css';
import './splash.css';

import { StrictMode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import type { LeaderboardResponse, PostData, PreviewResponse } from '../../shared/api';
import { dayNumber } from '../../shared/day';
import { parsePostData, readExtras, type DailyExtras, type PostNote } from '../../shared/postdata';
import { decodeProfile } from '../../shared/sim/codec';
import { GLASS_INFO, type Outcome, type Technique } from '../../shared/sim/types';
import { api, isError } from '../lib/api';
import { familyOf, layout, shopBackdrop, type Layout, type Mode, type Rect } from './layout';
import { fromQuant, gather, maxRadius, toKit, type Shape } from './profile';
import { Scene } from './Scene';
import { Drawing, Letterhead, Paper, Signs, Stub, Tag, Tape } from './Sheet';
import type { Loop } from './timeline';

// The backdrop is the largest thing on the first paint: ask for it before React mounts. The
// web view is the post, so the window's shape already says which frame the post will use.
if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > 0) {
  const early = new Image();
  early.decoding = 'async';
  early.src = shopBackdrop(familyOf(window.innerWidth, window.innerHeight));
}

const pct = (pm: number) => Math.round(pm / 10);
const article = (s: string) => (/^[aeiou]/i.test(s) ? 'an' : 'a');

/** The technique the day is about, circled on the order. */
const THEME_TECH: Partial<Record<string, Technique>> = { breath: 'breath', fire: 'fire', jacks: 'jacks', gravity: 'tilt', spin: 'spin' };

function signsOf(extras: DailyExtras): Array<{ t: Technique; isNew: boolean }> {
  const list = extras.techniques ?? (extras.theme && THEME_TECH[extras.theme] ? [THEME_TECH[extras.theme] as Technique] : []);
  const today = extras.theme ? THEME_TECH[extras.theme] : undefined;
  // the day's technique first; the everyday breath and spin follow only when there is room
  const sorted = [...list].sort((a, b) => Number(b === today) - Number(a === today));
  return sorted.slice(0, 3).map((t) => ({ t, isNew: t === today }));
}

/**
 * The order's name in the hand as large as its longest word allows, never broken inside a word.
 * On a narrow post it keeps to one line when that still reads large: the paper stays low and
 * leaves Sal and the drop the upper half.
 */
function nameSize(title: string, width: number, oneLine: boolean): number {
  const longest = Math.max(4, ...title.split(/[\s-]+/).map((w) => w.length));
  const px = Math.max(22, Math.min(40, Math.floor(width / (longest * 0.6) / 2) * 2));
  if (!oneLine) return px;
  const line = Math.floor(width / (title.length * 0.66) / 2) * 2;
  return line >= 24 ? Math.min(px, line) : px;
}

function fitCaption(outcome: Outcome): string {
  if (outcome === 'intact') return 'fit to the order';
  if (outcome === 'cracked' || outcome === 'shattered') return 'fit before it cracked';
  return 'fit before it broke';
}

function countLine(players: number | null, isToday: boolean): string | null {
  if (players === null) return null;
  if (players === 0) return isToday ? 'Nobody yet today' : 'Nobody that day';
  if (!isToday) return `${players} blew it that day`;
  return `${players} ${players === 1 ? 'glassblower' : 'glassblowers'} today`;
}

function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

function expand(e: React.MouseEvent) {
  requestExpandedMode(e.nativeEvent, 'game');
}

type View = {
  mode: Mode;
  loop: Loop;
  piece: Shape;
};

function Splash() {
  const post = useMemo(() => parsePostData(context?.postData), []);
  const extras = useMemo(() => readExtras(post), [post]);
  const host = useRef<HTMLElement>(null);
  const size = useSize(host);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  // the order's paper as laid out (its height with the tape above it): the scene is placed over it
  const [paperH, setPaperH] = useState<number | null>(null);

  useEffect(() => {
    if (!post) return;
    let alive = true;
    void api.preview().then((r) => {
      if (!alive || isError(r)) return;
      setPreview(r);
      if (r.me.best && post.kind !== 'challenge') {
        void api.leaderboard(post.day, post.kind === 'commission' ? 'post' : undefined).then((b) => {
          if (alive && !isError(b)) setBoard(b);
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [post]);

  const target = useMemo(() => {
    const q = post ? decodeProfile(post.target) : null;
    return q ? fromQuant(q) : null;
  }, [post]);

  const view: View | null = useMemo(() => {
    if (!post || !target) return null;
    if (post.kind === 'challenge') {
      const q = decodeProfile(post.piece);
      return { mode: 'sill', loop: 'challenge', piece: q ? fromQuant(q) : target };
    }
    const best = preview?.me.best;
    if (best) return { mode: 'sill', loop: 'kept', piece: fromQuant(best.profile) };
    return { mode: 'shop', loop: 'order', piece: target };
  }, [post, target, preview]);

  const L: Layout | null = useMemo(() => {
    if (!size || !view || size.w < 10 || size.h < 10) return null;
    const g = gather();
    const pieceSize =
      view.loop === 'order'
        ? { len: Math.max(view.piece.len, g.len), r: Math.max(maxRadius(view.piece), maxRadius(g)) }
        : { len: view.piece.len, r: maxRadius(view.piece) };
    return layout(size.w, size.h, view.mode, pieceSize, paperH ?? undefined);
  }, [size, view, paperH]);

  // measured before the first paint, and again when the paper changes size (the hand font arrives
  // late): if the paper is not as tall as the layout guessed, the scene is placed over the real one
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !L || (L.mode !== 'shop' && !L.across)) return;
    const paper = el.querySelector('.sp-order');
    if (!paper) return;
    const measure = () => {
      const base = el.getBoundingClientRect().top;
      let top = paper.getBoundingClientRect().top;
      const tag = el.querySelector('.sp-count');
      if (tag) top = Math.min(top, tag.getBoundingClientRect().top);
      const need = Math.ceil(L.sheet.y + L.sheet.h - (top - base));
      setPaperH((h) => (h !== null && Math.abs(need - h) <= 2 ? h : need));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(paper);
    return () => ro.disconnect();
  }, [L]);

  if (!post || !target) {
    return (
      <main ref={host} className="inline splash">
        <article className="post sp-post sp-post--empty">
          <div className="paper order order--bare sp-empty">
            <Letterhead />
            <p className="t-body">This post has no order yet. A moderator can post today's order from the subreddit menu.</p>
          </div>
        </article>
      </main>
    );
  }

  const label =
    post.kind === 'challenge'
      ? `Glowblown challenge from u/${post.from.username}: ${post.title}`
      : `Glowblown, order No. ${dayNumber(post.day)}: ${post.title}`;

  return (
    <main ref={host} className="inline splash">
      <article className={`post sp-post${L ? ` sp-post--${L.family} sp-post--${L.mode}` : ''}`} aria-label={label} onClick={expand}>
        {L && view && (
          <>
            <Scene
              key={`${L.w}x${L.h}:${view.loop}`}
              layout={L}
              target={target}
              loop={view.loop}
              piece={view.piece}
              glass={post.glass}
              stripes={view.loop === 'order' ? (extras.stripes ?? null) : null}
            />
            <Papers post={post} extras={extras} L={L} preview={preview} board={board} target={target} piece={view.piece} />
          </>
        )}
      </article>
    </main>
  );
}

type PapersProps = { post: PostData; extras: DailyExtras; L: Layout; preview: PreviewResponse | null; board: LeaderboardResponse | null; target: Shape; piece: Shape };

function Papers({ post, extras, L, preview, board, target, piece }: PapersProps) {
  const order = useMemo(() => toKit(target), [target]);
  const yours = useMemo(() => toKit(piece), [piece]);
  const box = L.sheet;
  const no = dayNumber(post.day);
  const d = L.density;
  const glass = GLASS_INFO[post.glass];
  const glassLine = glass ? `${glass.name}, ${glass.line.toLowerCase()}` : post.glass;
  const drawW = d === 'm' ? 52 : 44;
  const drawH = d === 'm' ? 70 : 58;

  // ---- a challenge from another player: their piece on the sill, their question
  if (post.kind === 'challenge') {
    const ch = preview?.challenge ?? null;
    const best = preview?.me.best ?? null;
    const answered = ch !== null && ch.mine !== null && best !== null;
    const theirs = decodeProfile(post.piece);
    const theirsKit = theirs ? toKit(fromQuant(theirs)) : order;
    return (
      <Paper box={box} postH={L.h} tilt={1} tapes={['top']} label={`Challenge from u/${post.from.username}`} cls="sp-order">
        <Letterhead no={no} />
        {answered && best && ch ? (
          <>
            <h2 className="remark">{(ch.mine ?? 0) > ch.score ? 'You blew a better one' : 'Not better yet'}</h2>
            <div className="cpost__pair">
              <figure>
                <Drawing order={order} yours={theirsKit} w={drawW} h={drawH} />
                <figcaption>
                  <Tag text={`u/${post.from.username}`} small r={-2} />
                  <b className="num">{pct(post.matchPm)}%</b>
                </figcaption>
              </figure>
              <figure className="is-you">
                <Drawing order={order} yours={yours} w={drawW} h={drawH} />
                <figcaption>
                  <Tag text="You" small r={1.5} />
                  <b className="num">{pct(best.matchPm)}%</b>
                </figcaption>
              </figure>
            </div>
            <Stub label="Blow again" onPress={expand} />
          </>
        ) : (
          <>
            <p className="cpost__from">
              <Tag text={`u/${post.from.username}`} r={-2.5} />
            </p>
            <h2 className="cpost__ask">Can you blow a better one?</h2>
            {d !== 'xs' && (
              <p className="cpost__score">
                Their {post.title.toLowerCase()}: <span className="num">{pct(post.matchPm)}%</span> {fitCaption(post.outcome)}
              </p>
            )}
            <Stub label={`Blow ${article(post.title)} ${post.title.toLowerCase()}`} onPress={expand} />
          </>
        )}
      </Paper>
    );
  }

  const isToday = preview?.isToday ?? true;
  const by = post.kind === 'commission' ? post.from.username : post.kind === 'daily' ? (post.by ?? null) : null;
  const best = preview?.me.best ?? null;

  // ---- after your piece: the order comes back marked
  if (L.mode === 'sill' && best) {
    const players = board?.players ?? preview?.players ?? null;
    const rank = board?.me?.rank ?? null;
    let standing: string | null = null;
    if (players !== null && rank !== null) {
      const when = isToday ? "today's" : "that day's";
      standing = players <= 1 ? `You are the only one so far ${isToday ? 'today' : 'that day'}` : `Better than ${Math.round(((players - rank) / players) * 100)}% of ${when} ${players} glassblowers`;
    }
    return (
      <Paper box={box} postH={L.h} tilt={-1.2} label={`Your piece for order No. ${no}`} cls="sp-order">
        <Letterhead no={no} />
        <p className="sp-form">{post.title}</p>
        <div className="order__body">
          <div className="mark">
            <span className="mark__value">
              {pct(best.matchPm)}
              <small>%</small>
            </span>
            <span className="mark__caption">{fitCaption(best.outcome)}</span>
          </div>
          {d !== 'xs' && <Drawing order={order} yours={yours} w={drawW} h={drawH} label="Your piece on the left, the order on the right" />}
        </div>
        {standing && d !== 'xs' && <p className="sp-line">{standing}</p>}
        <Stub label="Blow again" onPress={expand} />
      </Paper>
    );
  }

  // ---- the order of the day, taped on the floor of the shop
  const players = post.kind === 'commission' ? (preview?.commission?.players ?? null) : (preview?.players ?? null);
  const count = post.kind === 'commission' ? (players === null ? null : players === 0 ? 'Nobody answered yet' : `${players} answered`) : countLine(players, isToday);
  const note = post.kind === 'daily' ? extras.note : undefined;
  const tall = L.across;
  return (
    <>
      <Paper box={box} postH={L.h} tilt={-1.2} tapes={tall ? (count && d !== 'xs' ? [] : ['top']) : count ? ['tl'] : ['tl', 'tr']} label={`Work order No. ${no}: ${post.title}`} cls="sp-order">
        <Letterhead no={no} />
        {/* how many blew it today, in marker on the tape that holds the order's corner (on a narrow
            post the left one: Sal sits on the bench above the right, the number stays clear) */}
        {count && d !== 'xs' && <Tag text={count} small r={tall ? -4 : 4} cls={`sp-count${tall ? ' sp-count--l' : ''}`} />}
        <div className="order__body">
          <div className="field">
            {/* the smallest paper keeps only the name and the stub */}
            {d !== 'xs' && <span className="field__label">{by ? `Ordered by u/${by}` : 'Form'}</span>}
            <h2 className="order__name" style={{ fontSize: nameSize(post.title, box.w - 24 - (d === 'm' ? drawW + 12 : 0), L.across) }}>
              {post.title}
            </h2>
          </div>
          {d === 'm' && <Drawing order={order} w={drawW} h={drawH} label={`Drawing of the ${post.title.toLowerCase()}`} />}
        </div>
        {d !== 'xs' && (
          <div className="sp-row">
            <div className="field">
              <span className="field__label">Glass</span>
              <span className="field__value">{glassLine}</span>
            </div>
            {d === 'm' && <Signs list={signsOf(extras)} />}
          </div>
        )}
        <Stub label="Start blowing" onPress={expand} />
      </Paper>
      {note && L.note && <Note box={L.note} postH={L.h} note={note} author={by} />}
    </>
  );
}

/** The customer's note, on a slip of their own paper beside Sal. Hidden if it does not fit. */
function Note({ box, postH, note, author }: { box: Rect; postH: number; note: PostNote; author: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(true);
  const text = note.text;
  // a community order is signed by the player who made the piece
  const who = note.by === 'community' && author ? { name: `u/${author}`, role: 'order from the community' } : { name: note.name ?? '', role: note.role ?? '' };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setFits(el.scrollHeight <= box.h + 2);
  }, [box.h, text]);
  return (
    <div ref={ref} className="sp-note" style={{ left: box.x, width: box.w, bottom: postH - box.y - box.h, visibility: fits ? undefined : 'hidden' }}>
      <article className="paper sp-note__paper" style={{ ['--tilt' as string]: '1.4deg' }} aria-label={who.name ? `Note from ${who.name}` : 'Note from the customer'}>
        <Tape pos="top" />
        <p className="sp-note__text">{text}</p>
        {who.name && (
          <p className="sp-note__by">
            <b>{who.name}</b>
            {who.role ? `, ${who.role}` : ''}
          </p>
        )}
      </article>
    </div>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
