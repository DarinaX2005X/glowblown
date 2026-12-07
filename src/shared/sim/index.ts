// Public surface of the simulation. Client and server import only from here.

import { runLog } from './session';
import { GestureLogError, SIM_VERSION, type GestureLog, type Order, type ReplayResult } from './types';

export * from './types';
export { apprenticeOrder, commissionOrder, freeBlowOrder, generateOrder, isFestive, weekOf } from './order';
export { decodeLog, decodeProfile, encodeProfile, isQuantProfile, quantizeField } from './codec';
export { conditionText, decodeTarget, matchProfiles, profileRadiusAt } from './score';
export { createGhost, createSession, createView, fillView, runLog, type Ghost, type OrderPhysics, type Session } from './session';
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

