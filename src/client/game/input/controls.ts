// What the player's hands mean to the simulation. Gestures and keys produce intents; once per
// tick applyIntents() turns them into quantized fields of the session, so the log records exactly
// what the glass felt. Field names live here only.

import type { Order, Session, Technique } from '../../../shared/sim';

export type { Technique };

export type Intents = {
  blow: boolean;
  fire: boolean;
  /** -1..1, + tips the far end down. */
  tilt: number;
  /** Jaws position in mm from the pipe, or -1 when open. */
  jacksMm: number;
  marver: boolean;
  done: boolean;
};

export const NO_INTENTS: Intents = { blow: false, fire: false, tilt: 0, jacksMm: -1, marver: false, done: false };

/** Techniques today's order needs; breath and spin are always on. */
export function techniquesOf(order: Order): Technique[] {
  const out = new Set<Technique>(['spin', 'breath']);
  for (const t of order.techniques ?? []) out.add(t);
  return [...out];
}

/**
 * Pushes the held intents and the spin impulse of this tick into the session. Fire is always
 * allowed: it is the rescue when the glass stiffens, even on days that do not ask for it.
 */
export function applyIntents(session: Session, it: Intents, flick: number, enabled: ReadonlySet<Technique>): void {
  session.set('blow', it.blow ? 255 : 0);
  session.set('fire', it.fire ? 1 : 0);
  session.set('tilt', enabled.has('tilt') ? Math.round(it.tilt * 100) : 0);
  session.set('jacks', enabled.has('jacks') && it.jacksMm >= 0 ? it.jacksMm : -1);
  session.set('marver', enabled.has('marver') && it.marver ? 1 : 0);
  if (flick !== 0) session.set('flick', flick);
  if (it.done) session.set('done', 1);
}

/** Releases every held control (blur, hidden tab, finish). Spin keeps its inertia. */
export function releaseAll(session: Session): void {
  session.set('blow', 0);
  session.set('fire', 0);
  session.set('tilt', 0);
  session.set('jacks', -1);
  session.set('marver', 0);
}
