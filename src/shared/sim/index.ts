// Public surface of the simulation. Client and server import only from here.
// The prototype's model plugs in behind these functions; their signatures are the contract.

import { quantizeField } from './codec';
import { applyChange, evaluate, initialState, runLog, stepTick, type SimState } from './kernel';
import {
  FIELD_INDEX,
  GestureLogError,
  MAX_EVENTS,
  MAX_TICKS,
  SIM_VERSION,
  type Field,
  type GestureLog,
  type Order,
  type ReplayResult,
} from './types';

export * from './types';
export { generateOrder } from './order';
export { decodeLog, decodeProfile, encodeProfile, quantizeField } from './codec';
export type { SimState } from './kernel';

/**
 * Authoritative scoring: replays a validated log against the order from the first tick.
 * Throws GestureLogError if the log belongs to another version or day.
 */
export function replay(order: Order, log: GestureLog): ReplayResult {
  if (log.v !== SIM_VERSION) throw new GestureLogError('stale sim version');
  if (log.day !== order.day) throw new GestureLogError('log is for another day');
  return runLog(order, log).result;
}

/** Live play on the client. The render loop calls step() at TICK_HZ through an accumulator. */
export type Session = {
  readonly order: Order;
  readonly state: SimState;
  /** Sets a control now (quantized; recorded only when the value changes; flick always records). */
  set(field: Field, value: number): void;
  /** One fixed tick. */
  step(): void;
  done(): boolean;
  /** The log so far; after done() it replays to exactly result(). */
  log(): GestureLog;
  result(): ReplayResult;
};

export function createSession(order: Order): Session {
  const state = initialState();
  const ev: number[] = [];
  let endTick = 0;
  return {
    order,
    state,
    set(field, value) {
      if (state.outcome || ev.length >= MAX_EVENTS * 3) return;
      const q = quantizeField(field, value);
      if (field !== 'flick' && state.c[field] === q) return;
      if (field === 'flick' && q === 0) return;
      ev.push(state.tick, FIELD_INDEX[field], q);
      applyChange(state, FIELD_INDEX[field], q);
    },
    step() {
      if (state.outcome) return;
      stepTick(state, order.glass);
      endTick = state.outcome ? state.tick + 1 : state.tick;
      if (endTick > MAX_TICKS) endTick = MAX_TICKS;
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
  };
}
