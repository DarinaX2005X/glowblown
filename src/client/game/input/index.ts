// Binds the thumb and the keyboard to one set of intents. The touch layer covers the scene under
// the HUD; HUD buttons sit above it and keep their own clicks.

import { NO_INTENTS, type Intents, type Technique } from './controls';
import { Gestures, type GestureKind } from './gestures';
import { Keys } from './keys';
import type { World } from './world';

export type InputHost = {
  world: World;
  enabled(): ReadonlySet<Technique>;
  /** false before a piece starts and after Finish: gestures are ignored. */
  playing(): boolean;
  onStart(kind: GestureKind, power: number): void;
  onFireChange(on: boolean): void;
  onFinish(): void;
  onMute(): void;
  onRetry(): void;
  /** Any first touch or key: unlocks sound, starts the clock. */
  onFirstGesture(): void;
  /** Current spin of the pipe, rad/s, unsigned (held keys keep a working turn). */
  spinSpeed?(): number;
};

export class Input {
  readonly gestures: Gestures;
  readonly keys: Keys;
  private finishWanted = false;
  private detach: Array<() => void> = [];
  private fireTouch = false;
  private fireKey = false;
  private fireOn = false;

  constructor(private host: InputHost) {
    const world = host.world;
    this.gestures = new Gestures({
      zoneAt: (x, y) => world.zoneAt(x, y, host.enabled().has('marver')),
      axialMm: (x, y) => world.axialMm(x, y),
      enabled: () => host.enabled(),
      span: () => Math.min(world.width, world.height),
      onStart: (k, p) => host.onStart(k, p),
      onFireChange: (on) => {
        this.fireTouch = on;
        this.syncFire();
      },
    });
    this.keys = new Keys({
      playing: () => host.playing(),
      onFinish: () => {
        this.finishWanted = true;
        host.onFinish();
      },
      onMute: () => host.onMute(),
      onRetry: () => host.onRetry(),
      onFireChange: (on) => {
        this.fireKey = on;
        this.syncFire();
      },
      onStart: (k, p) => {
        host.onFirstGesture();
        host.onStart(k, p);
      },
      spinSpeed: () => host.spinSpeed?.() ?? 0,
    });
  }

  /** Pointer events on the touch layer; keys on the window. */
  attach(layer: HTMLElement): void {
    const rect = () => layer.getBoundingClientRect();
    const down = (e: PointerEvent) => {
      if (!this.host.playing()) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      layer.setPointerCapture?.(e.pointerId);
      this.host.onFirstGesture();
      const r = rect();
      this.gestures.down(e.pointerId, e.clientX - r.left, e.clientY - r.top, performance.now());
    };
    const move = (e: PointerEvent) => {
      const r = rect();
      this.gestures.move(e.pointerId, e.clientX - r.left, e.clientY - r.top, performance.now());
    };
    const up = (e: PointerEvent) => {
      const r = rect();
      this.gestures.up(e.pointerId, e.clientX - r.left, e.clientY - r.top, performance.now());
    };
    const cancel = (e: PointerEvent) => this.gestures.cancel(e.pointerId);
    const wheel = (e: WheelEvent) => {
      if (!this.host.playing()) return;
      e.preventDefault();
      this.host.onFirstGesture();
      // a wheel notch turns the pipe a little, like rolling it on the rails
      const px = Math.max(-120, Math.min(120, -e.deltaY * 0.6));
      const r = rect();
      this.gestures.down(-1, r.width / 2, r.height / 3, performance.now());
      this.gestures.move(-1, r.width / 2 + px, r.height / 3, performance.now() + 16);
      this.gestures.cancel(-1);
    };
    const menu = (e: Event) => e.preventDefault();
    layer.addEventListener('pointerdown', down);
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', cancel);
    layer.addEventListener('lostpointercapture', cancel);
    layer.addEventListener('wheel', wheel, { passive: false });
    layer.addEventListener('contextmenu', menu);
    const hide = () => {
      if (document.hidden) this.releaseAll();
    };
    document.addEventListener('visibilitychange', hide);
    this.detach.push(this.keys.attach(window), () => {
      layer.removeEventListener('pointerdown', down);
      layer.removeEventListener('pointermove', move);
      layer.removeEventListener('pointerup', up);
      layer.removeEventListener('pointercancel', cancel);
      layer.removeEventListener('lostpointercapture', cancel);
      layer.removeEventListener('wheel', wheel);
      layer.removeEventListener('contextmenu', menu);
      document.removeEventListener('visibilitychange', hide);
    });
  }

  dispose(): void {
    for (const d of this.detach) d();
    this.detach = [];
  }

  /** Every frame: still fingers on the glass become jaws, held keys push the spin. */
  frame(nowMs: number): void {
    this.gestures.tick(nowMs);
    this.keys.tick(nowMs);
  }

  intents(): Intents {
    if (!this.host.playing()) return NO_INTENTS;
    const g = this.gestures.held();
    const k = this.keys.state();
    const done = this.finishWanted;
    return {
      blow: g.blow || k.blow,
      fire: this.fireOn,
      tilt: g.tilt !== 0 ? g.tilt : k.tilt,
      jacksMm: g.jacksMm,
      marver: g.marver || k.marver,
      done,
    };
  }

  takeFlick(): number {
    return this.gestures.takeFlick() + this.keys.takeFlick();
  }

  requestFinish(): void {
    this.finishWanted = true;
  }

  /** New attempt or end of one: nothing stays held. */
  reset(): void {
    this.finishWanted = false;
    this.releaseAll();
  }

  releaseAll(): void {
    this.gestures.cancelAll();
    this.keys.releaseAll();
    this.fireTouch = false;
    this.fireKey = false;
    this.syncFire();
  }

  private syncFire(): void {
    const on = this.fireTouch || this.fireKey;
    if (on === this.fireOn) return;
    this.fireOn = on;
    this.host.onFireChange(on);
  }
}
