// The thumb's grammar and the refresh contract, without a browser.

import { describe, expect, it } from 'vitest';
import { createSession, generateOrder } from '../../../shared/sim';
import { applyIntents, NO_INTENTS, type Technique } from './controls';
import { Gestures, type GestureHost, type Zone } from './gestures';
import { restoreSession } from './persist';

describe('refresh in the middle of a piece', () => {
  const order = generateOrder('2026-12-10');
  const enabled = new Set<Technique>(order.techniques);
  // a short scripted attempt: spins, two breaths, Sal's fire once
  const play = (ticks: number, finish: boolean) => {
    const s = createSession(order);
    for (let t = 0; t < ticks && !s.done(); t++) {
      const blow = (t > 30 && t < 90) || (t > 150 && t < 200);
      const fire = t > 220 && t < 250;
      applyIntents(s, { ...NO_INTENTS, blow, fire, done: finish && t === ticks - 1 }, t % 40 === 0 ? 90 : 0, enabled);
      s.step();
    }
    return s;
  };

  it('a piece in progress comes back with the same log and the same glass', () => {
    const live = play(260, false);
    const back = restoreSession(order, { ev: live.log().ev, tick: live.state.tick, finished: false });
    expect(back.log().ev).toEqual(live.log().ev);
    expect(back.state.tick).toBe(live.state.tick);
    expect(back.result().hash).toBe(live.result().hash);
  });

  it('a finished but unsent piece comes back finished, with the score the server will compute', () => {
    const live = play(300, true);
    expect(live.done()).toBe(true);
    const back = restoreSession(order, { ev: live.log().ev, tick: live.state.tick, finished: true });
    expect(back.done()).toBe(true);
    expect(back.log()).toEqual(live.log());
    expect(back.result()).toEqual(live.result());
  });
});

function host(enabled: Technique[], zone: (x: number, y: number) => Zone = (_x, y) => (y > 600 ? 'breath' : y < 100 ? 'sal' : 'glass')) {
  const started: string[] = [];
  const fire: boolean[] = [];
  const h: GestureHost = {
    zoneAt: zone,
    axialMm: (x) => x,
    enabled: () => new Set(enabled),
    span: () => 390,
    onStart: (k) => started.push(k),
    onFireChange: (on) => fire.push(on),
  };
  return { h, started, fire };
}

describe('gestures', () => {
  it('a hold in the breath zone blows until released', () => {
    const { h, started } = host(['spin', 'breath']);
    const g = new Gestures(h);
    g.down(1, 200, 700, 0);
    expect(g.held().blow).toBe(true);
    expect(started).toEqual(['blow']);
    g.up(1, 200, 700, 500);
    expect(g.held().blow).toBe(false);
  });

  it('a sideways swipe on the glass spins the pipe in the swipe direction', () => {
    const { h } = host(['spin', 'breath']);
    const g = new Gestures(h);
    g.down(1, 100, 300, 0);
    for (let i = 1; i <= 10; i++) g.move(1, 100 + i * 20, 300, i * 16);
    g.up(1, 300, 300, 180);
    let right = 0;
    for (let k = 0; k < 10; k++) right += g.takeFlick();
    expect(right).toBeGreaterThan(80);

    g.down(2, 300, 300, 1000);
    for (let i = 1; i <= 10; i++) g.move(2, 300 - i * 20, 300, 1000 + i * 16);
    g.up(2, 100, 300, 1180);
    let left = 0;
    for (let k = 0; k < 10; k++) left += g.takeFlick();
    expect(left).toBeLessThan(-80);
  });

  it('an up-down swipe spins on days without tilt and tilts on tilt days', () => {
    const plain = new Gestures(host(['spin', 'breath']).h);
    plain.down(1, 200, 200, 0);
    plain.move(1, 200, 260, 30);
    expect(plain.held().tilt).toBe(0);
    expect(Math.abs(plain.takeFlick())).toBeGreaterThan(0);

    const gravity = new Gestures(host(['spin', 'breath', 'tilt']).h);
    gravity.down(1, 200, 200, 0);
    gravity.move(1, 200, 290, 30);
    expect(gravity.held().tilt).toBeGreaterThan(0.3);
    gravity.up(1, 200, 290, 60);
    expect(gravity.held().tilt).toBe(0);
  });

  it('a still finger on the glass becomes jaws only on jacks days', () => {
    const plain = new Gestures(host(['spin', 'breath']).h);
    plain.down(1, 150, 300, 0);
    plain.tick(400);
    expect(plain.held().jacksMm).toBe(-1);

    const jacks = new Gestures(host(['spin', 'breath', 'jacks']).h);
    jacks.down(1, 150, 300, 0);
    jacks.tick(100);
    expect(jacks.held().jacksMm).toBe(-1);
    jacks.tick(200);
    expect(jacks.held().jacksMm).toBe(150);
    jacks.move(1, 180, 302, 260);
    expect(jacks.held().jacksMm).toBe(180);
  });

  it('touching Sal holds the fire, and both thumbs can work at once', () => {
    const { h, fire } = host(['spin', 'breath']);
    const g = new Gestures(h);
    g.down(1, 300, 50, 0);
    g.down(2, 200, 700, 10);
    expect(g.held()).toMatchObject({ fire: true, blow: true });
    g.up(1, 300, 50, 300);
    expect(g.held()).toMatchObject({ fire: false, blow: true });
    expect(fire).toEqual([true, false]);
  });

  it('a quick swipe that starts on Sal spins the glass instead of calling the fire', () => {
    const { h, fire } = host(['spin', 'breath']);
    const g = new Gestures(h);
    g.down(1, 100, 50, 0);
    for (let i = 1; i <= 8; i++) g.move(1, 100 + i * 15, 50, i * 16);
    g.up(1, 220, 50, 140);
    expect(fire).toEqual([true, false]);
    expect(g.held().fire).toBe(false);
    expect(g.takeFlick()).toBeGreaterThan(40);
  });

  it('a single takeFlick never exceeds one tick of impulse', () => {
    const g = new Gestures(host(['spin', 'breath']).h);
    g.down(1, 0, 300, 0);
    g.move(1, 2000, 300, 16);
    const first = g.takeFlick();
    expect(Math.abs(first)).toBeLessThanOrEqual(255);
    expect(Math.abs(g.takeFlick())).toBeGreaterThan(0);
  });
});
