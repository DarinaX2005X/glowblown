// The order as a thing in the room: a vessel of cold glass of the real target shape, standing on
// the pipe axis around the hot drop. It is drawn the way the order is drawn on paper: a thin rim
// along its silhouette broken into eight dashes per side, a dash-dot axis through it. Where the
// hot glass has reached the target wall, that band of the vessel lights up in cold green, so the
// player sees what is filled and what is still missing. It never turns with the pipe.

import * as THREE from 'three';
import { glslRoomReflections } from './glass';

const ROWS = 64;
const SEG = 40;

const vert = /* glsl */ `
attribute float aS;
attribute float aU;
varying float vS;
varying float vU;
varying float vR;
varying vec3 vWorld;
varying vec3 vN;
void main() {
  vS = aS;
  vU = aU;
  vR = length(position.yz);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const frag = /* glsl */ `
uniform sampler2D uReach;
uniform float uAlpha;
uniform float uDone;
uniform float uPx;
uniform vec3 uLine;
uniform vec3 uCold;
uniform vec3 uSoot;
uniform vec3 uCenter;
varying float vS;
varying float vU;
varying float vR;
varying vec3 vWorld;
varying vec3 vN;
${glslRoomReflections}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  if (!gl_FrontFacing) N = -N;
  float c = abs(dot(N, V));
  // distance to the silhouette in pixels, from how fast the facing changes on screen: the outline
  // keeps one width on a phone and a desktop, near and far
  float px = c / max(fwidth(c), 1e-4) * 0.5;
  // dashes around the outline as the eye sees it: sixteen around, eight per side, like the drawing
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 d = vWorld - uCenter;
  float a = atan(dot(d, camU), dot(d, camR) * 0.6);
  float dash = smoothstep(0.17, 0.21, abs(fract(a / 6.2831853 * 16.0) - 0.5));
  float reach = texture2D(uReach, vec2(vU, 0.5)).r;
  // the thin neck where the pipe holds the piece is not drawn: it would be two lines over the drop
  float body = smoothstep(1.9, 2.8, vR);
  float w = 1.25 * uPx;
  // layer 1: the vessel as faint cold glass, a fresnel edge and the window caught on it
  vec3 R = reflect(-V, N);
  float fres = pow(1.0 - c, 3.0);
  vec3 col = vec3(0.62, 0.78, 0.95);
  float alpha = (0.035 + 0.22 * fres) * body;
  float win = windowSeen(vWorld, R) * 0.35 + mouthSeen(vWorld, R) * 0.25;
  col = mix(col, vec3(1.0, 0.9, 0.8), clamp(win, 0.0, 1.0));
  alpha = max(alpha, clamp(win, 0.0, 0.3) * body);
  // layer 2: the drawing line on the silhouette, dashed, the colour of text, on a thin soot halo
  // so it reads over the glow of the hot glass as well as over the dark room
  float core = 1.0 - smoothstep(w, w + 1.0, px);
  float halo = 1.0 - smoothstep(w + 1.0, w + 1.0 + 1.6 * uPx, px);
  float on = dash * body;
  col = mix(col, uSoot, halo * on * 0.9);
  alpha = max(alpha, halo * on * 0.45);
  col = mix(col, uLine, core * on);
  alpha = max(alpha, core * on * 0.92);
  // layer 3: where the hot glass has reached the wall that stretch of the outline becomes solid,
  // wider and cold green, with a glow inside it: drawn over the hot glass
  float lit = reach * body;
  float litCore = (1.0 - smoothstep(w * 1.7, w * 1.7 + 1.0, px)) * lit;
  float litGlow = (1.0 - smoothstep(w * 1.7, w * 1.7 + 6.0 * uPx, px)) * lit;
  col = mix(col, uCold * 0.5, litGlow * (1.0 - litCore) * 0.6);
  alpha = max(alpha, litGlow * 0.4);
  col = mix(col, uCold, litCore);
  alpha = max(alpha, litCore);
  alpha *= uAlpha * (1.0 - 0.6 * uDone);
  gl_FragColor = vec4(col, alpha);
}
`;

const axisFrag = /* glsl */ `
uniform float uAlpha;
uniform vec3 uLine;
varying float vS;
void main() {
  // dash-dot centre line: long dash, gap, dot, gap
  float p = fract(vS);
  float on = step(p, 0.55) + step(0.7, p) * step(p, 0.76);
  gl_FragColor = vec4(uLine * on * 0.32 * uAlpha, 1.0);
}
`;
const axisVert = /* glsl */ `
attribute float aS;
varying float vS;
void main() { vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export class Ghost {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly axis: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private readonly axisMat: THREE.ShaderMaterial;
  private readonly reachData = new Uint8Array(ROWS * 4);
  private readonly reachTex: THREE.DataTexture;
  private readonly reach = new Float32Array(ROWS);
  /** Target profile resampled: axial z and radius (cm). */
  readonly z = new Float32Array(ROWS);
  readonly r = new Float32Array(ROWS);
  length = 0;
  maxR = 0;

  constructor(room: Record<string, THREE.IUniform>) {
    this.reachTex = new THREE.DataTexture(this.reachData, ROWS, 1, THREE.RGBAFormat);
    this.reachTex.magFilter = THREE.LinearFilter;
    this.reachTex.minFilter = THREE.LinearFilter;
    this.reachTex.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        ...room,
        uReach: { value: this.reachTex },
        uAlpha: { value: 1 },
        uDone: { value: 0 },
        uPx: { value: 1 },
        uLine: { value: new THREE.Color('#f4eee6').convertSRGBToLinear() },
        uCold: { value: new THREE.Color('#8fe0c8').convertSRGBToLinear().multiplyScalar(1.5) },
        uSoot: { value: new THREE.Color('#0e0a09').convertSRGBToLinear() },
        uCenter: { value: new THREE.Vector3() },
      },
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      // drawn over the glass like a drawing over a photo: when the hot glass reaches the wall it is
      // inside or on it, and the lit band must still be seen. Only the near half (front faces).
      depthTest: false,
      side: THREE.FrontSide,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.axisMat = new THREE.ShaderMaterial({
      vertexShader: axisVert,
      fragmentShader: axisFrag,
      uniforms: { uAlpha: { value: 1 }, uLine: { value: new THREE.Color('#f4eee6').convertSRGBToLinear() } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.axis = new THREE.Mesh(new THREE.BufferGeometry(), this.axisMat);
    this.axis.frustumCulled = false;
    this.axis.renderOrder = 2;
    this.group.add(this.mesh, this.axis);
  }

  /** Builds the vessel from the order's rings (scene units). */
  setTarget(tz: Float32Array, tr: Float32Array, n: number): void {
    if (n < 2) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    let maxR = 0;
    for (let k = 0; k < ROWS; k++) {
      const u = (k / (ROWS - 1)) * (n - 1);
      const i = Math.min(n - 2, Math.floor(u));
      const t = u - i;
      this.z[k] = tz[i]! + (tz[i + 1]! - tz[i]!) * t;
      this.r[k] = Math.max(0, tr[i]! + (tr[i + 1]! - tr[i]!) * t);
      maxR = Math.max(maxR, this.r[k]!);
    }
    this.r[ROWS - 1] = 0;
    this.maxR = maxR;
    this.length = this.z[ROWS - 1]!;
    // arc length along the meridian, for the dashes
    const s = new Float32Array(ROWS);
    for (let k = 1; k < ROWS; k++) s[k] = s[k - 1]! + Math.hypot(this.z[k]! - this.z[k - 1]!, this.r[k]! - this.r[k - 1]!);
    const total = s[ROWS - 1]! || 1;
    const nv = ROWS * (SEG + 1);
    const pos = new Float32Array(nv * 3);
    const nor = new Float32Array(nv * 3);
    const as = new Float32Array(nv);
    const au = new Float32Array(nv);
    for (let k = 0; k < ROWS; k++) {
      const kp = Math.max(0, k - 1);
      const kn = Math.min(ROWS - 1, k + 1);
      let dz = this.z[kn]! - this.z[kp]!;
      let dr = this.r[kn]! - this.r[kp]!;
      const l = Math.hypot(dz, dr) || 1;
      dz /= l;
      dr /= l;
      for (let j = 0; j <= SEG; j++) {
        const a = (j / SEG) * Math.PI * 2;
        const v = k * (SEG + 1) + j;
        pos[v * 3] = this.z[k]!;
        pos[v * 3 + 1] = Math.cos(a) * this.r[k]!;
        pos[v * 3 + 2] = Math.sin(a) * this.r[k]!;
        nor[v * 3] = -dr;
        nor[v * 3 + 1] = dz * Math.cos(a);
        nor[v * 3 + 2] = dz * Math.sin(a);
        as[v] = s[k]! / total;
        au[v] = k / (ROWS - 1);
      }
    }
    const idx: number[] = [];
    for (let k = 0; k < ROWS - 1; k++)
      for (let j = 0; j < SEG; j++) {
        const a = k * (SEG + 1) + j;
        const b = a + SEG + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aS', new THREE.BufferAttribute(as, 1));
    g.setAttribute('aU', new THREE.BufferAttribute(au, 1));
    g.setIndex(idx);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    // the centre line, a thin strip facing up, a little past both ends
    const x0 = -2;
    const x1 = this.length + 3;
    const w = 0.06;
    const ag = new THREE.BufferGeometry();
    ag.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0, -w, x1, 0, -w, x0, 0, w, x1, 0, w, x0, -w, 0, x1, -w, 0, x0, w, 0, x1, w, 0], 3));
    const dashLen = 2.2;
    ag.setAttribute('aS', new THREE.Float32BufferAttribute([0, (x1 - x0) / dashLen, 0, (x1 - x0) / dashLen, 0, (x1 - x0) / dashLen, 0, (x1 - x0) / dashLen], 1));
    ag.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
    this.axis.geometry.dispose();
    this.axis.geometry = ag;
    this.reach.fill(0);
    this.writeReach();
  }

  /** Lights the bands the piece has reached. radiusAt(z) is the piece radius at z (cm). */
  updateReach(radiusAt: (z: number) => number, k: number): void {
    for (let i = 0; i < ROWS; i++) {
      const tr = this.r[i]!;
      if (tr < 0.6 || this.z[i]! < 0.5) {
        this.reach[i] = this.reach[i]! * (1 - k);
        continue;
      }
      const ratio = radiusAt(this.z[i]!) / tr;
      const want = smoothstep(0.84, 0.96, ratio) * (1 - smoothstep(1.1, 1.3, ratio));
      this.reach[i] = this.reach[i]! + (want - this.reach[i]!) * k;
    }
    this.writeReach();
  }

  /** Lights the bands from the simulation's own comparison (LiveFit.reached, 0..255 per target sample). */
  updateReachFrom(reached: ArrayLike<number>, k: number): void {
    const m = reached.length;
    if (m < 2) return;
    for (let i = 0; i < ROWS; i++) {
      const u = (i / (ROWS - 1)) * (m - 1);
      const a = Math.floor(u);
      const b = Math.min(m - 1, a + 1);
      const want = ((reached[a]! + (reached[b]! - reached[a]!) * (u - a)) / 255) * (this.r[i]! < 0.6 ? 0 : 1);
      this.reach[i] = this.reach[i]! + (want - this.reach[i]!) * k;
    }
    this.writeReach();
  }

  private writeReach(): void {
    for (let i = 0; i < ROWS; i++) {
      const v = Math.round(Math.max(0, Math.min(1, this.reach[i]!)) * 255);
      this.reachData[i * 4] = v;
      this.reachData[i * 4 + 1] = v;
      this.reachData[i * 4 + 2] = v;
      this.reachData[i * 4 + 3] = 255;
    }
    this.reachTex.needsUpdate = true;
  }

  /** World centre of the vessel, for the dashes around its outline. */
  updateCenter(): void {
    this.group.updateWorldMatrix(true, false);
    (this.mat.uniforms['uCenter']!.value as THREE.Vector3).set(this.length * 0.5, 0, 0).applyMatrix4(this.group.matrixWorld);
  }

  /** Render pixels per CSS pixel (pixel ratio times the dynamic resolution), for the line width. */
  setPixel(px: number): void {
    this.mat.uniforms['uPx']!.value = px;
  }

  setAlpha(a: number, done = 0): void {
    this.mat.uniforms['uAlpha']!.value = a;
    this.mat.uniforms['uDone']!.value = done;
    this.axisMat.uniforms['uAlpha']!.value = a * (1 - done);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.axis.geometry.dispose();
    this.mat.dispose();
    this.axisMat.dispose();
    this.reachTex.dispose();
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
