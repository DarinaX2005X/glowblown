// Local previews of the shelf and the day's log on made-up records, for checking every state at
// every width without playing first (development only; not part of the Reddit build).
//   /result/dev.html?screen=board&players=50&me=37    the log with 50 players, you in 37th place
//   /result/dev.html?screen=board&players=0            nobody has blown the order yet
//   /result/dev.html?screen=shelf&weeks=4              four weeks of pieces with missed days
//   /result/dev.html?screen=shelf&weeks=0              a new player's empty shelf
//   &post=challenge|commission   &day=YYYY-MM-DD

import '../index.css';

import { createRoot } from 'react-dom/client';
import { FORMS, type FormKey, type Profile } from '@kit/object/profiles';
import type { LeaderboardResponse, LeaderboardRow, PieceSummary, ShelfResponse } from '../../shared/api';
import { addDays, dayNumber, isDayKey, weekday, type DayKey } from '../../shared/day';
import { generateOrder, type GlassId, type Order, type QuantProfile } from '../../shared/sim';
import { Board } from '../board/Board';
import { Shelf } from '../shelf/Shelf';

const q = new URLSearchParams(location.search);
const day: DayKey = isDayKey(q.get('day')) ? (q.get('day') as DayKey) : '2026-12-16';
const screen = q.get('screen') ?? 'board';
const post = q.get('post') ?? 'daily';

const NAMES = [
  'molten_rival', 'ember_ada', 'cold_kit', 'gaffer_bo', 'punty_pete', 'marver_marta', 'kiln_and_kin', 'annealed_anna', 'blowpipe_bix',
  'jacks_of_all', 'glory_days_glass', 'sea_green_sam', 'cobalt_cass', 'lampwork_lou', 'furnace_fern', 'twisted_cane', 'ruby_struck',
  'opal_otto', 'frit_and_fizz', 'bubble_bea', 'crucible_cory', 'soda_lime_sid', 'cullet_carla', 'mandrel_moe', 'parison_pia',
];

let seed = 7;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** The order's silhouette with a believable miss: a fuller belly, a slightly short neck. */
function attemptOf(target: QuantProfile, miss: number): QuantProfile {
  const a = (rnd() - 0.5) * 2;
  const b = rnd() * 3;
  return {
    len: Math.round(target.len * (1 + (rnd() - 0.6) * miss * 0.5)),
    r: target.r.map((v, i) => Math.max(0, Math.round(v * (1 + miss * (a * Math.sin((i / 63) * Math.PI) + 0.4 * Math.sin(i * 0.3 + b)))))),
    h: target.h.map((v, i) => Math.max(4, Math.round(v * (1 + miss * Math.sin(i * 0.5 + b))))),
  };
}

function quant(p: Profile): QuantProfile {
  const n = 64;
  const r: number[] = [];
  const h: number[] = [];
  for (let i = 0; i < n; i++) {
    const ring = p.rings[Math.round((i / (n - 1)) * (p.rings.length - 1))]!;
    r.push(Math.min(255, Math.round((ring.r / 12) * 255)));
    h.push(Math.min(255, Math.round((Math.min(ring.t, 1.9) / 2) * 255)));
  }
  return { len: Math.min(255, Math.round((p.length / 48) * 255)), r, h };
}

function boardData(order: Order): LeaderboardResponse {
  const players = Number(q.get('players') ?? 50);
  const meRank = Number(q.get('me') ?? Math.min(players, 37));
  const rows: Array<LeaderboardRow & { profile: QuantProfile; timeTicks: number }> = [];
  for (let i = 0; i < players; i++) {
    const matchPm = Math.round(985 - i * (480 / Math.max(players, 8)) - rnd() * 6);
    rows.push({
      rank: i + 1,
      username: i + 1 === meRank ? 'local_gaffer' : NAMES[i % NAMES.length]! + (i >= NAMES.length ? `_${i}` : ''),
      score: 380000 - i * 900,
      stars: matchPm >= 900 ? 3 : 2,
      matchPm,
      outcome: 'intact',
      profile: attemptOf(order.target, (1000 - matchPm) / 900),
      timeTicks: Math.round(order.par.timeTicks * (0.8 + rnd() * 1.4)),
    });
  }
  const me = rows.find((r) => r.rank === meRank) ?? null;
  return { ok: true, scope: post === 'commission' ? 'post' : 'day', day, top: rows.slice(0, 10), me, players };
}

function shelfData(): ShelfResponse {
  const weeks = Number(q.get('weeks') ?? 4);
  const start = addDays(day, -weekday(day));
  const forms: FormKey[] = ['flask', 'bowl', 'longneck', 'gourd', 'cylinder', 'tumbler', 'flask'];
  const glasses: GlassId[] = ['clear', 'ruby', 'cobalt', 'hard', 'opal', 'clear', 'ruby'];
  const pieces: Array<PieceSummary & { glass: GlassId; target: QuantProfile }> = [];
  const lastDay = q.get('today') === 'blown' ? day : addDays(day, -1);
  for (let d = lastDay; d >= addDays(start, -7 * (weeks - 1)) && weeks > 0; d = addDays(d, -1)) {
    if (dayNumber(d) < 1) break;
    const wd = weekday(d);
    if ((dayNumber(d) * 7) % 5 === 1) continue; // a missed day now and then
    const target = quant(FORMS[forms[wd]!]());
    const miss = 0.04 + rnd() * 0.22;
    const outcome = rnd() < 0.12 ? 'cracked' : 'intact';
    pieces.push({
      day: d,
      dayNumber: dayNumber(d),
      shape: 'flask',
      title: ['Round flask', 'Open bowl', 'Long-neck flask', 'Double gourd', 'Tall cylinder', 'Tumbler', 'Capped bauble'][wd]!,
      outcome,
      stars: outcome === 'intact' ? 2 : 0,
      score: 300000,
      matchPm: Math.round(1000 - miss * 900),
      wallPm: 800,
      timeTicks: 900 + Math.round(rnd() * 1800),
      reheats: 1,
      profile: attemptOf(target, miss),
      at: 0,
      glass: glasses[wd]!,
      target,
    });
  }
  const byDay = new Map(pieces.map((p) => [p.day, p]));
  const slots = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    return {
      day: d,
      weekday: i,
      dayNumber: dayNumber(d),
      technique: 'breath' as const,
      isToday: d === day,
      isFuture: d > day,
      closed: false,
      piece: byDay.get(d) ?? null,
    };
  });
  const filled = slots.filter((s) => s.piece).length;
  return { ok: true, pieces, week: { weekStart: start, slots, filled, complete: filled === 7, whole: filled } };
}

const order = generateOrder(day);
if (post === 'commission') Object.assign(order, { kind: 'commission', author: 'molten_rival' });
const root = createRoot(document.getElementById('root')!);
const close = () => undefined;
root.render(
  <main className="expanded wk scene-host">
    {screen === 'shelf' ? (
      <Shelf today={order} streak={Number(q.get('streak') ?? 4)} onClose={close} data={shelfData()} />
    ) : (
      <Board order={order} postKind={post} username="local_gaffer" onClose={close} data={boardData(order)} />
    )}
  </main>
);
