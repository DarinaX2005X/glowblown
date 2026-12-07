// The race in a Challenge post (and on a community order, against its author): the rival's recorded
// run plays tick for tick beside the player's own, from the player's first touch. Their piece grows
// on a slip pinned at the top right, under their name on tape; when their run ends the slip says how
// it ended and the fit they got, and the player keeps blowing against that.
// Mounted by the workshop page for the whole visit; it draws nothing on a daily post. It follows the
// workshop by itself (a few looks a second), so it needs nothing from the HUD's snapshots.

import './after.css';

import { useEffect, useRef, useState } from 'react';
import type { Profile } from '@kit/object/profiles';
import type { GhostResponse, InitResponse } from '../../shared/api';
import { createGhost, RING_COUNT, TICK_HZ, type Ghost, type Order, type Session } from '../../shared/sim';
import { drawingSvg } from '../game/hud/kit';
import type { Companion, HudSnap, Mode, Stage } from '../game/loop';
import { api, isError } from '../lib/api';
import { clock, fitPct, kitProfile, REMARK } from './format';

export type RaceWorkshop = {
  setCompanion(c: Companion | null): void;
  /** Where the rival's piece stands on screen (its own pipe beside yours). */
  rivalAnchor?(): { x: number; y: number; r: number } | null;
  readonly current: { session: Session | null; order: Order | null; mode: Mode; stage: Stage };
};

type Props = { workshop: RaceWorkshop | null; init: InitResponse; snap?: HudSnap | null };

/** How often the race looks at the workshop and redraws the rival's glass. */
const LOOK_MS = 200;

type View = { on: boolean; armed: boolean; ended: boolean; sec: number };

export function Race({ workshop, init }: Props) {
  const racing = init.post.kind === 'challenge' || init.post.kind === 'commission';
  const [rival, setRival] = useState<GhostResponse | null>(null);
  const [view, setView] = useState<View>({ on: false, armed: false, ended: false, sec: 0 });
  const drawing = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const shop = useRef(workshop);
  useEffect(() => {
    shop.current = workshop;
  }, [workshop]);

  useEffect(() => {
    if (!racing) return;
    let alive = true;
    void api.ghost().then((g) => {
      if (alive && !isError(g)) setRival(g);
    });
    return () => {
      alive = false;
    };
  }, [racing]);

  useEffect(() => {
    if (!rival) return;
    let run: { session: Session; ghost: Ghost; target: Profile } | null = null;
    const look = () => {
      const ws = shop.current;
      const cur = ws?.current;
      const working = !!cur?.session && !!cur.order && cur.mode === 'order' && (cur.stage === 'play' || cur.stage === 'settling');
      if (ws && cur?.session && cur.order && cur.mode === 'order' && run?.session !== cur.session) {
        // every new piece races a fresh copy of the rival's run (start() clears the old companion)
        try {
          const ghost = createGhost(cur.order, rival.log);
          // a piece restored after a refresh is already under way: bring the rival to the same tick
          while (ghost.state.tick < cur.session.state.tick && !ghost.done()) ghost.step();
          ws.setCompanion(ghost);
          run = { session: cur.session, ghost, target: kitProfile(cur.order.target) };
        } catch {
          run = null;
        }
      }
      const el = drawing.current;
      if (run && el && working) el.innerHTML = drawingSvg({ order: run.target, yours: ghostProfile(run.ghost), width: 46, height: 62, pad: 3 });
      const next: View = {
        on: working && run !== null,
        armed: (cur?.session?.state.tick ?? 0) > 0,
        ended: run?.ghost.done() ?? false,
        sec: Math.floor((run?.ghost.state.tick ?? 0) / TICK_HZ),
      };
      setView((v) => (v.on === next.on && v.armed === next.armed && v.ended === next.ended && v.sec === next.sec ? v : next));
    };
    look();
    const timer = window.setInterval(look, LOOK_MS);
    return () => window.clearInterval(timer);
  }, [rival]);

  // the rival's name rides over their glass in the scene, so the second pipe reads as theirs
  useEffect(() => {
    if (!view.on) return;
    let raf = 0;
    const follow = () => {
      raf = requestAnimationFrame(follow);
      const el = tag.current;
      const a = shop.current?.rivalAnchor?.() ?? null;
      if (!el) return;
      if (!a) {
        el.style.opacity = '0';
        return;
      }
      el.style.opacity = '';
      // on a phone the rival hangs below the player's piece: its name goes under it
      const below = window.innerWidth < window.innerHeight * 0.8;
      el.style.transform = below
        ? `translate(${Math.round(a.x)}px, ${Math.round(a.y + a.r + 8)}px) translate(-50%, 0)`
        : `translate(${Math.round(a.x)}px, ${Math.round(a.y - a.r - 8)}px) translate(-50%, -100%)`;
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, [view.on]);

  if (!racing || !rival || !view.on) return null;
  const name = rival.kind === 'master' ? 'The master' : `u/${rival.username}`;
  const outcome = rival.outcome === 'intact' ? `${fitPct(rival.matchPm)} in ${clock(rival.timeTicks)}` : REMARK[rival.outcome];
  return (
    <>
      <div ref={tag} className="callout af-race__tag" style={{ opacity: 0 }} aria-hidden="true">
        <b>{name}</b>
        <span>{!view.armed ? 'waits for your first touch' : view.ended ? 'done' : 'blowing beside you'}</span>
      </div>
    <aside className="paper af-race" style={{ ['--tilt' as string]: '1.6deg' }} aria-label={`Racing ${name}`}>
      <span className="tape tape--top" aria-hidden="true" />
      <div className="af-race__head">
        <span className="tag tag--s af-race__name" style={{ ['--r' as string]: '-2deg' }}>
          {name}
        </span>
        {/* their clock runs beside yours: the race reads as now, not as a record */}
        <span className={`af-race__clock num${view.ended ? ' is-ended' : ''}`} aria-hidden="true">
          {Math.floor(view.sec / 60)}:{String(view.sec % 60).padStart(2, '0')}
        </span>
      </div>
      <div className="af-race__body">
        <div ref={drawing} className="af-race__drawing" aria-hidden="true" />
        <p className={`af-race__state${view.ended ? ' is-ended' : ''}`} aria-live="polite">
          {!view.armed ? 'Racing you from your first touch' : view.ended ? `Done: ${outcome}` : 'Blowing beside you'}
        </p>
      </div>
    </aside>
    </>
  );
}

/** The rival's glass as the kit draws it, from the replayed run. */
function ghostProfile(g: Ghost): Profile {
  const v = g.view();
  const rings: Profile['rings'] = [];
  for (let i = 0; i < RING_COUNT; i++) rings.push({ y: v.z[i] ?? 0, r: v.r[i] ?? 0, t: Math.max(0.12, v.h[i] ?? 0) });
  let last = rings.length - 1;
  while (last > 4 && (rings[last]?.r ?? 0) < 0.05) last--;
  const kept = rings.slice(0, last + 1);
  return { length: Math.max(0.5, kept[kept.length - 1]?.y ?? 0), rings: kept };
}
