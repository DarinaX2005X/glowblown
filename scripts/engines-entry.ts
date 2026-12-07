// Bundled to one IIFE by check-engines.mjs and evaluated in Node and in real browser engines.
// Returns fingerprints that must be identical everywhere for server replay to match the client.

import { addDays } from '../src/shared/day';
import { exp, cos, log, sin } from '../src/shared/sim/detmath';
import { FIELD_INDEX, generateOrder, replay, MAX_EVENTS, MAX_TICKS, SIM_VERSION } from '../src/shared/sim';

function bits(values: number[]): string {
  const view = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  for (const v of values) {
    view.setFloat64(0, v, true);
    for (let b = 0; b < 8; b++) {
      h ^= view.getUint8(b);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, '0');
}

const INPUTS = Array.from({ length: 4000 }, (_, i) => (i - 2000) * 0.0137 + 0.000123 * i * i * 0.001);

export function runProbe() {
  const sim: Record<string, string> = {};
  for (let i = 0; i < 7; i++) {
    const day = addDays('2026-12-08', i);
    const order = generateOrder(day);
    sim[day] = `${order.shape}:${replay(order, order.master).hash}`;
  }
  const ev: number[] = [0, FIELD_INDEX.furnace, 1, 0, FIELD_INDEX.roll, 1];
  for (let t = 1; ev.length < MAX_EVENTS * 3 && t < MAX_TICKS; t += 4) {
    if (t % 32 === 1) ev.push(t, FIELD_INDEX.flick, 40);
    else ev.push(t, FIELD_INDEX.jacks, t % 8 === 1 ? -1 : (t * 7) % 600);
  }
  const order = generateOrder('2026-12-12');
  sim.stress = replay(order, { v: SIM_VERSION, day: order.day, ev, endTick: MAX_TICKS }).hash;
  return {
    sim,
    detmath: bits(INPUTS.flatMap((x) => [exp(x / 50), sin(x), cos(x), log(Math.abs(x) + 1e-3)])),
    native: {
      exp: bits(INPUTS.map((x) => Math.exp(x / 50))),
      sin: bits(INPUTS.map((x) => Math.sin(x))),
      cos: bits(INPUTS.map((x) => Math.cos(x))),
      pow: bits(INPUTS.map((x) => Math.pow(Math.abs(x) + 1, 1.37))),
      log: bits(INPUTS.map((x) => Math.log(Math.abs(x) + 1e-3))),
      tanh: bits(INPUTS.map((x) => Math.tanh(x / 10))),
    },
  };
}
