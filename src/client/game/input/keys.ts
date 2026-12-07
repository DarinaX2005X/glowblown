// Desktop keys, the same gestures as the thumb:
//   Space blow (hold) · F Sal's fire (hold) · A/D or arrows left/right spin · W/S or up/down tilt
//   E roll on the table (hold) · Enter finish · M sound · R blow again (after a piece)

const SPIN_KEYS: Record<string, number> = { a: -1, arrowleft: -1, d: 1, arrowright: 1 };
const TILT_KEYS: Record<string, number> = { w: -1, arrowup: -1, s: 1, arrowdown: 1 };
/** While a spin key is held the pipe gets a push this often, ms. */
const SPIN_EVERY = 140;
const SPIN_PUSH = 70;
/**
 * A held spin key keeps the pipe at a working turn, rad/s, below the speed where the glass flies
 * open (kernel SPIN_FREE 7.5). Each fresh press still pushes, so tapping spins a saucer open.
 */
const HOLD_SPIN = 5.5;

export type KeyHost = {
  /** false while a sheet or the result owns the keyboard. */
  playing(): boolean;
  onFinish(): void;
  onMute(): void;
  onRetry(): void;
  onFireChange(on: boolean): void;
  onStart(kind: 'spin' | 'blow' | 'fire' | 'tilt' | 'marver', power: number): void;
  /** Current spin of the pipe, rad/s, unsigned. */
  spinSpeed?(): number;
};

export class Keys {
  private held = new Set<string>();
  private spinDir = 0;
  private nextSpin = 0;
  private flickAcc = 0;

  constructor(private host: KeyHost) {}

  attach(target: Window): () => void {
    const down = (e: KeyboardEvent) => this.down(e);
    const up = (e: KeyboardEvent) => this.up(e);
    const blur = () => this.releaseAll();
    target.addEventListener('keydown', down);
    target.addEventListener('keyup', up);
    target.addEventListener('blur', blur);
    return () => {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', blur);
    };
  }

  private down(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key === ' ' ? 'space' : e.key.toLowerCase();
    if (k === 'm') {
      this.host.onMute();
      return;
    }
    if (!this.host.playing()) {
      if (k === 'r' && !e.repeat) this.host.onRetry();
      return;
    }
    if (k === 'enter') {
      // Enter on a focused button is that button's click; elsewhere it finishes the piece
      if ((e.target as HTMLElement | null)?.closest?.('button')) return;
      e.preventDefault();
      this.host.onFinish();
      return;
    }
    const known = k === 'space' || k === 'f' || k === 'e' || k in SPIN_KEYS || k in TILT_KEYS;
    if (!known) return;
    e.preventDefault();
    if (e.repeat || this.held.has(k)) return;
    this.held.add(k);
    if (k === 'space') this.host.onStart('blow', 1);
    else if (k === 'f') {
      this.host.onStart('fire', 1);
      this.host.onFireChange(true);
    } else if (k === 'e') this.host.onStart('marver', 1);
    else if (k in TILT_KEYS) this.host.onStart('tilt', 1);
    else if (k in SPIN_KEYS) {
      this.spinDir = SPIN_KEYS[k] ?? 0;
      this.nextSpin = 0;
      this.host.onStart('spin', 0.7);
    }
  }

  private up(e: KeyboardEvent): void {
    const k = e.key === ' ' ? 'space' : e.key.toLowerCase();
    if (!this.held.delete(k)) return;
    if (k === 'f') this.host.onFireChange(false);
    if (k in SPIN_KEYS) this.spinDir = this.spinFromHeld();
  }

  releaseAll(): void {
    if (this.held.has('f')) this.host.onFireChange(false);
    this.held.clear();
    this.spinDir = 0;
  }

  /** Called every frame with the frame time; turns held spin keys into regular pushes. */
  tick(nowMs: number): void {
    if (this.spinDir === 0) return;
    if (nowMs >= this.nextSpin) {
      // the first push of a press always lands; holding only keeps the working turn
      const fresh = this.nextSpin === 0;
      if (fresh || (this.host.spinSpeed?.() ?? 0) < HOLD_SPIN) this.flickAcc += this.spinDir * SPIN_PUSH;
      this.nextSpin = nowMs + SPIN_EVERY;
    }
  }

  takeFlick(): number {
    const v = this.flickAcc;
    this.flickAcc = 0;
    return v;
  }

  state(): { blow: boolean; fire: boolean; tilt: number; marver: boolean } {
    let tilt = 0;
    for (const k of this.held) tilt += TILT_KEYS[k] ?? 0;
    return {
      blow: this.held.has('space'),
      fire: this.held.has('f'),
      tilt: Math.max(-1, Math.min(1, tilt)),
      marver: this.held.has('e'),
    };
  }

  private spinFromHeld(): number {
    for (const k of this.held) if (k in SPIN_KEYS) return SPIN_KEYS[k] ?? 0;
    return 0;
  }
}
