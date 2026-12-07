// Public types of the workshop sound. The game talks to the sound only through these plain
// values, so the simulation, Sal and the HUD can change shape without touching the synthesis.

/**
 * What the workshop is doing right now. Call `frame()` once per rendered frame with the latest
 * values; the sound smooths them itself. Every number is clamped, NaN counts as 0.
 */
export type AudioFrame = {
  /** false on menus, the result card and the shelf: only the quiet furnace bed stays. */
  playing: boolean;
  /** Hottest part of the glass, 0 (set) .. 1 (1200 degrees): (T - 480) / (1200 - 480). */
  heat: number;
  /** Breath held, 0..1 (blow / 255). */
  blow: number;
  /** Size of the piece against the order, 0..1; lowers the pitch of the breath as the bubble grows. */
  growth: number;
  /** Wall near bursting, 0 (safe) .. 1 (about to go). Starts to sing above 0.3. */
  strain: number;
  /** Pipe spin, 0..1 (|omega| / fastest spin). */
  spin: number;
  /** Sal is breathing fire right now, 0..1. */
  salFire: number;
  /** Jaws closing on the glass, 0..1. */
  pinch: number;
  /** Glass rolling on the steel table, 0..1. */
  marver: number;
};

/** The quiet frame: menus, results. */
export const IDLE_FRAME: AudioFrame = {
  playing: false,
  heat: 0,
  blow: 0,
  growth: 0,
  strain: 0,
  spin: 0,
  salFire: 0,
  pinch: 0,
  marver: 0,
};

/** One-shot sounds tied to things that happen. `power` and `size` are 0..1 and default to 0.6. */
export type AudioEvent =
  /** A swipe on the glass: the pipe is spun. `power` is the swipe speed. */
  | { kind: 'flick'; power?: number }
  /** Sal takes a breath and ignites (the roar itself follows `frame().salFire`). */
  | { kind: 'ignite'; power?: number }
  /** Sal stops breathing fire. */
  | { kind: 'fireEnd' }
  /** The jaws touch the glass. */
  | { kind: 'pinch' }
  /** The glass touches the steel table. */
  | { kind: 'marver' }
  /** Done: the piece is broken off the pipe. */
  | { kind: 'done' }
  /** Annealing starts: hiss of the glass going cold, then the cooling ticks. */
  | { kind: 'quench'; size?: number }
  /** The piece survived: it rings. `quality` is the match with the order, 0..1. */
  | { kind: 'ring'; quality?: number }
  /** The piece stands on the windowsill. */
  | { kind: 'place' }
  /** A crack runs along the wall (also the annealing crack). */
  | { kind: 'crack'; size?: number }
  /** The bubble bursts. */
  | { kind: 'burst'; size?: number }
  /** The piece shatters in pieces. */
  | { kind: 'shatter' }
  /** The drop sags off the pipe and splats. */
  | { kind: 'drop' }
  /** A wall segment of the order's ghost lights up; `fill` is the fill of the form, 0..1. */
  | { kind: 'targetLit'; fill?: number }
  /** A confirming tick of the interface (mute turned back on and so on). */
  | { kind: 'tick' };

export type AudioEventKind = AudioEvent['kind'];

/**
 * Sal's small voice. Matches the kit moods plus `ack` (a nod) and `idle` (a murmur that comes
 * on its own while the player plays, so you do not need to send it).
 */
export type SalMood = 'idle' | 'watch' | 'worried' | 'delighted' | 'startled' | 'sad' | 'ack';

export type WorkshopAudio = {
  /**
   * Starts the audio. Must be called inside a user gesture (pointerup, touchend, click, keydown);
   * safe to call again and again. Until then every other call is a no-op.
   */
  unlock(): void;
  /** Calls `unlock()` on the first gesture on `target` (default `window`). Returns a disposer. */
  armOnGesture(target?: EventTarget): () => void;
  /** Whether the audio has started and the context is running. */
  readonly running: boolean;

  /** Per-frame continuous layers. Cheap: internally limited to ~30 updates per second. */
  frame(f: AudioFrame): void;
  /** A one-shot sound. */
  play(e: AudioEvent): void;
  /** Sal's voice. */
  sal(mood: SalMood, intensity?: number): void;

  readonly muted: boolean;
  setMuted(muted: boolean): void;
  /** Returns the new state. */
  toggleMute(): boolean;
  /** `useSyncExternalStore(audio.subscribeMuted, () => audio.muted)`. */
  subscribeMuted(fn: () => void): () => void;

  dispose(): void;
};
