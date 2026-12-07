import { describe, expect, it } from 'vitest';
import { addDays, weekday } from '../day';
import {
  apprenticeOrder,
  commissionOrder,
  createGhost,
  createSession,
  decodeLog,
  decodeProfile,
  encodeProfile,
  FIELD_INDEX,
  FIELDS,
  freeBlowOrder,
  generateOrder,
  GestureLogError,
  MAX_EVENTS,
  MAX_TICKS,
  replay,
  runLog,
  SIM_VERSION,
  type Field,
  type GestureLog,
  type Order,
  type Session,
} from './index';
import { exp, log, sin, cos } from './detmath';
import { stateHash as evaluateHash, totalMass } from './kernel';
import { playProgram, withoutTechnique, type Program } from './master';
import { fallsShort, generateOrderWithProof, isFestive } from './order';
import { twistTurns } from './score';

// Golden values pin the physics. Any change to the model, constants or generator changes them:
// that is intended to be loud. When the change is deliberate, bump SIM_VERSION if logs recorded
// before it must stop counting, and paste the new values printed by the failing assertion.
const GOLDEN_DAY = '2026-12-12';
const GOLDEN = { hash: 'c045a00c', score: 370188, shape: 'longneck' };

/** The longest, busiest attempt the server accepts: every technique, all four minutes. */
function stressLog(day: string): GestureLog {
  // every 10 s: Sal's fire, puffs (then a whisper of breath that keeps the pressure stage busy),
  // jacks, tilt and marver; the pipe keeps turning. The piece survives all four minutes.
  const ev: number[] = [0, FIELD_INDEX.roll, 1];
  for (let t = 1; ev.length < (MAX_EVENTS - 2) * 3 && t < MAX_TICKS; t += 4) {
    const phase = t % 600;
    if (t % 128 === 1) ev.push(t, FIELD_INDEX.flick, 20);
    else if (phase < 140) ev.push(t, FIELD_INDEX.fire, phase < 130 ? 1 : 0);
    else if (phase < 180) ev.push(t, FIELD_INDEX.blow, t < 1200 ? (phase % 16 < 8 && phase < 172 ? 255 : 0) : 1);
    else if (phase < 220) ev.push(t, FIELD_INDEX.jacks, phase < 210 ? 25 + ((t * 7) % 30) : -1);
    else if (phase < 300) ev.push(t, FIELD_INDEX.tilt, phase < 290 ? -40 : 0);
    else if (phase < 340) ev.push(t, FIELD_INDEX.marver, phase < 330 ? 1 : 0);
  }
  return { v: SIM_VERSION, day, ev, endTick: MAX_TICKS };
}

/** Plays a scripted player through a live session (same path as the client). */
type Plan = (t: number, s: Session) => void;
const spin = (s: Session) => {
  if (s.state.omega < 4.5) s.set('flick', 150);
};
function play(order: Order, plan: Plan, secs = 90): Session {
  const s = createSession(order);
  while (!s.done() && s.state.tick < secs * 60) {
    plan(s.state.tick / 60, s);
    s.step();
  }
  return s;
}

function testOrder(over: Partial<Order> = {}): Order {
  return { ...generateOrder(GOLDEN_DAY), ...over };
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

describe('glass model', () => {
  const order = testOrder({ glass: 'clear', forgiving: false });

  it('keeps the glass volume through every technique', () => {
    const s = createSession(order);
    const m0 = totalMass(s.state);
    const log = stressLog(GOLDEN_DAY);
    let k = 0;
    while (!s.done() && s.state.tick < 60 * 40) {
      while (k < log.ev.length && log.ev[k]! <= s.state.tick) {
        s.set(FIELDS[log.ev[k + 1]!]!, log.ev[k + 2]!);
        k += 3;
      }
      s.step();
    }
    expect(Math.abs(totalMass(s.state) / m0 - 1)).toBeLessThan(1e-9);
  });

  // Every failure happens, is reported where it happened, and replays identically.
  const cases: [string, Plan, number, string][] = [
    ['one endless breath bursts the bubble', (_t, s) => (spin(s), s.set('blow', 255)), 30, 'burst'],
    ['no spin: the hot gather slumps off the pipe', (_t, s) => s.set('fire', 1), 40, 'dropped'],
    ['tip down without spin: it falls', (t, s) => (s.set('tilt', 100), s.set('blow', t < 3 ? 255 : 0)), 30, 'dropped'],
    [
      'jaws closed too long pinch the neck off',
      (t, s) => (spin(s), s.set('blow', t < 4 && t % 2 < 0.8 ? 255 : 0), s.set('jacks', t > 4 && t < 14 ? 30 : -1)),
      30,
      'dropped',
    ],
    [
      'Sal on cold glass cracks it (thermal shock)',
      (t, s) => (spin(s), s.set('blow', t < 8 && t % 2 < 0.8 ? 255 : 0), s.set('fire', s.view().minT < 630 ? 1 : 0)),
      90,
      'cracked',
    ],
    [
      'a chilled jack line then blowing leaves an uneven wall that cracks while annealing',
      (t, s) => (
        spin(s),
        s.set('blow', (t < 3 || (t > 6 && t < 8.2)) && t % 2 < 1.4 ? 255 : 0),
        s.set('jacks', t > 3 && t < 6 ? 45 : -1),
        s.set('done', t > 8.5 ? 1 : 0)
      ),
      30,
      'cracked',
    ],
    [
      'even puffs survive annealing',
      (t, s) => (spin(s), s.set('blow', t < 7 && t % 2 < 0.8 ? 255 : 0), s.set('done', t > 7.5 ? 1 : 0)),
      30,
      'intact',
    ],
  ];
  for (const [name, plan, secs, outcome] of cases) {
    it(name, () => {
      const live = play(order, plan, secs);
      expect(live.state.outcome).toBe(outcome);
      const log = live.log();
      const { state } = runLog(order, decodeLog(JSON.parse(JSON.stringify(log))));
      expect(state.outcome).toBe(live.state.outcome);
      expect(state.failAt).toBe(live.state.failAt);
      expect(state.tick).toBe(live.state.tick);
      expect(replay(order, log).hash).toBe(live.result().hash);
    });
  }

  it('reports the failure as an event with the ring', () => {
    const live = play(order, (_t, s) => (spin(s), s.set('blow', 255)), 30);
    const burst = live.drain().find((e) => e.type === 'burst');
    expect(burst?.ring).toBe(live.view().failAt);
    expect(burst!.ring).toBeGreaterThan(0);
  });

  it('a hold breathes harder than a tap: the breath ramps over 0.7 s', () => {
    const s = createSession(order);
    s.set('blow', 255);
    s.step();
    const first = s.view().breath;
    for (let i = 0; i < 45; i++) s.step();
    expect(first).toBeGreaterThan(0.3);
    expect(first).toBeLessThan(0.45);
    expect(s.view().breath).toBe(1);
  });

  it('a flick turns the pipe in its direction and the spin dies down by itself', () => {
    const s = createSession(testOrder({ forgiving: true }));
    s.set('flick', -200);
    s.step();
    expect(s.view().omega).toBeLessThan(-7);
    for (let i = 0; i < 60 * 6; i++) s.step();
    expect(s.view().omega).toBeLessThan(-1);
    for (let i = 0; i < 60 * 14; i++) s.step();
    expect(s.view().omega).toBe(0);
  });

  it('Sal heats the drop in place, burns fuel and counts a reheat per press', () => {
    const s = createSession(order);
    for (let i = 0; i < 60 * 15; i++) {
      spin(s);
      s.set('blow', i < 240 && i % 120 < 50 ? 255 : 0);
      s.step();
    }
    const before = s.view().maxT;
    expect(before).toBeLessThan(1000);
    s.set('fire', 1);
    for (let i = 0; i < 90; i++) {
      spin(s);
      s.step();
    }
    const v = s.view();
    expect(v.maxT).toBeGreaterThan(before + 60);
    expect(v.fuel).toBeLessThan(0.7);
    expect(v.reheats).toBe(1);
    expect(v.length).toBeLessThan(12);
  });

  it('an empty Sal stays out until the player lets go and presses again with fuel back', () => {
    const s = createSession(order);
    s.set('fire', 1);
    for (let i = 0; i < 60 * 5; i++) {
      spin(s);
      s.step();
    }
    expect(s.view().fuel).toBeLessThan(0.1);
    for (let i = 0; i < 60 * 3; i++) {
      spin(s);
      s.step();
    }
    expect(s.view().fire).toBe(0);
    expect(s.view().reheats).toBe(1);
    s.set('fire', 0);
    for (let i = 0; i < 60 * 3; i++) {
      spin(s);
      s.step();
    }
    s.set('fire', 1);
    for (let i = 0; i < 30; i++) s.step();
    expect(s.view().fire).toBeGreaterThan(0);
    expect(s.view().reheats).toBe(2);
  });

  it('cobalt cools faster than clear glass; opal slower', () => {
    const coolTicks = (glass: Order['glass']) =>
      play(testOrder({ glass }), (t, s) => (spin(s), s.set('blow', t < 6 && t % 2 < 0.7 ? 255 : 0)), 300).state.tick;
    expect(coolTicks('cobalt')).toBeLessThan(coolTicks('clear'));
    expect(coolTicks('opal')).toBeGreaterThan(coolTicks('clear'));
  });

  it('gold ruby strikes red only in the fire', () => {
    const ruby = testOrder({ glass: 'ruby' });
    const puffs: Program = [{ do: 'puff', n: 4, on: 0.6, off: 0.8 }];
    const cold = playProgram(ruby, puffs).view();
    const fired = playProgram(ruby, [...puffs, { do: 'fire', t: 2.5 }, { do: 'rest', t: 0.5 }]).view();
    expect(Math.max(...cold.strike)).toBe(0);
    expect(Math.max(...fired.strike)).toBeGreaterThan(0.3);
  });

  it('fast spin opens the piece wider than the usual turning', () => {
    const base: Program = [{ do: 'puff', n: 4, on: 0.7, off: 0.8 }, { do: 'fire', t: 1.5 }];
    const slow = playProgram(order, [...base, { do: 'rest', t: 3 }]).view().maxR;
    const fast = playProgram(order, [...base, { do: 'spin', t: 3, keep: 14 }]).view().maxR;
    expect(fast).toBeGreaterThan(slow * 1.2);
  });
});

describe('coloured stripes', () => {
  const striped = testOrder({ glass: 'clear', stripes: { count: 4, color: 'cobalt' } });
  const draw: Program = [
    { do: 'puff', n: 2, on: 0.75, off: 0.85 },
    { do: 'fire', t: 2 },
    { do: 'tilt', v: 100, t: 3.5, keep: 12 },
  ];

  it('twist where the glass is drawn while it turns, and not without the turning', () => {
    const twisted = playProgram(striped, draw);
    const straight = playProgram(striped, withoutTechnique(draw, 'spin'));
    expect(twistTurns(twisted.state)).toBeGreaterThan(1);
    expect(twistTurns(twisted.state)).toBeGreaterThan(twistTurns(straight.state) * 2);
  });

  it('the twist replays from the gesture log ring by ring', () => {
    const live = playProgram(striped, draw);
    const { state } = runLog(striped, live.log());
    expect(Array.from(state.phi)).toEqual(Array.from(live.state.phi));
    expect(Array.from(live.view().twist).some((p) => p !== 0)).toBe(true);
  });
});

describe('orders of the day', () => {
  it('are the same for the same day and differ between days', () => {
    const a = generateOrder(GOLDEN_DAY);
    const b = generateOrder(GOLDEN_DAY);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const week = Array.from({ length: 7 }, (_, i) => generateOrder(addDays(GOLDEN_DAY, i)));
    expect(new Set(week.map((o) => o.theme)).size).toBe(7);
    expect(new Set(week.map((o) => encodeProfile(o.target))).size).toBe(7);
  });

  it('are solvable for 60 days, and each weekday really needs its technique', () => {
    const start = '2026-12-07';
    const themes = ['breath', 'fire', 'jacks', 'gravity', 'spin', 'master', 'commission'];
    const needs: Record<string, string> = { breath: 'breath', fire: 'fire', jacks: 'jacks', gravity: 'tilt', spin: 'spin' };
    for (let i = 0; i < 60; i++) {
      const day = addDays(start, i);
      const { order, ablated } = generateOrderWithProof(day);
      // the master log is valid, replays to par and earns full marks
      const res = replay(order, decodeLog(JSON.parse(JSON.stringify(order.master))));
      expect(res.outcome, day).toBe('intact');
      expect(res.score, day).toBe(order.par.score);
      expect(res.stars, day).toBe(3);
      expect(order.theme, day).toBe(themes[weekday(day)]);
      expect(order.festive, day).toBe(isFestive(day));
      // the technique of the day is on the ticket, and without it the same program fails
      const need = needs[order.theme];
      if (need) expect(order.techniques, day).toContain(need);
      if (order.theme !== 'commission') {
        expect(ablated.length, day).toBeGreaterThan(0);
        for (const a of ablated) expect(fallsShort(a), day).toBe(true);
      }
    }
  });

  it('December 9 to 16 is ornament week', () => {
    expect(isFestive('2026-12-08')).toBe(false);
    expect(isFestive('2026-12-09')).toBe(true);
    expect(isFestive('2026-12-16')).toBe(true);
    expect(isFestive('2026-12-17')).toBe(false);
    expect(generateOrder('2026-12-10').festive).toBe(true);
  });

  it('the house order of the ornament-week Sunday is its own festive piece', () => {
    const sunday = generateOrder('2026-12-13');
    expect(sunday.festive).toBe(true);
    expect(sunday.shape).toBe('ornament');
    const others = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-14', '2026-12-15', '2026-12-16'];
    for (const day of others) expect(generateOrder(day).title, day).not.toBe(sunday.title);
    expect(replay(sunday, sunday.master).stars).toBe(3);
  });

  it('matches the golden replay', () => {
    const order = generateOrder(GOLDEN_DAY);
    const res = replay(order, order.master);
    expect({ hash: res.hash, score: res.score, shape: order.shape }).toEqual(GOLDEN);
  });
});

describe('apprentice, free blow and commissions', () => {
  it('the apprentice bubble is forgiving and the master makes it whole in seconds', () => {
    const o = apprenticeOrder(GOLDEN_DAY);
    expect(o.kind).toBe('apprentice');
    expect(o.forgiving).toBe(true);
    expect(o.stripes?.count).toBe(2);
    const res = replay(o, o.master);
    expect(res.outcome).toBe('intact');
    expect(res.timeTicks).toBeLessThan(60 * 12);
    // a clumsy newcomer: late spin, long breaths, still a whole piece
    const clumsy = play(o, (t, s) => {
      if (t > 1.5 && s.state.omega < 2.5) s.set('flick', 90);
      s.set('blow', t > 2 && t < 11 && t % 3 < 1.6 ? 255 : 0);
      s.set('done', t > 14 ? 1 : 0);
    });
    expect(clumsy.state.outcome).toBe('intact');
  });

  it('any whole piece becomes a commission that its own log proves', () => {
    const free = freeBlowOrder(GOLDEN_DAY);
    const author = play(free, (t, s) => {
      spin(s);
      s.set('blow', t < 6 && t % 2 < 0.8 ? 255 : 0);
      s.set('jacks', t > 6 && t < 7.5 ? 25 : -1);
      s.set('done', t > 9 ? 1 : 0);
    });
    expect(author.state.outcome).toBe('intact');
    const sunday = '2026-12-13';
    const order = commissionOrder(free, author.log(), sunday, 'molten_rival');
    expect(order.kind).toBe('commission');
    expect(order.author).toBe('molten_rival');
    expect(order.techniques).toContain('jacks');
    const res = replay(order, order.master);
    expect(res.outcome).toBe('intact');
    expect(res.matchPm).toBe(1000);
    expect(res.score).toBe(order.par.score);
    // a burst piece is no proof
    const burst = play(free, (_t, s) => (spin(s), s.set('blow', 255)), 30);
    expect(() => commissionOrder(free, burst.log(), sunday, 'x')).toThrow(GestureLogError);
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
        session.set(FIELDS[ev[k + 1]!] as Field, ev[k + 2]!);
        k += 3;
      }
      session.step();
    }
    const live = session.result();
    const server = replay(order, decodeLog(JSON.parse(JSON.stringify(session.log()))));
    expect(server.hash).toBe(live.hash);
    expect(server.score).toBe(live.score);
    expect(session.fit().matchPm).toBe(1000);
  });

  it('a ghost plays a recorded attempt back to the same piece', () => {
    const order = generateOrder(GOLDEN_DAY);
    const ghost = createGhost(order, order.master);
    while (!ghost.done()) ghost.step();
    expect(ghost.view().outcome).toBe('intact');
    expect(ghost.drain().some((e) => e.type === 'done')).toBe(true);
    expect(evaluateHash(ghost.state)).toBe(replay(order, order.master).hash);
  });

  it('flicks within one tick add up into one logged impulse', () => {
    const s = createSession(generateOrder(GOLDEN_DAY));
    s.set('flick', 100);
    s.set('flick', 100);
    s.step();
    expect(s.log().ev).toEqual([0, FIELD_INDEX.flick, 200]);
  });

  it('the fill starts low even when the order is long and narrow', () => {
    for (const day of ['2026-12-10', '2026-12-17', '2026-12-12']) {
      const s = createSession(generateOrder(day));
      expect(s.fit().fillPm, day).toBeLessThan(600);
    }
  });

  it('the live fit fills up as the bubble grows towards the order', () => {
    const order = generateOrder('2026-12-07');
    const s = createSession(order);
    const fill0 = s.fit().fillPm;
    for (let i = 0; i < 240; i++) {
      spin(s);
      s.set('blow', i % 90 < 40 ? 255 : 0);
      s.step();
    }
    const f = s.fit();
    expect(f.fillPm).toBeGreaterThan(fill0);
    expect(f.reached.some((x) => x === 255)).toBe(true);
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
    expect(() => decodeLog({ ...m, ev: [5, FIELD_INDEX.flick, -256] })).toThrow(GestureLogError);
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
