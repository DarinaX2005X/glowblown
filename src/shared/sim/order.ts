// Order of the day. PLACEHOLDER programs: the real generator comes with the prototype.
//
// Approach kept by the real generator: inverse generation. The seed of the day picks a shape
// family, a glass and a master program (a short sequence of techniques with parameters). The
// master program is played on the same simulation; its piece becomes the target silhouette and
// its result becomes par. An order whose master piece does not survive or is degenerate is
// rejected and the next candidate seed is tried. So every order is solvable by construction and
// costs a handful of replays, not a search.

import { dayNumber, weekday, type DayKey } from '../day';
import { runLog } from './kernel';
import { hashString, pick, rng } from './rng';
import {
  FIELD_INDEX,
  SIM_VERSION,
  TICK_HZ,
  type Condition,
  type Field,
  type GestureLog,
  type GlassId,
  type Order,
  type ShapeId,
} from './types';

const SALT = 'gaffer-orders-v1';
const MAX_CANDIDATES = 12;

const TITLES: Record<ShapeId, string> = {
  sphere: 'Round bubble',
  bowl: 'Wide bowl',
  flask: 'Flask',
  longneck: 'Long-neck flask',
  gourd: 'Double gourd',
  cylinder: 'Cylinder vase',
  plate: 'Spun plate',
  goblet: 'Goblet',
};

/** Shapes allowed per weekday, Monday first: simple early in the week, two techniques at the weekend. */
const WEEK: readonly (readonly ShapeId[])[] = [
  ['sphere', 'bowl'],
  ['sphere', 'flask', 'bowl'],
  ['flask', 'cylinder'],
  ['flask', 'longneck', 'cylinder'],
  ['longneck', 'gourd', 'plate'],
  ['gourd', 'plate', 'goblet'],
  ['gourd', 'goblet', 'longneck'],
];

type Change = [tick: number, field: number, value: number];

function masterProgram(shape: ShapeId, next: () => number): { ev: number[]; endTick: number } {
  const changes: Change[] = [];
  let t = 0;
  const at = (dt: number, field: Field, value: number) => {
    t += dt;
    changes.push([t, FIELD_INDEX[field], value]);
  };
  const hold = (field: Field, value: number, ticks: number, off: number) => {
    at(0, field, value);
    at(ticks, field, off);
  };
  at(1, 'roll', 1);
  at(0, 'flick', 120);
  const k = 0.8 + next() * 0.4;
  const blow = (ticks: number) => hold('blow', 255, Math.round(ticks * k), 0);
  switch (shape) {
    case 'sphere':
      blow(150);
      break;
    case 'bowl':
      blow(120);
      at(10, 'tilt', -40);
      blow(60);
      break;
    case 'flask':
      blow(140);
      hold('jacks', 150, Math.round(40 * k), -1);
      break;
    case 'longneck':
      at(1, 'tilt', 70);
      blow(120);
      hold('jacks', 180, Math.round(60 * k), -1);
      break;
    case 'gourd':
      blow(110);
      hold('jacks', 330, Math.round(50 * k), -1);
      hold('furnace', 1, 90, 0);
      blow(60);
      break;
    case 'cylinder':
      blow(130);
      at(5, 'marver', 1);
      at(120, 'marver', 0);
      break;
    case 'plate':
      blow(80);
      at(5, 'flick', 255);
      at(20, 'flick', 255);
      at(40, 'tilt', -90);
      break;
    case 'goblet':
      blow(120);
      hold('jacks', 120, 40, -1);
      hold('furnace', 1, 60, 0);
      hold('jacks', 420, 40, -1);
      break;
  }
  at(30, 'done', 1);
  // Stable sort keeps same-tick changes in program order.
  changes.sort((a, b) => a[0] - b[0]);
  return { ev: changes.flat(), endTick: t + 2 * TICK_HZ };
}

function conditionsFor(difficulty: number, next: () => number): Condition[] {
  const out: Condition[] = [];
  if (difficulty >= 3) out.push({ kind: 'maxReheats', n: 1 + Math.floor(next() * 2) });
  if (difficulty >= 4 && next() < 0.5) out.push({ kind: 'mustStand' });
  if (difficulty >= 5) out.push({ kind: 'maxTime', ticks: 90 * TICK_HZ });
  return out;
}

export function generateOrder(day: DayKey): Order {
  const seed = hashString(`${SALT}:${day}`);
  const wd = weekday(day);
  const difficulty = 1 + Math.floor((wd * 4) / 6);
  // The last candidate is the always-solvable fallback (a plain bubble), so no day is ever empty.
  for (let c = 0; c <= MAX_CANDIDATES; c++) {
    const next = rng(seed + c * 7919);
    const fallback = c === MAX_CANDIDATES;
    const shape = fallback ? 'sphere' : pick<ShapeId>(next, WEEK[wd] ?? WEEK[0] ?? []);
    const glass = fallback ? 'soft' : pick<GlassId>(next, difficulty >= 4 ? ['hard', 'soft'] : ['soft']);
    const program = masterProgram(shape, next);
    const conditions = fallback ? [] : conditionsFor(difficulty, next);
    const master: GestureLog = { v: SIM_VERSION, day, ev: program.ev, endTick: program.endTick };
    const { state, result } = runLog({ glass, conditions, target: { r: [], h: [] } }, master);
    if (state.outcome !== 'intact' || !result.conditions.every(Boolean)) continue;
    const order: Order = {
      v: SIM_VERSION,
      day,
      dayNumber: dayNumber(day),
      seed,
      shape,
      glass,
      difficulty,
      title: TITLES[shape],
      target: result.profile,
      conditions,
      par: { score: 0, timeTicks: 0, reheats: 0, matchPm: 0 },
      master,
    };
    const par = runLog(order, master).result;
    order.par = { score: par.score, timeTicks: par.timeTicks, reheats: par.reheats, matchPm: par.matchPm };
    return order;
  }
  throw new Error(`No solvable order for ${day}`);
}
