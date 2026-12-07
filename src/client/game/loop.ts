// Fixed-step loop: the simulation advances in exact 1/60 s ticks regardless of frame rate, so
// the log the server replays is the same physics the player saw. Rendering interpolates nothing;
// it just draws the latest state. Hidden tab = paused sim (no ticks pass while unseen).

import { TICK_HZ, type Session } from '../../shared/sim';

const TICK_MS = 1000 / TICK_HZ;
const MAX_TICKS_PER_FRAME = 8;

export type Loop = { stop(): void };

export function runLoop(session: Session, onFrame: (frameMs: number) => void, onDone: () => void): Loop {
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let stopped = false;

  const frame = (t: number) => {
    if (stopped) return;
    const dt = Math.min(t - last, 250);
    last = t;
    acc += dt;
    let steps = 0;
    while (acc >= TICK_MS && steps < MAX_TICKS_PER_FRAME && !session.done()) {
      session.step();
      acc -= TICK_MS;
      steps++;
    }
    if (steps === MAX_TICKS_PER_FRAME) acc = 0; // slow device: slow motion, never a skipped tick
    onFrame(dt);
    if (session.done()) {
      onDone();
      return;
    }
    raf = requestAnimationFrame(frame);
  };

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
    } else if (!stopped) {
      last = performance.now();
      acc = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
