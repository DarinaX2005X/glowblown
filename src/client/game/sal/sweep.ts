// A soft body swept along a curve: elliptic rings on a Catmull-Rom spline through control points,
// rewritten in place every frame. Sal's head, body and tail are one sweep, so the skin bends
// continuously when the spine moves; legs are small sweeps of the same kind.

import * as THREE from 'three';

export type RingLayout = {
  /** Segment index per ring (control point k to k+1). */
  seg: Int32Array;
  /** Parameter 0..1 inside the segment per ring. */
  t: Float32Array;
};

/** Spreads n rings over the control polyline by rest length (denser where `weight` > 1). */
export function layoutRings(rest: THREE.Vector3[], n: number, weight?: (seg: number) => number): RingLayout {
  const lens: number[] = [];
  let total = 0;
  for (let k = 0; k < rest.length - 1; k++) {
    const l = rest[k]!.distanceTo(rest[k + 1]!) * (weight ? weight(k) : 1);
    lens.push(l);
    total += l;
  }
  const seg = new Int32Array(n);
  const t = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = (i / (n - 1)) * total;
    let k = 0;
    while (k < lens.length - 1 && s > lens[k]!) {
      s -= lens[k]!;
      k++;
    }
    seg[i] = k;
    t[i] = Math.min(1, s / (lens[k] || 1));
  }
  return { seg, t };
}

/** Uniform Catmull-Rom point and derivative on one axis. */
function cr(a0: number, a1: number, a2: number, a3: number, s: number, s2: number, s3: number): number {
  return 0.5 * (2 * a1 + (a2 - a0) * s + (2 * a0 - 5 * a1 + 4 * a2 - a3) * s2 + (3 * a1 - a0 - 3 * a2 + a3) * s3);
}
function crd(a0: number, a1: number, a2: number, a3: number, s: number, s2: number): number {
  return 0.5 * (a2 - a0 + 2 * (2 * a0 - 5 * a1 + 4 * a2 - a3) * s + 3 * (3 * a1 - a0 - 3 * a2 + a3) * s2);
}

export class Sweep {
  readonly geometry = new THREE.BufferGeometry();
  readonly rings: number;
  readonly sides: number;
  /** Ring centres after the last update (for attaching things to the skin). */
  readonly centers: THREE.Vector3[];
  readonly tangents: THREE.Vector3[];
  readonly ups: THREE.Vector3[];
  readonly rights: THREE.Vector3[];
  readonly pos: Float32Array;
  readonly nrm: Float32Array;
  private cosA: Float32Array;
  private sinA: Float32Array;
  private avgR: Float32Array;
  private p0 = new THREE.Vector3();
  private p3 = new THREE.Vector3();

  constructor(
    readonly layout: RingLayout,
    sides: number,
    /** Texture coordinate along the body per ring (spot map). */
    uOf: (ring: number) => number,
    /** Texture v range (0..1 around the ring by default). */
    vRange: [number, number] = [0, 1]
  ) {
    this.rings = layout.seg.length;
    this.sides = sides;
    const verts = this.rings * (sides + 1);
    this.pos = new Float32Array(verts * 3);
    this.nrm = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    this.cosA = new Float32Array(sides + 1);
    this.sinA = new Float32Array(sides + 1);
    this.avgR = new Float32Array(this.rings);
    for (let j = 0; j <= sides; j++) {
      // seam on the belly
      const a = -Math.PI / 2 + (j / sides) * Math.PI * 2;
      this.cosA[j] = Math.cos(a);
      this.sinA[j] = Math.sin(a);
    }
    for (let i = 0; i < this.rings; i++) {
      const u = uOf(i);
      for (let j = 0; j <= sides; j++) {
        const o = (i * (sides + 1) + j) * 2;
        uv[o] = u;
        uv[o + 1] = vRange[0] + (vRange[1] - vRange[0]) * (j / sides);
      }
    }
    const index: number[] = [];
    for (let i = 0; i < this.rings - 1; i++)
      for (let j = 0; j < sides; j++) {
        const a = i * (sides + 1) + j;
        const b = a + sides + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aBody', new THREE.BufferAttribute(uv, 2));
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
    this.centers = Array.from({ length: this.rings }, () => new THREE.Vector3());
    this.tangents = Array.from({ length: this.rings }, () => new THREE.Vector3());
    this.ups = Array.from({ length: this.rings }, () => new THREE.Vector3());
    this.rights = Array.from({ length: this.rings }, () => new THREE.Vector3());
  }

  /**
   * Rebuilds the skin. ctrl: spine points; up: an up vector per control point (sets the ellipse
   * orientation); w, hTop, hBot: half-width, upper and lower half-height per ring.
   */
  update(ctrl: THREE.Vector3[], up: THREE.Vector3[], w: Float32Array, hTop: Float32Array, hBot: Float32Array) {
    const n = ctrl.length;
    const { seg, t } = this.layout;
    const sides = this.sides;
    for (let i = 0; i < this.rings; i++) {
      const k = seg[i]!;
      const s = t[i]!;
      const P1 = ctrl[k]!;
      const P2 = ctrl[k + 1]!;
      const P0 = k > 0 ? ctrl[k - 1]! : this.p0.copy(P1).multiplyScalar(2).sub(P2);
      const P3 = k + 2 < n ? ctrl[k + 2]! : this.p3.copy(P2).multiplyScalar(2).sub(P1);
      const s2 = s * s;
      const s3 = s2 * s;
      const C = this.centers[i]!;
      const T = this.tangents[i]!;
      C.set(cr(P0.x, P1.x, P2.x, P3.x, s, s2, s3), cr(P0.y, P1.y, P2.y, P3.y, s, s2, s3), cr(P0.z, P1.z, P2.z, P3.z, s, s2, s3));
      T.set(crd(P0.x, P1.x, P2.x, P3.x, s, s2), crd(P0.y, P1.y, P2.y, P3.y, s, s2), crd(P0.z, P1.z, P2.z, P3.z, s, s2));
      if (T.lengthSq() < 1e-10) T.subVectors(P2, P1);
      T.normalize();
      const U = this.ups[i]!.copy(up[k]!).lerp(up[k + 1]!, s);
      U.addScaledVector(T, -U.dot(T)).normalize();
      this.rights[i]!.crossVectors(T, U);
      this.avgR[i] = (w[i]! + 0.5 * (hTop[i]! + hBot[i]!)) * 0.5;
    }
    const pos = this.pos;
    const nrm = this.nrm;
    for (let i = 0; i < this.rings; i++) {
      const C = this.centers[i]!;
      const T = this.tangents[i]!;
      const U = this.ups[i]!;
      const S = this.rights[i]!;
      const ip = Math.max(0, i - 1);
      const inx = Math.min(this.rings - 1, i + 1);
      const ds = this.centers[inx]!.distanceTo(this.centers[ip]!) || 1e-4;
      const slope = (this.avgR[inx]! - this.avgR[ip]!) / ds;
      const wi = Math.max(1e-4, w[i]!);
      const ht = Math.max(1e-4, hTop[i]!);
      const hb = Math.max(1e-4, hBot[i]!);
      // plain scalar math: this loop runs for every skin vertex every frame
      const cx = C.x, cy = C.y, cz = C.z;
      const sx = S.x, sy = S.y, sz = S.z;
      const ux = U.x, uy = U.y, uz = U.z;
      const tx = T.x * slope, ty = T.y * slope, tz = T.z * slope;
      const iw = 1 / wi;
      for (let j = 0; j <= sides; j++) {
        const c = this.cosA[j]!;
        const sn = this.sinA[j]!;
        const h = sn > 0 ? ht : hb;
        const o = (i * (sides + 1) + j) * 3;
        const a = wi * c;
        const b = h * sn;
        pos[o] = cx + sx * a + ux * b;
        pos[o + 1] = cy + sy * a + uy * b;
        pos[o + 2] = cz + sz * a + uz * b;
        const p = c * iw;
        const q = sn / h;
        let nx = sx * p + ux * q;
        let ny = sy * p + uy * q;
        let nz = sz * p + uz * q;
        let l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx = nx * l - tx;
        ny = ny * l - ty;
        nz = nz * l - tz;
        l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nrm[o] = nx * l;
        nrm[o + 1] = ny * l;
        nrm[o + 2] = nz * l;
      }
    }
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
  }
}
