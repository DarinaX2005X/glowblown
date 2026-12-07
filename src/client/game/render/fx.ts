// Small things that move by themselves: embers rising out of the furnace mouth, sparks where hot
// glass meets steel or bursts, shards of a popped bubble or a shattered piece (glass that cools
// from orange to clear as it lands), and the puddle a fallen gather spreads into.

import * as THREE from 'three';
import { glslHeat } from './heat';

type Particle = { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; heat: number };
type Shard = { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; s: number; rest: boolean };

const shardMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz;
      vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform samplerCube uEnv; uniform float uHeat; uniform vec3 uTint; varying vec3 vN; varying vec3 vW;
      ${glslHeat()}
      void main(){ vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N;
        float F = 0.08 + 0.92 * pow(1.0 - abs(dot(N, V)), 4.0);
        vec3 R = reflect(-V, N);
        vec3 env = textureCube(uEnv, vec3(-R.x, R.yz)).rgb;
        vec3 c = env * F * 1.8 + uTint * 0.02 + glowChroma(uHeat) * glowIntensity(uHeat) * 0.8;
        gl_FragColor = vec4(c, 1.0); }`,
    uniforms: { uEnv: { value: null }, uHeat: { value: 25 }, uTint: { value: new THREE.Color(0.8, 0.93, 0.88) } },
    side: THREE.DoubleSide,
  });

const puddleMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float uHeat; uniform float uSpread; varying vec2 vUv;
      ${glslHeat()}
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float a = atan(p.y, p.x);
        float edge = 0.62 + 0.1 * sin(a * 5.0 + 1.3) + 0.06 * sin(a * 11.0);
        float r = length(p) / (edge * uSpread);
        if (r > 1.0) discard;
        float thick = 1.0 - r * r;
        vec3 c = glowChroma(uHeat - (1.0 - thick) * 120.0) * glowIntensity(uHeat - (1.0 - thick) * 120.0) * (0.4 + 0.8 * thick);
        c += vec3(0.03, 0.045, 0.04) * thick + vec3(0.25, 0.3, 0.32) * smoothstep(0.85, 1.0, r) * 0.25;
        gl_FragColor = vec4(c, 1.0);
      }`,
    uniforms: { uHeat: { value: 1000 }, uSpread: { value: 0.2 } },
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

export class Fx {
  readonly embers: THREE.Points;
  readonly sparks: THREE.Points;
  readonly shards: THREE.InstancedMesh;
  readonly puddle: THREE.Mesh;
  private readonly emberData: Particle[] = [];
  private readonly sparkData: Particle[] = [];
  private shardData: Shard[] = [];
  private shardHeat = 25;
  private readonly shardMaterial = shardMat();
  private readonly puddleMaterial = puddleMat();
  private puddleT = -1;
  private puddleHeat = 25;
  /** Furnace mouth: where embers come from, and the way it faces. */
  readonly mouth = new THREE.Vector3();
  readonly mouthDir = new THREE.Vector3(0, 0, 1);
  /** Surfaces things land on: y of the floor, and the table box. */
  floorY = -60;
  table = new THREE.Box3();
  emberRate = 1.4;
  sparkScale = 1;
  private readonly m4 = new THREE.Matrix4();
  private readonly v3 = new THREE.Vector3();
  private readonly dq = new THREE.Quaternion();
  private readonly eul = new THREE.Euler();

  constructor(scene: THREE.Scene, sprite: THREE.Texture, env: THREE.Texture) {
    const mk = (n: number, size: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const p = new THREE.Points(
        g,
        new THREE.PointsMaterial({ size, map: sprite, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })
      );
      p.frustumCulled = false;
      scene.add(p);
      return p;
    };
    this.embers = mk(70, 1.6);
    for (let i = 0; i < 70; i++) this.emberData.push({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), life: 0, max: 1, heat: 1 });
    this.sparks = mk(240, 0.9);
    for (let i = 0; i < 240; i++) this.sparkData.push({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), life: 0, max: 1, heat: 1 });

    const shardGeo = new THREE.BufferGeometry();
    shardGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0.1, 0.2, 0.3, 1.1, -0.1, -0.2, 0.5, 0.15, 0.9, 0.7, 0.05], 3));
    shardGeo.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2]);
    shardGeo.computeVertexNormals();
    this.shardMaterial.uniforms['uEnv']!.value = env;
    this.shards = new THREE.InstancedMesh(shardGeo, this.shardMaterial, 140);
    this.shards.count = 0;
    this.shards.visible = false;
    this.shards.frustumCulled = false;
    scene.add(this.shards);

    this.puddle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.puddleMaterial);
    this.puddle.visible = false;
    this.puddle.frustumCulled = false;
    scene.add(this.puddle);
  }

  spark(p: THREE.Vector3, v: THREE.Vector3, life: number, heat = 1): void {
    for (const s of this.sparkData)
      if (s.life <= 0) {
        s.p.copy(p);
        s.v.copy(v);
        s.life = s.max = life;
        s.heat = heat;
        return;
      }
  }

  burstSparks(p: THREE.Vector3, n: number, speed: number, up = 0.5, heat = 1): void {
    const count = Math.round(n * this.sparkScale);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * up + (1 - up) * (Math.random() - 0.5), Math.random() - 0.5)
        .normalize()
        .multiplyScalar(speed * (0.4 + Math.random()));
      this.spark(p, v, 0.35 + Math.random() * 0.9, heat);
    }
  }

  spawnShards(points: THREE.Vector3[], center: THREE.Vector3, speed: number, heat: number, tint: THREE.Color): void {
    this.shardData = [];
    this.shardHeat = heat;
    (this.shardMaterial.uniforms['uTint']!.value as THREE.Color).copy(tint);
    const n = Math.min(140, points.length);
    for (let i = 0; i < n; i++) {
      const p = points[i]!;
      const dir = p.clone().sub(center).normalize();
      const v = dir.multiplyScalar(speed * (0.5 + Math.random())).add(new THREE.Vector3((Math.random() - 0.5) * 8, Math.random() * 14, (Math.random() - 0.5) * 8));
      this.shardData.push({
        p: p.clone(),
        v,
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)),
        w: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14),
        s: 0.3 + Math.random() * 0.7,
        rest: false,
      });
    }
    this.shards.count = n;
    this.shards.visible = n > 0;
  }

  startPuddle(at: THREE.Vector3, heat: number, size: number): void {
    this.puddle.visible = true;
    this.puddle.position.copy(at);
    this.puddle.scale.set(size, 1, size);
    this.puddleT = 0;
    this.puddleHeat = heat;
  }

  clear(): void {
    this.shardData = [];
    this.shards.count = 0;
    this.shards.visible = false;
    this.puddle.visible = false;
    this.puddleT = -1;
    for (const s of this.sparkData) s.life = 0;
  }

  update(dt: number, time: number, embersOn: boolean): void {
    // embers drifting up out of the furnace mouth
    // nothing alive: nothing to upload or draw (most of the time for sparks, always on low for embers)
    const ep = (this.embers.geometry.attributes['position'] as THREE.BufferAttribute).array as Float32Array;
    const ec = (this.embers.geometry.attributes['color'] as THREE.BufferAttribute).array as Float32Array;
    let embersAlive = 0;
    for (let i = 0; i < this.emberData.length; i++) {
      const e = this.emberData[i]!;
      if (e.life <= 0) {
        if (embersOn && Math.random() < dt * this.emberRate) {
          e.p.copy(this.mouth).addScaledVector(this.mouthDir, 2);
          e.p.x += (Math.random() - 0.5) * 14;
          e.p.y += (Math.random() - 0.1) * 10;
          e.p.z += (Math.random() - 0.5) * 6;
          e.v.copy(this.mouthDir).multiplyScalar(3 + Math.random() * 5);
          e.v.x += (Math.random() - 0.5) * 3;
          e.v.y += 7 + Math.random() * 8;
          e.life = e.max = 2.5 + Math.random() * 3;
        } else {
          ep[i * 3 + 1] = -9999;
          continue;
        }
      }
      embersAlive++;
      e.life -= dt;
      e.v.x += (Math.sin(time * 2 + i) * 3 - e.v.x * 0.3) * dt;
      e.p.addScaledVector(e.v, dt);
      const k = Math.max(0, e.life / e.max);
      ep[i * 3] = e.p.x;
      ep[i * 3 + 1] = e.p.y;
      ep[i * 3 + 2] = e.p.z;
      ec[i * 3] = 3.2 * k;
      ec[i * 3 + 1] = 1.0 * k * k;
      ec[i * 3 + 2] = 0.18 * k * k;
    }
    this.embers.visible = embersAlive > 0;
    if (embersAlive > 0) {
      (this.embers.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
      (this.embers.geometry.attributes['color'] as THREE.BufferAttribute).needsUpdate = true;
    }
    // sparks
    const sp = (this.sparks.geometry.attributes['position'] as THREE.BufferAttribute).array as Float32Array;
    const sc = (this.sparks.geometry.attributes['color'] as THREE.BufferAttribute).array as Float32Array;
    let sparksAlive = 0;
    for (let i = 0; i < this.sparkData.length; i++) {
      const s = this.sparkData[i]!;
      if (s.life <= 0) {
        sp[i * 3 + 1] = -9999;
        continue;
      }
      sparksAlive++;
      s.life -= dt;
      s.v.y -= 90 * dt;
      s.v.multiplyScalar(1 - 1.1 * dt);
      s.p.addScaledVector(s.v, dt);
      const ground = this.groundAt(s.p);
      if (s.p.y < ground) {
        s.p.y = ground;
        s.v.y *= -0.35;
        s.v.x *= 0.6;
        s.v.z *= 0.6;
      }
      const k = Math.max(0, s.life / s.max);
      sp[i * 3] = s.p.x;
      sp[i * 3 + 1] = s.p.y;
      sp[i * 3 + 2] = s.p.z;
      sc[i * 3] = 4.0 * k * s.heat;
      sc[i * 3 + 1] = (1.6 * k * k + 0.1) * s.heat;
      sc[i * 3 + 2] = 0.4 * k * k * k * s.heat;
    }
    this.sparks.visible = sparksAlive > 0;
    if (sparksAlive > 0) {
      (this.sparks.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
      (this.sparks.geometry.attributes['color'] as THREE.BufferAttribute).needsUpdate = true;
    }
    // shards: fall, bounce once or twice, lie still and cool
    if (this.shardData.length) {
      const m = this.m4;
      const s3 = this.v3;
      const dq = this.dq;
      const e = this.eul;
      this.shardHeat = Math.max(25, this.shardHeat - dt * 240);
      this.shardMaterial.uniforms['uHeat']!.value = this.shardHeat;
      for (let i = 0; i < this.shardData.length; i++) {
        const d = this.shardData[i]!;
        if (!d.rest) {
          d.v.y -= 120 * dt;
          d.p.addScaledVector(d.v, dt);
          dq.setFromEuler(e.set(d.w.x * dt, d.w.y * dt, d.w.z * dt));
          d.q.multiply(dq);
          const ground = this.groundAt(d.p) + 0.15;
          if (d.p.y < ground) {
            d.p.y = ground;
            if (Math.abs(d.v.y) < 8) d.rest = true;
            else {
              d.v.y *= -0.28;
              d.v.x *= 0.55;
              d.v.z *= 0.55;
              d.w.multiplyScalar(0.5);
            }
          }
        }
        s3.setScalar(d.s);
        m.compose(d.p, d.q, s3);
        this.shards.setMatrixAt(i, m);
      }
      this.shards.instanceMatrix.needsUpdate = true;
    }
    // puddle spreads fast, then slowly, and cools
    if (this.puddleT >= 0) {
      this.puddleT += dt;
      const t = this.puddleT;
      const spread = 0.35 + 0.65 * (1 - Math.exp(-t * 5)) + 0.08 * Math.min(1, t / 3);
      this.puddleMaterial.uniforms['uSpread']!.value = Math.min(1, spread);
      this.puddleHeat = Math.max(25, this.puddleHeat - dt * 110);
      this.puddleMaterial.uniforms['uHeat']!.value = this.puddleHeat;
    }
  }

  /** The surface under a point: the table top if above it, else the floor. */
  groundAt(p: THREE.Vector3): number {
    const b = this.table;
    if (p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && p.y > b.max.y - 3) return b.max.y;
    return this.floorY;
  }

  dispose(): void {
    this.embers.geometry.dispose();
    (this.embers.material as THREE.Material).dispose();
    this.sparks.geometry.dispose();
    (this.sparks.material as THREE.Material).dispose();
    this.shards.geometry.dispose();
    this.shardMaterial.dispose();
    this.puddle.geometry.dispose();
    this.puddleMaterial.dispose();
  }
}
