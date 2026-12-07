// One draw call for many moving parts: every part's vertices live in a single buffer that is
// rewritten each frame, either copied from a swept skin or transformed from a small rigid piece
// (a toe, a lid, the jaw). Sal's whole skin is one batch, both eyes are another.

import * as THREE from 'three';

export type Part = { start: number; count: number; lp: Float32Array; ln: Float32Array };

export class Batch {
  readonly geometry = new THREE.BufferGeometry();
  private pos: Float32Array;
  private nrm: Float32Array;
  private extra = new Map<string, { size: number; data: Float32Array }>();
  private index: number[] = [];
  private used = 0;
  private nm = new THREE.Matrix3();

  constructor(
    private capacity: number,
    extras: Array<[string, number]>
  ) {
    this.pos = new Float32Array(capacity * 3);
    this.nrm = new Float32Array(capacity * 3);
    for (const [name, size] of extras) this.extra.set(name, { size, data: new Float32Array(capacity * size) });
  }

  /** Adds a part; its own attributes (named in extras) are copied once. Returns its handle. */
  add(geo: THREE.BufferGeometry): Part {
    const g = geo;
    const count = g.attributes.position!.count;
    const start = this.used;
    if (start + count > this.capacity) throw new Error('Sal batch is full');
    this.used += count;
    for (const [name, e] of this.extra) {
      const a = g.attributes[name] as THREE.BufferAttribute | undefined;
      if (a) e.data.set((a.array as Float32Array).subarray(0, count * e.size), start * e.size);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(g.index.getX(i) + start);
    else for (let i = 0; i < count; i++) this.index.push(start + i);
    const lp = new Float32Array((g.attributes.position!.array as Float32Array).subarray(0, count * 3));
    const ln = new Float32Array((g.attributes.normal!.array as Float32Array).subarray(0, count * 3));
    return { start, count, lp, ln };
  }

  /** Call once after every part is added. */
  finish(): void {
    this.geometry.setIndex(this.index);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    for (const [name, e] of this.extra) this.geometry.setAttribute(name, new THREE.BufferAttribute(e.data, e.size));
    this.geometry.setDrawRange(0, this.index.length);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
  }

  /** Copies an already posed part (a sweep's arrays) in place. */
  copy(p: Part, pos: Float32Array, nrm: Float32Array): void {
    this.pos.set(pos.subarray(0, p.count * 3), p.start * 3);
    this.nrm.set(nrm.subarray(0, p.count * 3), p.start * 3);
  }

  /** Writes a rigid part posed by m (part space -> batch space). */
  place(p: Part, m: THREE.Matrix4): void {
    const e = m.elements;
    this.nm.getNormalMatrix(m);
    const n = this.nm.elements;
    const { lp, ln, count } = p;
    const pos = this.pos;
    const nrm = this.nrm;
    for (let i = 0; i < count; i++) {
      const x = lp[i * 3]!;
      const y = lp[i * 3 + 1]!;
      const z = lp[i * 3 + 2]!;
      const o = (p.start + i) * 3;
      pos[o] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
      pos[o + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
      pos[o + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
      const a = ln[i * 3]!;
      const b = ln[i * 3 + 1]!;
      const c = ln[i * 3 + 2]!;
      let nx = n[0]! * a + n[3]! * b + n[6]! * c;
      let ny = n[1]! * a + n[4]! * b + n[7]! * c;
      let nz = n[2]! * a + n[5]! * b + n[8]! * c;
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      nx *= l;
      ny *= l;
      nz *= l;
      nrm[o] = nx;
      nrm[o + 1] = ny;
      nrm[o + 2] = nz;
    }
  }

  /** Flags the buffers for upload after a frame's writes. */
  commit(): void {
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** Matrix of `obj` in the space of `root` (root must be an ancestor), from current local matrices. */
export function matrixIn(obj: THREE.Object3D, root: THREE.Object3D, out: THREE.Matrix4): THREE.Matrix4 {
  out.identity();
  let o: THREE.Object3D | null = obj;
  while (o && o !== root) {
    o.updateMatrix();
    out.premultiply(o.matrix);
    o = o.parent;
  }
  return out;
}
