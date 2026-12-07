// The coach: decides, frame by frame, which one gesture to show and what Sal demonstrates.
// No text up front: a drawn gesture and Sal's paw. A short verb appears under the drawing only
// when the same hint has been waiting for a while. Each hint goes once the gesture is done and
// comes back only on a mistake (the drop left to slide, the glass left to stiffen).

import type { SalEvent, SalGesture } from '../sal';
import type { Technique } from '../input/controls';
import type { GestureKind } from '../input/gestures';
import type { Readout } from './readout';

export type HintKind = 'spin' | 'blow' | 'fire' | 'jacks' | 'tilt' | 'marver';
export type Hint = { kind: HintKind; caption: boolean };
export type FinishState = 'hidden' | 'steel' | 'hot';

export type CoachFrame = {
  hint: Hint | null;
  salPoint: SalGesture | null;
  /** One-shot reactions this frame. */
  sal: Array<SalEvent | 'puff'>;
  finish: FinishState;
  /** Techniques the player has just done for the first time. */
  learned: Technique[];
};

/** Seconds a hint waits before its word appears. */
const CAPTION_AFTER = 4.5;
/** The drop left without spin this long brings the spin hint back. */
const LOW_SPIN_AFTER = 1.4;
/** Glass that looks this cold asks for fire, degrees C (kit: Stiffening below 850; readout glowC). */
const STIFF_C = 850;
/** Breath held this long counts as having blown. */
const BLOW_LEARNED = 0.35;

export class Coach {
  private seen: Set<string>;
  private spun = false;
  private blew = false;
  private breathed = false;
  private blowHeld = 0;
  private fired = false;
  private used = new Set<HintKind>();
  private lowSpin = 0;
  private hint: HintKind | null = null;
  private hintFor = 0;
  private puffed = false;
  private stiffSaid = false;
  private perfectSaid = false;
  private straining = false;
  private sagging = false;
  private pending: Array<SalEvent | 'puff'> = [];
  private learnedNow: Technique[] = [];

  constructor(
    seen: ReadonlySet<string>,
    private techniques: ReadonlySet<Technique>,
    private apprentice: boolean
  ) {
    this.seen = new Set(seen);
  }

  /** A gesture happened (from the input layer). */
  saw(kind: GestureKind): void {
    if (kind === 'spin') {
      if (!this.spun) this.pending.push('spin');
      this.spun = true;
      this.lowSpin = 0;
      this.learn('spin');
    } else if (kind === 'blow') {
      this.breathed = true;
      this.pending.push('blow');
    } else if (kind === 'fire') {
      this.fired = true;
      this.learn('fire');
    } else {
      this.used.add(kind);
      this.learn(kind);
    }
  }

  frame(dt: number, o: { armed: boolean; t: number; blowing: boolean; r: Readout }): CoachFrame {
    const r = o.r;
    if (o.blowing) {
      this.blowHeld += dt;
      if (this.blowHeld >= BLOW_LEARNED && !this.blew) {
        this.blew = true;
        this.learn('breath');
      }
    } else this.blowHeld = 0;

    if (o.armed) this.lowSpin = r.spin < 0.15 ? this.lowSpin + dt : 0;

    // reactions to the material
    // blowing on past the order's line strains Sal too, even where the wall is far from bursting
    if ((r.danger > 0.55 || (o.blowing && r.over)) && !this.straining) {
      this.straining = true;
      this.pending.push('strain');
    } else if (r.danger < 0.3 && !(o.blowing && r.over)) this.straining = false;
    if (r.sag > 0.35 && r.spin < 0.2 && !this.sagging) {
      this.sagging = true;
      this.pending.push('sag');
    } else if (r.sag < 0.15 || r.spin > 0.4) this.sagging = false;
    if (r.fill >= 0.9 && !this.perfectSaid) {
      this.perfectSaid = true;
      this.pending.push('perfect');
    }

    const stiff = o.armed && r.glowC < STIFF_C;
    if (stiff && !this.stiffSaid) {
      this.stiffSaid = true;
      this.pending.push('stiffening');
      // the first time, Sal shows the fire himself once; from then on it is the player's
      if (!this.fired && !this.puffed) {
        this.puffed = true;
        this.pending.push('puff');
      }
    }
    if (!stiff) this.stiffSaid = false;

    const want = this.pick(o, stiff);
    if (want !== this.hint) {
      this.hint = want;
      this.hintFor = 0;
    } else if (want) this.hintFor += dt;

    // Finish once there is a piece of the player's own making: after a breath, or after a while
    const made = this.breathed || o.t > 12;
    const finish: FinishState = !o.armed || !made ? 'hidden' : r.fill >= 0.85 ? 'hot' : 'steel';
    const out: CoachFrame = {
      hint: want ? { kind: want, caption: this.hintFor > CAPTION_AFTER } : null,
      salPoint: want ? salGesture(want) : null,
      sal: this.pending,
      finish,
      learned: this.learnedNow,
    };
    this.pending = [];
    this.learnedNow = [];
    return out;
  }

  /** One hint at a time, the most urgent first. */
  private pick(o: { armed: boolean; t: number; r: Readout }, stiff: boolean): HintKind | null {
    const r = o.r;
    const basics = !this.seen.has('spin') || !this.seen.has('breath') || this.apprentice;
    // first contact: turn the pipe, then blow
    if (basics && !this.spun) return o.t > 1 || o.armed ? 'spin' : null;
    if (basics && !this.blew) return 'blow';
    // the drop is sliding: spin again
    if (this.lowSpin > LOW_SPIN_AFTER && r.fill < 0.97) return 'spin';
    // the glass is stiffening and the player has never called the fire
    if (stiff && !this.fired) return 'fire';
    // today's new technique, once it is useful
    for (const k of ['jacks', 'tilt', 'marver'] as const) {
      if (this.techniques.has(k) && !this.seen.has(k) && !this.used.has(k) && this.breathed && r.fill > 0.3) return k;
    }
    if (this.techniques.has('fire') && !this.seen.has('fire') && !this.fired && r.fill > 0.45) return 'fire';
    return null;
  }

  private learn(t: Technique): void {
    if (this.seen.has(t)) return;
    this.seen.add(t);
    this.learnedNow.push(t);
  }
}

function salGesture(k: HintKind): SalGesture {
  return k;
}
