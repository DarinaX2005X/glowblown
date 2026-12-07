// Live session and plain replay of a log. Shared by the client, the server and the master bot.

import { quantizeField } from './codec';
import { applyChange, initialState, N, NB, P as KP, pieceLength, stepTick, type SimState } from './kernel';
import { evaluate, liveFit } from './score';
import {
  FIELD_INDEX,
  MAX_EVENTS,
  MAX_TICKS,
  PROFILE_SAMPLES,
  RING_COUNT,
  SIM_VERSION,
  type Field,
  type GestureLog,
  type LiveFit,
  type Order,
  type ReplayResult,
  type SimEvent,
  type SimView,
} from './types';

/** Order physics the replay depends on. */
export type OrderPhysics = Pick<Order, 'seed' | 'glass' | 'forgiving' | 'casing' | 'target' | 'conditions'>;

/** Runs a recorded log from the start. Pure: same order + same log = same result, bit for bit. */
export function runLog(order: OrderPhysics, log: Pick<GestureLog, 'ev' | 'endTick'>): { state: SimState; result: ReplayResult } {
  const s = initialState(order);
  const ev = log.ev;
  let k = 0;
  while (!s.outcome && s.tick < log.endTick) {
    while (k < ev.length && ev[k]! <= s.tick) {
      applyChange(s, ev[k + 1]!, ev[k + 2]!);
      k += 3;
    }
    stepTick(s);
  }
  return { state: s, result: evaluate(order, s) };
}

/**
 * A recorded attempt played back tick by tick next to the player (ghost race, "Watch" the master).
 * Same physics as the live session; events are recorded so Sal and the sound can react to it.
 */
export type Ghost = {
  step(): void;
  done(): boolean;
  view(): SimView;
  drain(): SimEvent[];
  readonly state: SimState;
};

export function createGhost(order: OrderPhysics, log: Pick<GestureLog, 'ev' | 'endTick'>): Ghost {
  const s = initialState(order);
  s.record = true;
  const view = createView();
  const ev = log.ev;
  let k = 0;
  return {
    state: s,
    step() {
      if (s.outcome || s.tick >= log.endTick) return;
      while (k < ev.length && ev[k]! <= s.tick) {
        applyChange(s, ev[k + 1]!, ev[k + 2]!);
        k += 3;
      }
      stepTick(s);
    },
    done() {
      return s.outcome !== null || s.tick >= log.endTick;
    },
    view() {
      return fillView(s, view);
    },
    drain() {
      const out = s.events;
      s.events = [];
      return out;
    },
  };
}

/** Live play on the client. The render loop calls step() at TICK_HZ through an accumulator. */
export type Session = {
  readonly order: Order;
  /** Internal state (read-only for callers; prefer view()). */
  readonly state: SimState;
  /** Sets a control now (quantized; recorded only when the value changes; flicks add up within a tick). */
  set(field: Field, value: number): void;
  /** One fixed tick. */
  step(): void;
  done(): boolean;
  /** The log so far; after done() it replays to exactly result(). */
  log(): GestureLog;
  result(): ReplayResult;
  /** Everything render, Sal, audio and HUD need; the same object every call. */
  view(): SimView;
  /** Live fill and match against the order (ghost glow, fill bar). */
  fit(): LiveFit;
  /** Events since the last drain. */
  drain(): SimEvent[];
};

export function createView(): SimView {
  const a = () => new Float64Array(RING_COUNT);
  return {
    tick: 0,
    z: a(),
    r: a(),
    h: a(),
    T: a(),
    sagX: a(),
    sagY: a(),
    twist: a(),
    strike: a(),
    caseH: a(),
    angle: 0,
    omega: 0,
    tilt: 0,
    pressure: 0,
    breath: 0,
    fire: 0,
    fuel: 1,
    reheats: 0,
    breaths: 0,
    jacks: { on: false, z: 0, r: 0 },
    marver: { on: false, r: 0 },
    maxT: 0,
    minT: 0,
    thin: 0,
    sag: 0,
    growth: 0,
    sagSpeed: 0,
    contact: 0,
    length: 0,
    maxR: 0,
    outcome: null,
    failAt: -1,
    stress: 0,
  };
}

/** Fills a view from the state (band values averaged onto rings). */
export function fillView(s: SimState, v: SimView = createView()): SimView {
  const casing = s.phys.casing;
  let maxR = 0;
  let maxT = -1e9;
  let minT = 1e9;
  let hmin = 99;
  for (let i = 0; i < N; i++) {
    const a = i > 0 ? i - 1 : 0;
    const b = i < NB ? i : NB - 1;
    v.z[i] = s.z[i]!;
    v.r[i] = s.r[i]!;
    const h = 0.5 * (s.h[a]! + s.h[b]!);
    v.h[i] = h;
    v.T[i] = 0.5 * (s.T[a]! + s.T[b]!);
    v.sagX[i] = s.sx[i]!;
    v.sagY[i] = s.sy[i]!;
    v.twist[i] = s.phi[i]!;
    v.strike[i] = 0.5 * (s.dose[a]! + s.dose[b]!);
    v.caseH[i] = casing * h;
    if (s.r[i]! > maxR) maxR = s.r[i]!;
  }
  for (let i = 2; i < NB; i++) {
    if (s.T[i]! > maxT) maxT = s.T[i]!;
    if (s.T[i]! < minT) minT = s.T[i]!;
    if (s.h[i]! < hmin) hmin = s.h[i]!;
  }
  const tip = N - 1;
  const len = pieceLength(s);
  const off = Math.sqrt(s.sx[tip]! * s.sx[tip]! + s.sy[tip]! * s.sy[tip]!);
  v.tick = s.tick;
  v.angle = s.angle;
  v.omega = s.omega;
  v.tilt = s.tilt;
  v.pressure = s.P;
  v.breath = s.breath;
  v.fire = s.fire;
  v.fuel = s.fuel;
  v.reheats = s.reheats;
  v.breaths = s.breaths;
  v.jacks.on = s.jackOn;
  v.jacks.z = s.jackZ;
  v.jacks.r = s.jackR;
  v.marver.on = s.marverOn;
  v.marver.r = s.marverR;
  v.maxT = maxT;
  v.minT = minT;
  // the wall sings from 1.8x the burst thickness down to bursting, only under breath or a fast spin
  const hb = s.phys.hBurst;
  const thin = (1.8 * hb - hmin) / (0.8 * hb);
  const loaded = s.P > 0.05 || s.omega > KP.SPIN_FREE || -s.omega > KP.SPIN_FREE;
  v.thin = loaded ? (thin < 0 ? 0 : thin > 1 ? 1 : thin) : 0;
  const sag = off / (s.phys.dropK * (s.z[tip]! + 1.5));
  v.sag = sag > 1 ? 1 : sag;
  v.growth = s.growth;
  v.sagSpeed = s.sagSpeed;
  v.contact = s.contact;
  v.length = len;
  v.maxR = maxR;
  v.outcome = s.outcome;
  v.failAt = s.failAt;
  v.stress = s.stress;
  return v;
}

export function createSession(order: Order): Session {
  const state = initialState(order);
  state.record = true;
  const ev: number[] = [];
  const view = createView();
  const fit: LiveFit = { fillPm: 0, overPm: 0, matchPm: 0, reached: new Uint8Array(PROFILE_SAMPLES) };
  let pendingFlick = 0;
  let endTick = 0;
  // the last slot is kept for 'done' so a long attempt can always be finished
  const room = (field: Field) => ev.length < (field === 'done' ? MAX_EVENTS : MAX_EVENTS - 1) * 3;
  return {
    order,
    state,
    set(field, value) {
      if (state.outcome) return;
      const q = quantizeField(field, value);
      if (field === 'flick') {
        pendingFlick = pendingFlick + q < -255 ? -255 : pendingFlick + q > 255 ? 255 : pendingFlick + q;
        return;
      }
      if (state.c[field] === q || !room(field)) return;
      ev.push(state.tick, FIELD_INDEX[field], q);
      applyChange(state, FIELD_INDEX[field], q);
    },
    step() {
      if (state.outcome || state.tick >= MAX_TICKS) return;
      if (pendingFlick !== 0 && room('flick')) {
        ev.push(state.tick, FIELD_INDEX.flick, pendingFlick);
        applyChange(state, FIELD_INDEX.flick, pendingFlick);
      }
      pendingFlick = 0;
      stepTick(state);
      endTick = state.tick;
    },
    done() {
      return state.outcome !== null;
    },
    log() {
      return { v: SIM_VERSION, day: order.day, ev: ev.slice(), endTick };
    },
    result() {
      return evaluate(order, state);
    },
    view() {
      return fillView(state, view);
    },
    fit() {
      return liveFit(state, order.target, fit);
    },
    drain() {
      const out = state.events;
      state.events = [];
      return out;
    },
  };
}
