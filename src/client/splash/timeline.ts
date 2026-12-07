// What the piece is doing at time t (seconds) of the post's loop. Pure functions of time, so a
// frame can be frozen for tests and for reduced motion.
//
// order:     a hot drop on the pipe swells into today's order, cools to clear glass, holds, and a
//            fresh drop takes its place (10 s). The order's ghost shows where the glass grows to.
// challenge: the challenger's piece on the sill glows and cools to clear on a 7 s loop.
// kept:      your own piece on the sill, cold, a window glint passes over it now and then.

export type Beat = {
  /** Gather (0) to the order's shape (1). */
  k: number;
  /** °C. */
  temp: number;
  alpha: number;
  /** The order's ghost around the drop. */
  ghost: number;
  /** 0..1 position of a glint sweeping over cold glass; 0 = none. */
  glint: number;
  /** Turn of the pipe, radians. */
  spin: number;
};

export type Loop = 'order' | 'challenge' | 'kept';

export const PERIOD: Record<Loop, number> = { order: 10, challenge: 7, kept: 6 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Viscous: slow start, long settle, no overshoot (close to the kit's --ease-flow). */
const flow = (x: number) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

export function beat(loop: Loop, time: number): Beat {
  const t = ((time % PERIOD[loop]) + PERIOD[loop]) % PERIOD[loop];
  if (loop === 'order') {
    const k = flow(span(t, 1.1, 4.3));
    const cool = flow(span(t, 4.5, 6.6));
    const temp = 1040 - 90 * k - (950 - 20) * cool;
    const out = span(t, 9.3, 10);
    const into = span(t, 0, 0.5);
    return {
      k: out > 0 ? 1 : k,
      temp: out > 0 ? 20 : temp,
      alpha: out > 0 ? 1 - out : into,
      ghost: Math.min(span(t, 0.1, 0.7), 1 - span(t, 4.6, 5.4)),
      glint: t > 6.9 && t < 8.1 ? span(t, 6.9, 8.1) : 0,
      spin: time * 2.2,
    };
  }
  if (loop === 'challenge') {
    // heats to orange, then lets go of the heat slowly until only the glass is left
    const up = flow(span(t, 0, 0.9));
    const down = flow(span(t, 0.9, 4.6));
    return { k: 1, temp: 20 + 870 * up * (1 - down), alpha: 1, ghost: 0, glint: t > 4.9 && t < 6 ? span(t, 4.9, 6) : 0, spin: 0 };
  }
  return { k: 1, temp: 20, alpha: 1, ghost: 0, glint: t > 3.6 && t < 4.8 ? span(t, 3.6, 4.8) : 0, spin: 0 };
}

/** The resting frame shown under reduced motion: the finished piece, cold. */
export function still(_loop: Loop): Beat {
  return { k: 1, temp: 20, alpha: 1, ghost: 0, glint: 0, spin: 0 };
}

/** 0 when cold, 1 when fully incandescent (kit heatAmount). */
export function heatOf(temp: number): number {
  return clamp01((temp - 480) / 620);
}
