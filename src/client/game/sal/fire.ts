// Sal's fire: a flickering tongue from the mouth to the glass, licks of flame that hit the glass
// and wrap around it before rising, a light that warms the glass and the bench, and grey smoke
// when Sal is out of breath. Everything lives in the mount's space (cm).

import * as THREE from 'three';

const NOISE = /* glsl */ `
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

const pointsVert = /* glsl */ `
attribute float aSize; attribute vec4 aCol;
uniform float uViewH;
varying vec4 vCol;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * projectionMatrix[1][1] * 0.5 * uViewH / max(0.001, -mv.z);
  vCol = aCol;
}`;

const flameFrag = /* glsl */ `
varying vec4 vCol;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float a = 1.0 - d; a *= a;
  gl_FragColor = vec4(vCol.rgb * a * vCol.a, 1.0);
}`;

const smokeFrag = /* glsl */ `
varying vec4 vCol;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  if (d > 1.0) discard;
  float a = (1.0 - d) * vCol.a;
  gl_FragColor = vec4(vCol.rgb, a);
}`;

type P = { p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size: number; seed: number };

class Pool {
  readonly points: THREE.Points;
  readonly list: P[] = [];
  private pos: Float32Array;
  private col: Float32Array;
  private siz: Float32Array;
  readonly mat: THREE.ShaderMaterial;
  constructor(
    readonly max: number,
    frag: string,
    additive: boolean
  ) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.siz = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: pointsVert,
      fragmentShader: frag,
      uniforms: { uViewH: { value: 800 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    const size = new THREE.Vector2();
    this.points.onBeforeRender = (renderer) => {
      const rt = renderer.getRenderTarget();
      this.mat.uniforms.uViewH!.value = rt ? rt.height : renderer.getDrawingBufferSize(size).y;
    };
  }
  private free: P[] = [];
  spawn(p: THREE.Vector3, v: THREE.Vector3, life: number, size: number) {
    if (this.list.length >= this.max) return;
    const q = this.free.pop();
    if (q) {
      q.p.copy(p);
      q.v.copy(v);
      q.age = 0;
      q.life = life;
      q.size = size;
      q.seed = Math.random();
      this.list.push(q);
    } else this.list.push({ p: p.clone(), v: v.clone(), age: 0, life, size, seed: Math.random() });
  }
  /** Removes particle i by swapping in the last one (callers iterate from the end). */
  kill(i: number) {
    const last = this.list.pop()!;
    if (i < this.list.length) {
      this.free.push(this.list[i]!);
      this.list[i] = last;
    } else this.free.push(last);
  }
  write(colour: (q: P, k: number, out: Float32Array, o: number) => number) {
    let n = 0;
    for (const q of this.list) {
      const k = q.age / q.life;
      this.pos[n * 3] = q.p.x;
      this.pos[n * 3 + 1] = q.p.y;
      this.pos[n * 3 + 2] = q.p.z;
      this.siz[n] = colour(q, k, this.col, n * 4);
      n++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const k of ['position', 'aCol', 'aSize']) (g.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

export class Fire {
  readonly group = new THREE.Group();
  private flames: Pool;
  private smoke: Pool;
  private tongue: THREE.Mesh;
  private tongueMat: THREE.ShaderMaterial;
  private flare: THREE.Mesh;
  private flareMat: THREE.MeshBasicMaterial;
  private emitAcc = 0;
  private smokeAcc = 0;
  private time = 0;
  /** 0..1 how strong the flame is now. */
  level = 0;
  /** Seconds the stream has been reaching its target. */
  reach = 0;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private side = new THREE.Vector3();
  private up2 = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private Y = new THREE.Vector3(0, 1, 0);
  rate = 150;

  constructor(
    private light: THREE.PointLight,
    private lightMax: number
  ) {
    this.flames = new Pool(260, flameFrag, true);
    this.smoke = new Pool(60, smokeFrag, false);
    this.smoke.points.renderOrder = 2;
    this.group.add(this.flames.points, this.smoke.points);

    // the tongue: an open cone from the mouth (y = 0) to the glass (y = 1)
    const geo = new THREE.CylinderGeometry(1, 0.16, 1, 18, 10, true);
    geo.translate(0, 0.5, 0);
    this.tongueMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){
          vUv = uv;
          // the stream wavers and swells: a bulge mid-way, a lick that travels along it
          float y = uv.y;
          vec3 p = position;
          float swell = 1.0 + 0.35 * sin(3.14159 * y) + 0.18 * sin(y * 9.0 - uTime * 23.0);
          p.xz *= swell;
          p.x += 0.22 * y * sin(uTime * 13.0 + y * 7.0);
          p.z += 0.18 * y * sin(uTime * 17.0 + y * 5.0 + 1.3);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uLevel;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        ${NOISE}
        void main(){
          float y = vUv.y;
          float n = vnoise(vec3(vUv.x * 7.0, y * 5.0 - uTime * 9.0, uTime * 1.7)) * 0.65
                  + vnoise(vec3(vUv.x * 15.0, y * 11.0 - uTime * 15.0, uTime * 2.3)) * 0.35;
          float facing = abs(dot(normalize(vN), normalize(vV)));
          float core = pow(facing, 1.6);
          float a = core * (0.45 + 0.85 * n) * smoothstep(0.0, 0.06, y) * (1.0 - 0.55 * smoothstep(0.55, 1.0, y));
          a *= smoothstep(0.28, 0.62, n + 0.3 - y * 0.3);
          // a yellow core only right at the mouth, then orange licks going deep red at the edges
          vec3 hot = vec3(3.0, 1.75, 0.45);
          vec3 mid = vec3(2.4, 0.62, 0.08);
          vec3 cool = vec3(1.1, 0.14, 0.02);
          vec3 c = mix(hot, mid, smoothstep(0.0, 0.3, y + (1.0 - facing) * 0.5));
          c = mix(c, cool, smoothstep(0.5, 1.0, y + (1.0 - facing) * 0.3));
          gl_FragColor = vec4(c * a * uLevel, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.tongue = new THREE.Mesh(geo, this.tongueMat);
    this.tongue.frustumCulled = false;
    this.tongue.visible = false;
    this.group.add(this.tongue);

    // a soft splash of light where the flame meets the glass
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    this.flareMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: new THREE.Color(2.4, 0.9, 0.25),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.flareMat);
    this.flare.frustumCulled = false;
    this.flare.visible = false;
    this.group.add(this.flare);
  }

  /**
   * from: mouth, to: aim point, glass: centre and radius to wrap around (radius 0 = free flame),
   * on: whether the stream is fed this frame, camera for the flare billboard.
   */
  update(dt: number, from: THREE.Vector3, to: THREE.Vector3, glassC: THREE.Vector3, glassR: number, on: boolean, smokeOn: boolean, camera: THREE.Camera) {
    this.time += dt;
    this.level += ((on ? 1 : 0) - this.level) * (1 - Math.exp(-dt * (on ? 18 : 10)));
    if (this.level < 0.002) this.level = 0;
    const dist = from.distanceTo(to);
    this.dir.subVectors(to, from).normalize();
    this.side.crossVectors(this.dir, this.Y);
    if (this.side.lengthSq() < 1e-6) this.side.set(1, 0, 0);
    this.side.normalize();
    this.up2.crossVectors(this.side, this.dir).normalize();
    const speed = 70;
    this.reach = on ? this.reach + dt : 0;

    // emit flame licks
    if (on) {
      this.emitAcc += dt * this.rate;
      while (this.emitAcc >= 1) {
        this.emitAcc -= 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.25;
        this.tmp.copy(from).addScaledVector(this.side, Math.cos(a) * r).addScaledVector(this.up2, Math.sin(a) * r);
        const spread = 0.2;
        this.tmp2
          .copy(this.dir)
          .addScaledVector(this.side, (Math.random() - 0.5) * spread * 2)
          .addScaledVector(this.up2, (Math.random() - 0.5) * spread * 2)
          .normalize()
          .multiplyScalar(speed * (0.8 + Math.random() * 0.4));
        this.flames.spawn(this.tmp, this.tmp2, dist / speed + 0.25 + Math.random() * 0.35, 0.8 + Math.random() * Math.random() * 2.2);
      }
    }
    if (smokeOn) {
      this.smokeAcc += dt * 40;
      while (this.smokeAcc >= 1) {
        this.smokeAcc -= 1;
        this.tmp2.copy(this.dir).multiplyScalar(6 + Math.random() * 6).add(this.tmp.set((Math.random() - 0.5) * 3, 4 + Math.random() * 4, (Math.random() - 0.5) * 3));
        this.smoke.spawn(from, this.tmp2, 1.1 + Math.random() * 0.8, 1.0 + Math.random() * 0.6);
      }
    }

    // move flame licks; they hit the glass and slide around it, then rise
    const list = this.flames.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i]!;
      q.age += dt;
      if (q.age >= q.life) {
        this.flames.kill(i);
        continue;
      }
      q.v.y += 38 * dt; // buoyancy
      q.v.multiplyScalar(1 - 1.6 * dt);
      q.p.addScaledVector(q.v, dt);
      if (glassR > 0) {
        this.tmp.subVectors(q.p, glassC);
        const d = this.tmp.length();
        const shell = glassR * 1.08;
        if (d < shell) {
          this.tmp.multiplyScalar(1 / Math.max(d, 1e-4));
          q.p.copy(glassC).addScaledVector(this.tmp, shell);
          const vn = q.v.dot(this.tmp);
          if (vn < 0) q.v.addScaledVector(this.tmp, -vn * 1.05);
          q.v.y += 30 * dt;
          q.size *= 1 + dt * 2.5;
        }
      }
    }
    this.flames.write((q, k, out, o) => {
      // yellow at the mouth, orange, deep red, gone
      const a = k < 0.25 ? k / 0.25 : 1;
      const r = 3.0 - 0.7 * a - 1.4 * Math.max(0, k - 0.45);
      const g = 1.7 - 1.15 * a - 0.5 * Math.max(0, k - 0.45);
      const b = 0.42 - 0.38 * a;
      const fade = (1 - k) * (1 - k) * Math.min(1, q.age * 25) * (0.55 + 0.45 * this.level);
      out[o] = Math.max(0, r);
      out[o + 1] = Math.max(0, g);
      out[o + 2] = Math.max(0, b);
      out[o + 3] = fade * 0.55;
      return q.size * (0.6 + 1.6 * k);
    });

    const sl = this.smoke.list;
    for (let i = sl.length - 1; i >= 0; i--) {
      const q = sl[i]!;
      q.age += dt;
      if (q.age >= q.life) {
        this.smoke.kill(i);
        continue;
      }
      q.v.y += 6 * dt;
      q.v.multiplyScalar(1 - 1.2 * dt);
      q.p.addScaledVector(q.v, dt);
    }
    this.smoke.write((q, k, out, o) => {
      out[o] = 0.09;
      out[o + 1] = 0.085;
      out[o + 2] = 0.085;
      out[o + 3] = Math.sin(Math.PI * Math.min(1, k * 1.4)) * 0.42;
      return q.size * (1 + 3 * k);
    });

    // the tongue
    const L = this.level;
    this.tongue.visible = L > 0.01;
    if (this.tongue.visible) {
      const len = Math.max(0.5, dist - glassR * 0.55);
      this.q.setFromUnitVectors(this.Y, this.dir);
      this.tongue.position.copy(from);
      this.tongue.quaternion.copy(this.q);
      const rad = Math.max(0.6, glassR * 0.75);
      this.tongue.scale.set(rad, len * (0.55 + 0.45 * Math.min(1, this.reach * 9 + (on ? 0 : 1))), rad);
      this.tongueMat.uniforms.uTime!.value = this.time;
      this.tongueMat.uniforms.uLevel!.value = L;
    }
    this.flare.visible = L > 0.01 && glassR > 0;
    if (this.flare.visible) {
      this.flare.position.copy(to).addScaledVector(this.dir, -glassR * 0.85);
      this.flare.quaternion.copy(camera.quaternion);
      this.group.parent?.getWorldQuaternion(this.q);
      this.flare.quaternion.premultiply(this.q.invert());
      const s = glassR * 3.2 * (0.85 + 0.15 * Math.sin(this.time * 31));
      this.flare.scale.set(s, s, s);
      this.flareMat.opacity = L * 0.8;
    }

    // light on the glass, the bench and Sal's face
    const flick = 0.82 + 0.12 * Math.sin(this.time * 37) + 0.08 * Math.sin(this.time * 23 + 1.1);
    this.light.intensity = this.lightMax * L * flick;
    if (this.light.parent && this.group.parent) {
      this.tmp.copy(to).addScaledVector(this.dir, -glassR * 1.02);
      this.group.parent.localToWorld(this.tmp);
      this.light.parent.worldToLocal(this.tmp);
      this.light.position.copy(this.tmp);
    }
    this.light.color.setRGB(1, 0.55 + 0.06 * Math.sin(this.time * 19), 0.22);
  }

  get active(): boolean {
    return this.level > 0 || this.flames.list.length > 0 || this.smoke.list.length > 0;
  }

  dispose() {
    this.flames.dispose();
    this.smoke.dispose();
    this.tongue.geometry.dispose();
    this.tongueMat.dispose();
    this.flare.geometry.dispose();
    this.flareMat.map?.dispose();
    this.flareMat.dispose();
  }
}
