// The scene as the hands and the coach see it: what is under a finger, where things stand on
// screen, the breath zone. Render owns the scene (scene.ts); before its first frame the anchors
// fall back to render's stated framing so the HUD never jumps.

import type { LiveFit, Order, Session, SimView } from '../../../shared/sim';
import type { Sal } from '../sal';
import type { Anchor, AnchorName, Scene, ScenePhase } from '../scene';
import type { Zone } from './gestures';

export type { Anchor, AnchorName };

type Live = { view?(): SimView; fit?(): LiveFit };

export class World {
  width = 1;
  height = 1;

  constructor(readonly scene: Scene) {}

  get sal(): Sal | null {
    return this.scene.sal;
  }

  measure(w: number, h: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
  }

  get portrait(): boolean {
    return this.height > this.width;
  }

  /** Top edge of the breath zone, CSS px: the lower third of a phone, the lower quarter of a desktop. */
  get breathTop(): number {
    return Math.round(this.height * (this.portrait ? 0.64 : 0.74));
  }

  render(session: Session, phase: ScenePhase, fire: boolean): void {
    const live = session as Session & Live;
    const view = live.view?.();
    if (!view) return;
    this.scene.render(view, { phase, fire, fit: live.fit?.() ?? null });
  }

  reset(order: Order): void {
    this.scene.reset(order);
  }

  toSill(): Promise<void> {
    return this.scene.toSill();
  }

  /** Resolves when the outcome has played out (cooling, crack, shards, fall). */
  async settled(): Promise<void> {
    await this.scene.whenSettled();
  }

  anchor(name: AnchorName): Anchor | null {
    const a = this.scene.anchor(name);
    if (a) return a;
    const w = this.width;
    const h = this.height;
    const p = this.portrait;
    // render's framing (notes/render.md): phone glass (50%, 32%), Sal (76%, 50%); desktop glass (42%, 40%), Sal (64%, 56%)
    switch (name) {
      case 'glass':
        return p ? { x: w * 0.5, y: h * 0.32, r: w * 0.16 } : { x: w * 0.42, y: h * 0.4, r: h * 0.12 };
      case 'tip':
        return p ? { x: w * 0.5, y: h * 0.42, r: 12 } : { x: w * 0.47, y: h * 0.52, r: 12 };
      case 'sal':
        return p ? { x: w * 0.76, y: h * 0.5, r: w * 0.12 } : { x: w * 0.64, y: h * 0.56, r: h * 0.08 };
      case 'marver':
        return p ? { x: w * 0.3, y: h * 0.74, r: w * 0.14 } : { x: w * 0.3, y: h * 0.8, r: h * 0.08 };
      case 'pipe':
      case 'mouth':
        return p ? { x: w * 0.3, y: h * 0.2, r: 12 } : { x: w * 0.3, y: h * 0.32, r: 12 };
    }
  }

  /**
   * One gesture per place: below the breath line a thumb always blows (whatever stands behind it:
   * the steel table, Sal's tail), so the main action never turns into something else by accident.
   * Above the line Sal answers, then the glass, then the table on the days that roll on it.
   */
  zoneAt(x: number, y: number, marverDay = false): Zone {
    if (y >= this.breathTop) return 'breath';
    const hit = this.scene.hit(x, y);
    if (hit === 'sal') return 'sal';
    if (hit === 'glass') return 'glass';
    if (hit === 'marver' && marverDay) return 'marver';
    return 'air';
  }

  axialMm(x: number, y: number): number {
    return this.scene.axialMm(x, y);
  }
}
