// When the sound may be heard: not muted, tab visible, started by a gesture. The mute choice
// lives apart from the audio context so the HUD can show it before the first gesture, and it is
// remembered between visits when the browser lets us.

export type MuteStorage = { getItem(k: string): string | null; setItem(k: string, v: string): void };

const MUTE_KEY = 'glowblown.muted';

export class MuteStore {
  private value: boolean;
  private listeners = new Set<() => void>();

  constructor(private readonly storage: MuteStorage | null) {
    this.value = false;
    try {
      this.value = storage?.getItem(MUTE_KEY) === '1';
    } catch {
      // storage blocked (private mode, sandboxed frame): the choice lasts for this visit
    }
  }

  get muted(): boolean {
    return this.value;
  }

  set(muted: boolean): void {
    if (muted === this.value) return;
    this.value = muted;
    try {
      this.storage?.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // see constructor
    }
    for (const fn of [...this.listeners]) fn();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
}

/** The part of an audio context the gate drives. Lets tests use a stand-in. */
export type GateContext = {
  readonly state: string;
  readonly currentTime: number;
  resume(): Promise<void>;
  suspend(): Promise<void>;
};

export type GateGain = { setTargetAtTime(value: number, startTime: number, timeConstant: number): unknown };

export type GateTimer = (fn: () => void, ms: number) => unknown;

const FADE_OUT_TC = 0.03;
const FADE_IN_TC = 0.05;
const SUSPEND_AFTER_MS = 140;

export class Gate {
  private hidden = false;
  private token = 0;

  constructor(
    private readonly ctx: GateContext,
    private readonly master: GateGain,
    private readonly mute: MuteStore,
    private readonly timer: GateTimer = (fn, ms) => setTimeout(fn, ms),
    hidden = false,
  ) {
    this.hidden = hidden;
  }

  /** True when a sound scheduled now would be heard. */
  get audible(): boolean {
    return !this.mute.muted && !this.hidden;
  }

  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.apply();
  }

  /** Call after the mute store changed or the context was (re)created. */
  apply(): void {
    const token = ++this.token;
    if (this.audible) {
      // Fade up only after the context runs again, so nothing stale plays on resume.
      const up = () => {
        if (token === this.token) this.master.setTargetAtTime(1, this.ctx.currentTime, FADE_IN_TC);
      };
      if (this.ctx.state === 'running') up();
      else void this.ctx.resume().then(up, () => undefined);
    } else {
      this.master.setTargetAtTime(0, this.ctx.currentTime, FADE_OUT_TC);
      this.timer(() => {
        if (token === this.token && this.ctx.state === 'running') void this.ctx.suspend().catch(() => undefined);
      }, SUSPEND_AFTER_MS);
    }
  }
}
