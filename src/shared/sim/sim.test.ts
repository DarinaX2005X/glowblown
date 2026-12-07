import { describe, expect, it } from 'vitest';
import { addDays } from '../day';
import {
  createSession,
  decodeLog,
  decodeProfile,
  encodeProfile,
  FIELD_INDEX,
  FIELDS,
  generateOrder,
  GestureLogError,
  MAX_EVENTS,
  MAX_TICKS,
  replay,
  SIM_VERSION,
  type GestureLog,
} from './index';
import { exp, log, sin, cos } from './detmath';

// Golden values pin the physics. Any change to the model, constants or generator changes them:
// that is intended to be loud. When the change is deliberate, bump SIM_VERSION if logs recorded
// before it must stop counting, and paste the new values printed by the failing assertion.
const GOLDEN_DAY = '2026-12-12';
const GOLDEN = { hash: 'c4fa7d48', score: 368523, shape: 'gourd' };

/** The longest, busiest attempt the server accepts: furnace on, spinning, jacks sweeping the piece. */
function stressLog(day: string): GestureLog {
  const ev: number[] = [0, FIELD_INDEX.furnace, 1, 0, FIELD_INDEX.roll, 1];
  for (let t = 1; ev.length < MAX_EVENTS * 3 && t < MAX_TICKS; t += 4) {
    if (t % 32 === 1) ev.push(t, FIELD_INDEX.flick, 40);
    else ev.push(t, FIELD_INDEX.jacks, t % 8 === 1 ? -1 : (t * 7) % 600);
  }
  return { v: SIM_VERSION, day, ev, endTick: MAX_TICKS };
}

describe('deterministic math', () => {
  it('stays close to the native functions', () => {
    for (let x = -20; x <= 20; x += 0.37) {
      expect(Math.abs(exp(x) / Math.exp(x) - 1)).toBeLessThan(1e-13);
      expect(Math.abs(sin(x) - Math.sin(x))).toBeLessThan(1e-13);
      expect(Math.abs(cos(x) - Math.cos(x))).toBeLessThan(1e-13);
      if (x > 0) expect(Math.abs(log(x) - Math.log(x))).toBeLessThan(1e-13);
    }
  });
});

describe('order of the day', () => {
  it('is the same for the same day and differs between days', () => {
    const a = generateOrder(GOLDEN_DAY);
    const b = generateOrder(GOLDEN_DAY);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const week = Array.from({ length: 7 }, (_, i) => generateOrder(addDays(GOLDEN_DAY, i)));
    const distinct = new Set(week.map((o) => `${o.shape}:${o.glass}:${o.target.r.join(',')}`));
    expect(distinct.size).toBe(7);
  });

  it('is solvable for a month ahead: the master log is valid and reproduces par', () => {
    for (let i = 0; i < 30; i++) {
      const order = generateOrder(addDays(GOLDEN_DAY, i));
      const res = replay(order, decodeLog(JSON.parse(JSON.stringify(order.master))));
      expect(res.outcome).toBe('intact');
      expect(res.score).toBe(order.par.score);
      expect(res.stars).toBeGreaterThanOrEqual(2);
    }
  });

  it('matches the golden replay', () => {
    const order = generateOrder(GOLDEN_DAY);
    const res = replay(order, order.master);
    expect({ hash: res.hash, score: res.score, shape: order.shape }).toEqual(GOLDEN);
  });
});

describe('live session and server replay', () => {
  it('give bit-identical results for the same inputs', () => {
    const order = generateOrder(GOLDEN_DAY);
    const session = createSession(order);
    const ev = order.master.ev;
    let k = 0;
    while (!session.done() && session.state.tick < MAX_TICKS) {
      while (k < ev.length && ev[k]! <= session.state.tick) {
        session.set(FIELDS[ev[k + 1]!]!, ev[k + 2]!);
        k += 3;
      }
      session.step();
    }
    const live = session.result();
    const server = replay(order, decodeLog(JSON.parse(JSON.stringify(session.log()))));
    expect(server.hash).toBe(live.hash);
    expect(server.score).toBe(live.score);
  });
});

describe('gesture log validation', () => {
  const order = generateOrder(GOLDEN_DAY);
  it('rejects malformed and foreign logs', () => {
    const m = order.master;
    expect(() => decodeLog(null)).toThrow(GestureLogError);
    expect(() => decodeLog({ ...m, ev: [5, 99, 0] })).toThrow(GestureLogError);
    expect(() => decodeLog({ ...m, ev: [5, FIELD_INDEX.blow, 256] })).toThrow(GestureLogError);
    expect(() => decodeLog({ ...m, ev: [5, FIELD_INDEX.blow, 1.5] })).toThrow(GestureLogError);
    expect(() => decodeLog({ ...m, ev: [9, 0, 0, 3, 0, 0] })).toThrow(GestureLogError);
    expect(() => decodeLog({ ...m, ev: [1, 0] })).toThrow(GestureLogError);
    expect(() => decodeLog({ ...m, endTick: MAX_TICKS + 1 })).toThrow(GestureLogError);
    expect(() => replay(order, { ...m, day: '2026-12-13' })).toThrow(GestureLogError);
    expect(() => replay(order, { ...m, v: SIM_VERSION + 1 })).toThrow(GestureLogError);
  });

  it('round-trips the profile through post data encoding', () => {
    const encoded = encodeProfile(order.target);
    expect(encoded.length).toBeLessThanOrEqual(172);
    expect(decodeProfile(encoded)).toEqual(order.target);
    expect(decodeProfile('nope')).toBeNull();
  });
});

describe('server replay budget', () => {
  it('replays the longest allowed attempt well inside the 30 s request limit', () => {
    const order = generateOrder(GOLDEN_DAY);
    const log = stressLog(GOLDEN_DAY);
    const started = performance.now();
    const res = replay(order, decodeLog(log));
    const ms = performance.now() - started;
    console.log(`[budget] replay of ${res.timeTicks} ticks, ${log.ev.length / 3} changes: ${ms.toFixed(0)} ms`);
    expect(res.timeTicks).toBe(MAX_TICKS);
    // 30 s platform limit; 3 s here leaves 10x for a slower serverless CPU and Redis round-trips.
    expect(ms).toBeLessThan(3000);
  });
});
