// Critically damped springs: Sal is heavy and soft, it eases into every pose without overshoot
// (DESIGN: hot things flow). Interrupting a spring keeps its velocity, so reactions blend.

import * as THREE from 'three';

export class Spring {
  v = 0;
  constructor(
    public x: number,
    /** Angular frequency, 1/s: about 4 / settle time. */
    public w: number
  ) {}
  step(target: number, dt: number, w = this.w): number {
    // exact integration of x'' = -w^2 (x - target) - 2 w x'
    const e = Math.exp(-w * dt);
    const d = this.x - target;
    const c = this.v + w * d;
    this.x = target + (d + c * dt) * e;
    this.v = (this.v - c * w * dt) * e;
    return this.x;
  }
}

export class Spring3 {
  v = new THREE.Vector3();
  private c = new THREE.Vector3();
  private d = new THREE.Vector3();
  constructor(
    public x: THREE.Vector3,
    public w: number
  ) {}
  step(target: THREE.Vector3, dt: number, w = this.w): THREE.Vector3 {
    const e = Math.exp(-w * dt);
    this.d.copy(this.x).sub(target);
    this.c.copy(this.v).addScaledVector(this.d, w);
    this.x.copy(target).addScaledVector(this.d, e).addScaledVector(this.c, dt * e);
    this.v.addScaledVector(this.c, -w * dt).multiplyScalar(e);
    return this.x;
  }
}

/** Small deterministic noise for idle drift (sum of incommensurate sines). */
export function drift(t: number, seed: number): number {
  return (
    Math.sin(t * 0.61 + seed * 1.7) * 0.5 + Math.sin(t * 1.13 + seed * 3.1) * 0.3 + Math.sin(t * 2.39 + seed * 5.3) * 0.2
  );
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
