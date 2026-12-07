// One thumb, gestures told apart by place and direction (critique §2):
//   hold in the breath zone at the bottom          -> blow
//   swipe on the glass (or anywhere above the zone) -> spin the pipe, harder is faster
//   swipe up or down on the glass, on tilt days    -> tilt the pipe while held
//   keep a finger still on the glass, on jacks days -> jaws at that point, drag to draw the neck
//   touch Sal                                      -> fire while held
//   hold on the steel table, on marver days        -> roll the glass on it
// Pure state machine over pointer coordinates; the DOM binding lives in input/index.ts.

import type { Technique } from './controls';

export type Zone = 'breath' | 'sal' | 'glass' | 'marver' | 'air';
export type GestureKind = 'spin' | 'blow' | 'fire' | 'jacks' | 'tilt' | 'marver';

export type GestureHost = {
  zoneAt(x: number, y: number): Zone;
  axialMm(x: number, y: number): number;
  enabled(): ReadonlySet<Technique>;
  /** Shorter side of the play area in CSS px: swipes are measured against it. */
  span(): number;
  /** First frame of a gesture (coach, Sal, sound). */
  onStart?(kind: GestureKind, power: number): void;
  onFireChange?(on: boolean): void;
};

type Mode = 'pending' | GestureKind | 'none';
type Ptr = {
  mode: Mode;
  zone: Zone;
  x0: number;
  y0: number;
  t0: number;
  x: number;
  y: number;
  t: number;
  /** Smoothed velocity along the spin axis, normalized px/s. */
  v: number;
  /** Spin axis: 'x' for sideways swipes, 'y' for up-down swipes on days without tilt. */
  axis: 'x' | 'y';
};

/** Movement that turns a still finger into a swipe, CSS px. */
const SLOP = 10;
/** A still finger on the glass becomes jaws after this long, ms. */
const JAWS_MS = 150;
/** Sal inhales before the flame comes; a swipe begun on him within this time is a spin, ms. */
const FIRE_TO_SPIN_MS = 220;
/** Spin impulse per normalized px of swipe (the prototype's 0.55 at 390 px). */
const SPIN_PER_PX = 0.55;
const REF_SPAN = 390;
const FLICK_MAX = 255;

export class Gestures {
  private ptrs = new Map<number, Ptr>();
  private flickAcc = 0;
  private fireOn = false;

  constructor(private host: GestureHost) {}

  down(id: number, x: number, y: number, t: number): void {
    const zone = this.host.zoneAt(x, y);
    const en = this.host.enabled();
    let mode: Mode = 'pending';
    if (zone === 'breath') mode = 'blow';
    else if (zone === 'sal') mode = 'fire';
    else if (zone === 'marver') mode = en.has('marver') ? 'marver' : 'blow';
    const p: Ptr = { mode, zone, x0: x, y0: y, t0: t, x, y, t, v: 0, axis: 'x' };
    this.ptrs.set(id, p);
    if (mode !== 'pending') this.host.onStart?.(mode as GestureKind, 1);
    this.syncFire();
  }

  move(id: number, x: number, y: number, t: number): void {
    const p = this.ptrs.get(id);
    if (!p) return;
    const dx = x - p.x;
    const dy = y - p.y;
    const dt = Math.max(1, t - p.t);
    if (p.mode === 'pending') {
      const mx = x - p.x0;
      const my = y - p.y0;
      if (Math.hypot(mx, my) > SLOP) {
        const sideways = Math.abs(mx) >= Math.abs(my);
        if (!sideways && this.host.enabled().has('tilt') && p.zone === 'glass') {
          p.mode = 'tilt';
          this.host.onStart?.('tilt', 1);
        } else {
          p.mode = 'spin';
          p.axis = sideways ? 'x' : 'y';
          // the slop already travelled counts, so a short flick still turns the pipe
          this.addSpin(p.axis === 'x' ? mx : my);
          this.host.onStart?.('spin', Math.min(1, Math.hypot(mx, my) / 60));
        }
      }
    } else if (p.mode === 'spin') {
      const d = p.axis === 'x' ? dx : dy;
      this.addSpin(d);
      const vNow = (this.norm(d) / dt) * 1000;
      p.v = p.v * 0.5 + vNow * 0.5;
    } else if (p.mode === 'fire' && t - p.t0 < FIRE_TO_SPIN_MS) {
      // a quick swipe that starts on Sal (he sits beside the drop) meant the glass: spin, no fire
      const mx = x - p.x0;
      const my = y - p.y0;
      if (Math.hypot(mx, my) > SLOP * 2) {
        p.mode = 'spin';
        p.axis = Math.abs(mx) >= Math.abs(my) ? 'x' : 'y';
        this.addSpin(p.axis === 'x' ? mx : my);
        this.host.onStart?.('spin', 0.6);
        this.syncFire();
      }
    }
    p.x = x;
    p.y = y;
    p.t = t;
  }

  up(id: number, x: number, y: number, t: number): void {
    const p = this.ptrs.get(id);
    if (!p) return;
    this.move(id, x, y, t);
    if (p.mode === 'spin') {
      // release speed adds a little throw, like letting go of a turning pipe
      const throwAmt = Math.min(140, Math.abs(p.v) * 0.05) * Math.sign(p.v);
      this.flickAcc += throwAmt;
    } else if (p.mode === 'pending' && p.zone !== 'sal') {
      // a short tap on the glass: a small nudge of spin
      if (t - p.t0 < 260) {
        this.flickAcc += 40;
        this.host.onStart?.('spin', 0.3);
      }
    }
    this.ptrs.delete(id);
    this.syncFire();
  }

  cancel(id: number): void {
    this.ptrs.delete(id);
    this.syncFire();
  }

  cancelAll(): void {
    this.ptrs.clear();
    this.syncFire();
  }

  /** Called every frame: a still finger on the glass turns into jaws. */
  tick(t: number): void {
    if (!this.host.enabled().has('jacks')) return;
    for (const p of this.ptrs.values()) {
      if (p.mode === 'pending' && p.zone === 'glass' && t - p.t0 >= JAWS_MS) {
        p.mode = 'jacks';
        this.host.onStart?.('jacks', 1);
      }
    }
  }

  /** Spin impulse gathered since the last call, signed, at most one tick's worth. */
  takeFlick(): number {
    const v = Math.max(-FLICK_MAX, Math.min(FLICK_MAX, this.flickAcc));
    if (Math.abs(v) < 0.5) return 0;
    this.flickAcc -= v;
    return Math.round(v);
  }

  held(): { blow: boolean; fire: boolean; tilt: number; jacksMm: number; marver: boolean } {
    let blow = false;
    let fire = false;
    let marver = false;
    let tilt = 0;
    let jacksMm = -1;
    const span = this.host.span();
    for (const p of this.ptrs.values()) {
      if (p.mode === 'blow') blow = true;
      else if (p.mode === 'fire') fire = true;
      else if (p.mode === 'marver') marver = true;
      else if (p.mode === 'tilt') tilt = Math.max(-1, Math.min(1, (p.y - p.y0) / (span * 0.4)));
      else if (p.mode === 'jacks') jacksMm = Math.max(0, this.host.axialMm(p.x, p.y));
    }
    return { blow, fire, tilt, jacksMm, marver };
  }

  /** Where the blowing finger is, for the breath mark under it. */
  breathPoint(): { x: number; y: number } | null {
    for (const p of this.ptrs.values()) if (p.mode === 'blow') return { x: p.x, y: p.y };
    return null;
  }

  get active(): boolean {
    return this.ptrs.size > 0;
  }

  private norm(px: number): number {
    return (px * REF_SPAN) / Math.max(200, this.host.span());
  }

  private addSpin(px: number): void {
    this.flickAcc += this.norm(px) * SPIN_PER_PX;
  }

  private syncFire(): void {
    let fire = false;
    for (const p of this.ptrs.values()) if (p.mode === 'fire') fire = true;
    if (fire !== this.fireOn) {
      this.fireOn = fire;
      this.host.onFireChange?.(fire);
    }
  }
}
