// The scene as the hands and the coach see it: what is under a finger, where things stand on
// screen. Render owns the scene; this wrapper reads its contract (notes/render.md) and falls back
// to plain screen geometry for anything the scene does not offer yet.

import type { Order, Outcome, SimState } from '../../../shared/sim';
import type { Sal } from '../sal';
import type { Scene } from '../scene';
import type { Zone } from './gestures';

export type AnchorName = 'glass' | 'tip' | 'sal' | 'pipe' | 'marver' | 'mouth';
export type Anchor = { x: number; y: number; r: number };
export type ScenePhase = 'idle' | 'play' | 'cooling' | 'done';
export type SceneView = { phase?: ScenePhase; fire?: boolean };

/** What play uses from render's Scene. Every member is optional until render ships it. */
type SceneContract = {
  render(state: SimState, view?: SceneView): void;
  hit(x: number, y: number): 'sal' | 'glass' | 'marver' | 'pipe' | null;
  axialMm(x: number, y: number): number;
  anchor(name: AnchorName): Anchor | null;
  reset(order: Order): void;
  toSill(): Promise<void>;
  whenSettled(): Promise<Outcome>;
  sal: Sal | null;
};

export class World {
  private c: Partial<SceneContract>;
  width = 1;
  height = 1;

  constructor(readonly scene: Scene) {
    this.c = scene as unknown as Partial<SceneContract>;
  }

  get sal(): Sal | null {
    return this.c.sal ?? null;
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

  render(state: SimState, view: SceneView): void {
    if (this.c.render) this.c.render(state, view);
  }

  reset(order: Order): void {
    this.c.reset?.(order);
  }

  async toSill(): Promise<void> {
    if (this.c.toSill) await this.c.toSill();
  }

  /** Resolves when the outcome animation (cooling, crack, fall) has played. */
  async settled(state: SimState): Promise<void> {
    if (this.c.whenSettled) {
      await this.c.whenSettled();
      return;
    }
    // without the scene's own timing: a breath for the cooling to read
    await new Promise((r) => setTimeout(r, state.outcome === 'intact' || state.outcome === 'cracked' ? 1800 : 900));
  }

  anchor(name: AnchorName): Anchor | null {
    const a = this.c.anchor?.(name);
    if (a) return a;
    const w = this.width;
    const h = this.height;
    const p = this.portrait;
    // render's stated framing (notes/render.md): phone glass at (50%, 32%), Sal at (76%, 50%);
    // desktop glass at (42%, 40%), Sal at (64%, 56%)
    switch (name) {
      case 'glass':
        return p ? { x: w * 0.5, y: h * 0.32, r: w * 0.16 } : { x: w * 0.42, y: h * 0.4, r: h * 0.12 };
      case 'tip':
        return p ? { x: w * 0.5, y: h * 0.42, r: 12 } : { x: w * 0.47, y: h * 0.52, r: 12 };
      case 'pipe':
        return p ? { x: w * 0.3, y: h * 0.2, r: 12 } : { x: w * 0.3, y: h * 0.32, r: 12 };
      case 'sal':
        return p ? { x: w * 0.76, y: h * 0.5, r: w * 0.12 } : { x: w * 0.64, y: h * 0.56, r: h * 0.08 };
      case 'marver':
        return p ? { x: w * 0.3, y: h * 0.74, r: w * 0.14 } : { x: w * 0.3, y: h * 0.8, r: h * 0.08 };
      case 'mouth':
        return p ? { x: w * 0.3, y: h * 0.2, r: 10 } : { x: w * 0.3, y: h * 0.32, r: 10 };
    }
  }

  zoneAt(x: number, y: number): Zone {
    const hit = this.c.hit ? this.c.hit(x, y) : this.fallbackHit(x, y);
    if (hit === 'sal') return 'sal';
    if (y >= this.breathTop) return hit === 'marver' ? 'marver' : 'breath';
    if (hit === 'glass') return 'glass';
    return 'air';
  }

  axialMm(x: number, y: number): number {
    if (this.c.axialMm) return this.c.axialMm(x, y);
    const pipe = this.anchor('pipe');
    const glass = this.anchor('glass');
    if (!pipe || !glass) return 0;
    const dx = glass.x - pipe.x;
    const dy = glass.y - pipe.y;
    const t = ((x - pipe.x) * dx + (y - pipe.y) * dy) / (dx * dx + dy * dy || 1);
    return Math.max(0, Math.min(600, (t - 0.6) * 150));
  }

  private fallbackHit(x: number, y: number): 'sal' | 'glass' | null {
    const sal = this.anchor('sal');
    if (sal && Math.hypot(x - sal.x, y - sal.y) < Math.max(44, sal.r)) return 'sal';
    const g = this.anchor('glass');
    if (g && Math.hypot(x - g.x, y - g.y) < g.r * 1.4) return 'glass';
    return null;
  }
}
