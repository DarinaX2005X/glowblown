// A refresh in the middle of a piece must not lose it or count it twice. The gesture log of the
// attempt in progress is kept in localStorage; on load the session is rebuilt by feeding the
// same changes at the same ticks (the sim is deterministic, so the glass comes back bit for bit).
// A finished but unsent piece is sent again; the server keeps the best per player, so a repeat
// never doubles anything.

import { createSession, FIELDS, SIM_VERSION, type GestureLog, type Order, type Session } from '../../../shared/sim';

const KEY = 'glowblown:live';
const SEEN_KEY = 'glowblown:seen';
const APPRENTICE_KEY = 'glowblown:apprentice';

export type LiveAttempt = {
  v: number;
  day: string;
  ev: number[];
  tick: number;
  /** The player pressed Finish (or the glass ended) and the log was not yet accepted. */
  finished: boolean;
  savedAt: number;
};

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function saveLive(session: Session, finished: boolean): void {
  const s = store();
  if (!s) return;
  const log = session.log();
  const live: LiveAttempt = { v: SIM_VERSION, day: log.day, ev: log.ev, tick: session.state.tick, finished, savedAt: Date.now() };
  try {
    s.setItem(KEY, JSON.stringify(live));
  } catch {
    // storage full or blocked: the attempt still plays, it just will not survive a refresh
  }
}

export function loadLive(day: string): LiveAttempt | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(KEY);
    if (!raw) return null;
    const live = JSON.parse(raw) as LiveAttempt;
    if (live.v !== SIM_VERSION || live.day !== day || !Array.isArray(live.ev) || typeof live.tick !== 'number') return null;
    // a piece left alone for a day is not worth resuming
    if (Date.now() - live.savedAt > 6 * 3600_000) return null;
    return live;
  } catch {
    return null;
  }
}

export function clearLive(): void {
  store()?.removeItem(KEY);
}

/**
 * Rebuilds a session from saved changes: same values at the same ticks, stepping up to `tick`.
 * A finished attempt is stepped on until the glass gives its outcome (Finish was its last change).
 */
export function restoreSession(order: Order, live: Pick<LiveAttempt, 'ev' | 'tick' | 'finished'>): Session {
  const session = createSession(order);
  const ev = live.ev;
  let k = 0;
  const feed = () => {
    while (k + 2 < ev.length && (ev[k] ?? 0) <= session.state.tick) {
      const field = FIELDS[ev[k + 1] ?? -1];
      if (field) session.set(field, ev[k + 2] ?? 0);
      k += 3;
    }
  };
  while (!session.done() && session.state.tick < live.tick) {
    feed();
    session.step();
  }
  feed();
  if (live.finished) for (let extra = 0; extra < 4 && !session.done(); extra++) session.step();
  return session;
}

/** Same log, same result: used to check a restored session before trusting it. */
export function sameLog(a: GestureLog, ev: readonly number[]): boolean {
  if (a.ev.length !== ev.length) return false;
  for (let i = 0; i < ev.length; i++) if (a.ev[i] !== ev[i]) return false;
  return true;
}

/** Techniques Sal has already shown this player. */
export function seenTechniques(): Set<string> {
  try {
    const raw = store()?.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function markSeen(t: string): void {
  const seen = seenTechniques();
  if (seen.has(t)) return;
  seen.add(t);
  try {
    store()?.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    // not remembered: Sal shows it once more next time
  }
}

export function apprenticeDone(): boolean {
  return store()?.getItem(APPRENTICE_KEY) === '1';
}

export function markApprenticeDone(): void {
  try {
    store()?.setItem(APPRENTICE_KEY, '1');
  } catch {
    // not remembered: the apprentice ball comes again next visit
  }
}
