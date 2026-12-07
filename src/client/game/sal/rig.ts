// Sal, procedural and alive: a spine of control points swept into one skin from snout to tail tip,
// four legs with two-bone IK planted on the bench, a spring tail that lies on the seat and slaps it,
// eyes that lead the head, lids that blink, a jaw that opens for fire. Behaviour is layered every
// frame: rest (breath, blink, glances, shuffles), the glass (follows it, leans after a sag),
// reactions to what the material does, onboarding gestures, and fire on demand.
//
// Body space (inside `rig`): +z forward, +y up, +x Sal's left (the side the camera sees), cm.

import * as THREE from 'three';
import { workshopAudio } from '../../audio';
import { Fire } from './fire';
import { heatAmount, heatLinear } from './heat';
import { Batch, matrixIn, type Part } from './batch';
import {
  CHARGE_ORDER,
  LIMB_SPOT,
  LIMB_U0,
  SPOTS,
  SPOT_COUNT,
  BODY_U,
  contactShadowsTexture,
  eyeMaterial,
  eyePart,
  plainBody,
  skinMaterial,
  skinUniforms,
  spotTexture,
  type SkinUniforms,
} from './skin';
import { Spring, clamp01, drift, smooth } from './spring';
import { Sweep, layoutRings } from './sweep';
import type { Sal, SalContext, SalEvent, SalGesture, SalGlass } from './types';

type Mood = 'idle' | 'watch' | 'worried' | 'delighted' | 'sad';
const MOOD_T: Record<Mood, number> = { idle: 960, watch: 1000, worried: 820, delighted: 1120, sad: 0 };

type Tier = 'high' | 'medium' | 'low';
const DETAIL: Record<Tier, { rings: number; sides: number; legRings: number; legSides: number; rate: number }> = {
  high: { rings: 72, sides: 20, legRings: 12, legSides: 10, rate: 150 },
  medium: { rings: 60, sides: 16, legRings: 11, legSides: 9, rate: 110 },
  low: { rings: 48, sides: 12, legRings: 9, legSides: 8, rate: 70 },
};

const TAIL_N = 10;
const TAIL_SEG = 1.5;
/** Control points: snout, head front, occiput, neck, shoulders, mid back, hips, tail root..tip. */
const CTRL_N = 8 + TAIL_N;

// half-width, upper and lower half-height at each control point (cm)
const PROFILE: Array<[number, number, number]> = [
  [2.75, 1.55, 1.2], // snout (capped)
  [2.8, 1.62, 1.25],
  [2.62, 1.75, 1.45],
  [2.2, 1.85, 1.85],
  [2.65, 2.2, 2.3],
  [2.9, 2.3, 2.5],
  [2.5, 2.0, 1.9],
  [1.78, 1.52, 1.46],
  [1.46, 1.27, 1.22],
  [1.22, 1.07, 1.02],
  [1.02, 0.9, 0.87],
  [0.86, 0.76, 0.73],
  [0.71, 0.63, 0.61],
  [0.57, 0.51, 0.49],
  [0.43, 0.39, 0.37],
  [0.3, 0.27, 0.26],
  [0.17, 0.15, 0.15],
  [0, 0, 0], // tail tip (capped)
];

const V = () => new THREE.Vector3();
const FLIP_Y = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

class Leg {
  anchor = V();
  knee = V();
  plant = V();
  from = V();
  to = V();
  restOff = V();
  step = -1;
  foot = new THREE.Object3D();
  palm = new THREE.Object3D();
  toes: THREE.Object3D[] = [];
  sweep: Sweep;
  ctrl = [V(), V(), V(), V(), V()];
  ups = [V().set(0, 1, 0), V().set(0, 1, 0), V().set(0, 1, 0), V().set(0, 1, 0), V().set(0, 1, 0)];
  w: Float32Array;
  ht: Float32Array;
  hb: Float32Array;
  override: THREE.Vector3 | null = null;
  footDir = V();
  lift = 0;
  constructor(
    readonly side: 1 | -1,
    readonly front: boolean,
    readonly l1: number,
    readonly l2: number,
    rings: number,
    sides: number
  ) {
    const rest = [V().set(0, 0, 0), V().set(0, 0, 1), V().set(0, 0, 2), V().set(0, 0, 3), V().set(0, 0, 3.6)];
    const lay = layoutRings(rest, rings);
    this.sweep = new Sweep(lay, sides, (i) => LIMB_U0 + (1 - LIMB_U0) * (i / (rings - 1)));
    this.w = new Float32Array(rings);
    this.ht = new Float32Array(rings);
    this.hb = new Float32Array(rings);
    const r0 = front ? 1.15 : 1.25;
    for (let i = 0; i < rings; i++) {
      const a = lay.seg[i]! + lay.t[i]!; // 0..4
      const r = a < 1 ? r0 : a < 2 ? r0 - (a - 1) * 0.12 : a < 3 ? r0 - 0.12 - (a - 2) * 0.34 : a < 4 ? 0.56 - (a - 3) * 0.08 : 0.48 - (a - 4) * 0.5;
      this.w[i] = r;
      this.ht[i] = r * 0.95;
      this.hb[i] = r;
    }
    this.foot.add(this.palm);
    for (let k = 0; k < (front ? 4 : 5); k++) {
      const t = new THREE.Object3D();
      this.toes.push(t);
      this.foot.add(t);
    }
  }
}

export class SalRig implements Sal {
  readonly root: THREE.Mesh;
  private body = new THREE.Group();
  private rig = new THREE.Group();
  private headGroup = new THREE.Group();
  private jaw = new THREE.Group();
  private sweep: Sweep;
  private legs: Leg[] = [];
  private skin: SkinUniforms;
  private mat: THREE.MeshPhysicalMaterial;
  private eyeMat: THREE.MeshPhysicalMaterial;
  private eyes: { socket: THREE.Object3D; ball: THREE.Object3D; lid: THREE.Object3D; pupil: THREE.Object3D; iris: THREE.Object3D; glint: THREE.Object3D; side: number }[] = [];
  private jawObj = new THREE.Object3D();
  private mouthObj = new THREE.Object3D();
  private shadowMat: THREE.MeshBasicMaterial;
  /** The whole skin (body, legs, feet, toes, lids, jaw, mouth) is one draw call; the eyes are another. */
  private skinBatch: Batch;
  private eyeBatch: Batch;
  private parts: Array<{ part: Part; obj: THREE.Object3D | null; sweep: Sweep | null; batch: Batch }> = [];
  private fire: Fire;
  private disposables: Array<{ dispose(): void }> = [];

  // skeleton (body space)
  private ctrl = Array.from({ length: CTRL_N }, V);
  private ups = Array.from({ length: CTRL_N }, () => V().set(0, 1, 0));
  private w: Float32Array;
  private ht: Float32Array;
  private hb: Float32Array;
  private ringA: Float32Array; // anatomical index per ring (0..CTRL_N-1)
  private H = V();
  private S = V();
  private M = V();
  private N = V();
  private C = V();
  private hf = V().set(0, 0, 1);
  private hu = V().set(0, 1, 0);
  private hl = V().set(1, 0, 0);
  private chest = V();
  private tail = Array.from({ length: TAIL_N + 1 }, V);
  private tailV = Array.from({ length: TAIL_N + 1 }, V);

  // animated scalars
  private sp = {
    rear: new Spring(1, 5),
    leanX: new Spring(0, 4),
    leanZ: new Spring(0, 4),
    crouch: new Spring(0, 3),
    neck: new Spring(0, 5),
    roll: new Spring(0, 5),
    yaw: new Spring(0, 7),
    pitch: new Spring(0, 7),
    lid: new Spring(0, 30),
    pupil: new Spring(1, 9),
    pouch: new Spring(0, 9),
    jaw: new Spring(0, 16),
    inhale: new Spring(0, 9),
    torsoYaw: new Spring(0, 3),
    tailCurl: new Spring(1, 4),
    tailLift: new Spring(0, 14),
    toes: new Spring(1, 12),
    ash: new Spring(0, 1.5),
  };
  private spotT: Spring[] = Array.from({ length: SPOT_COUNT }, () => new Spring(1000, 5));
  private hopY = 0;
  private hopV = 0;
  private time = 0;
  private breath = 0;
  private eyeDir = [V().set(0, 0, 1), V().set(0, 0, 1)];
  private saccade = V();
  private nextSaccade = 0;
  private nextBlink = 1.5;
  private blinkT = -1;

  // behaviour
  private mood: Mood = 'watch';
  private reacts: { kind: string; t: number; dur: number; n: number }[] = [];
  private gesture: SalGesture | THREE.Vector3 | null = null;
  private gestureT = 0;
  /** The paw that shows techniques: the one on the glass side, so it reaches out unhidden. */
  private gestureSide: 1 | -1 = -1;
  private idleAct: { kind: 'glance' | 'tilt' | 'swish' | 'shift'; t: number; dur: number; sign: number } | null = null;
  private nextIdle = 3;
  private fireState: 'off' | 'inhale' | 'flame' | 'puff' | 'sputter' | 'celebrate' = 'off';
  private fireT = 0;
  private fireHeld = false;
  private puffing = false;
  private charges = { remaining: 0, total: 0 };
  private prevOutcome: SalGlass['outcome'] = null;
  private pendingOutcome: { kind: string; t: number } | null = null;
  private spinning = false;
  private prevR = 0;
  private growRate = 0;
  private sagHold = 0;
  /** How far the snout is inside the safety margin around the glass (cm); Sal leans back by it. */
  private crowd = new Spring(0, 6);
  private crowdNow = 0;
  private lastFire = -99;
  private nextHint = 0;

  // scratch
  private gB = V();
  private camB = V();
  private look = V();
  private lookAux = V();
  private pawA = V();
  private pawB = V();
  private tmp = V();
  private tmp2 = V();
  private tmp3 = V();
  private mouthM = V();
  private aimM = V();
  private glassM = V();
  private col = { r: 0, g: 0, b: 0 };
  private m4 = new THREE.Matrix4();
  private glassR = 3;

  constructor(
    private ctx: SalContext,
    tier: Tier = 'high'
  ) {
    const D = DETAIL[tier];
    const tex = spotTexture();
    this.disposables.push(tex);
    this.skin = skinUniforms(tex);
    this.mat = skinMaterial(this.skin);
    this.disposables.push(this.mat);

    this.body.name = 'sal';
    this.body.add(this.rig);
    // face the glass (mount -x), turned a little to the camera (+z) so both eyes read
    this.rig.rotation.y = Math.atan2(-0.55, 0.84);
    ctx.mount.add(this.body);

    // rest pose to lay out the rings along the body
    this.pose(0, true);
    const lens: number[] = [];
    let total = 0;
    for (let k = 0; k < CTRL_N - 1; k++) {
      const l = this.ctrl[k]!.distanceTo(this.ctrl[k + 1]!);
      lens.push(l);
      total += l;
    }
    const layout = layoutRings(this.ctrl, D.rings, (k) => (k < 3 ? 1.9 : k >= CTRL_N - 3 ? 1.3 : 1));
    this.ringA = new Float32Array(D.rings);
    const uOf = (i: number) => {
      const k = layout.seg[i]!;
      let s = 0;
      for (let j = 0; j < k; j++) s += lens[j]!;
      s += layout.t[i]! * lens[k]!;
      return (s / total) * BODY_U;
    };
    for (let i = 0; i < D.rings; i++) this.ringA[i] = layout.seg[i]! + layout.t[i]!;
    this.sweep = new Sweep(layout, D.sides, uOf);
    this.disposables.push(this.sweep);
    this.w = new Float32Array(D.rings);
    this.ht = new Float32Array(D.rings);
    this.hb = new Float32Array(D.rings);
    // legs (posed as objects, drawn inside the skin batch)
    const toeGeo = plainBody(new THREE.SphereGeometry(0.33, 7, 5));
    const palmGeo = plainBody(new THREE.SphereGeometry(1, 12, 8).scale(0.8, 0.34, 0.92).translate(0, 0.04, 0.3));
    this.disposables.push(toeGeo, palmGeo);
    const mk = (side: 1 | -1, front: boolean) => {
      const leg = new Leg(side, front, front ? 2.7 : 2.2, front ? 2.6 : 2.1, D.legRings, D.legSides);
      this.rig.add(leg.foot);
      this.disposables.push(leg.sweep);
      leg.plant.copy(this.footRest(leg, this.tmp));
      this.legs.push(leg);
    };
    mk(1, true);
    mk(-1, true);
    mk(1, false);
    mk(-1, false);

    // head: eyes, lids, jaw, mouth
    this.rig.add(this.headGroup);
    const lin = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
    const ballGeo = eyePart(new THREE.SphereGeometry(0.86, 18, 12), lin('#c98a2c'), lin('#ff9a3c', 0.42));
    const pupilGeo = eyePart(new THREE.SphereGeometry(0.5, 14, 8).scale(1, 1, 0.4), lin('#050303'), new THREE.Color(0, 0, 0));
    const glintGeo = eyePart(new THREE.SphereGeometry(0.12, 6, 4), new THREE.Color(1, 1, 1), new THREE.Color(2.2, 2.3, 2.6));
    const lidGeo = plainBody(new THREE.SphereGeometry(0.95, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    this.disposables.push(ballGeo, pupilGeo, lidGeo, glintGeo);
    for (const side of [1, -1]) {
      const socket = new THREE.Object3D();
      socket.position.set(side * 1.58, 1.05, 0.95);
      const ball = new THREE.Object3D();
      const iris = new THREE.Object3D();
      const pupil = new THREE.Object3D();
      pupil.position.z = 0.7;
      ball.add(iris, pupil);
      const lid = new THREE.Object3D();
      const glint = new THREE.Object3D();
      glint.position.set(-0.28 * side + 0.12, 0.42, 0.7).normalize().multiplyScalar(0.8);
      socket.add(ball, lid, glint);
      this.headGroup.add(socket);
      this.eyes.push({ socket, ball, lid, pupil, iris, glint, side });
    }
    const jawGeo = plainBody(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(2.3, 0.95, 2.65), [0.81, 0.0]);
    const mouthGeo = plainBody(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(2.2, 1, 2.55), [2, 0.5]);
    this.disposables.push(jawGeo, mouthGeo);
    this.jawObj.position.set(0, 0, 1.85);
    this.mouthObj.position.set(0, 0.01, 1.85);
    this.jaw.add(this.jawObj, this.mouthObj);
    this.jaw.position.set(0, -0.5, -1.15);
    this.headGroup.add(this.jaw);

    // batches: every skin part into one buffer, both eyes into another
    const count = (g: THREE.BufferGeometry) => g.attributes.position!.count;
    const legVerts = this.legs.reduce((s, l) => s + count(l.sweep.geometry) + count(palmGeo) + l.toes.length * count(toeGeo), 0);
    this.skinBatch = new Batch(count(this.sweep.geometry) + legVerts + 2 * count(lidGeo) + count(jawGeo) + count(mouthGeo), [['aBody', 2]]);
    const sb = this.skinBatch;
    const rigid = (batch: Batch, geo: THREE.BufferGeometry, obj: THREE.Object3D) => this.parts.push({ part: batch.add(geo), obj, sweep: null, batch });
    this.parts.push({ part: sb.add(this.sweep.geometry), obj: null, sweep: this.sweep, batch: sb });
    for (const leg of this.legs) {
      this.parts.push({ part: sb.add(leg.sweep.geometry), obj: null, sweep: leg.sweep, batch: sb });
      rigid(sb, palmGeo, leg.palm);
      for (const toe of leg.toes) rigid(sb, toeGeo, toe);
    }
    for (const e of this.eyes) rigid(sb, lidGeo, e.lid);
    rigid(sb, jawGeo, this.jawObj);
    rigid(sb, mouthGeo, this.mouthObj);
    sb.finish();
    this.eyeBatch = new Batch(2 * (count(ballGeo) + count(pupilGeo) + count(glintGeo)), [
      ['color', 3],
      ['aEmit', 3],
    ]);
    for (const e of this.eyes) {
      rigid(this.eyeBatch, ballGeo, e.iris);
      rigid(this.eyeBatch, pupilGeo, e.pupil);
      rigid(this.eyeBatch, glintGeo, e.glint);
    }
    this.eyeBatch.finish();
    this.disposables.push(sb, this.eyeBatch);
    const skinMesh = new THREE.Mesh(sb.geometry, this.mat);
    skinMesh.frustumCulled = false;
    skinMesh.castShadow = true;
    this.eyeMat = eyeMaterial();
    this.disposables.push(this.eyeMat);
    const eyeMesh = new THREE.Mesh(this.eyeBatch.geometry, this.eyeMat);
    eyeMesh.frustumCulled = false;
    this.rig.add(skinMesh, eyeMesh);

    // contact shadows on the seat (under the body and under the tail), one plane
    const shTex = contactShadowsTexture([
      { x: 0.478, y: 0.611, rx: 0.478, ry: 0.389, o: 1 },
      { x: 0.609, y: 0.25, rx: 0.391, ry: 0.25, o: 0.67 },
    ]);
    this.disposables.push(shTex);
    const shGeo = new THREE.PlaneGeometry(11.5, 18).rotateX(-Math.PI / 2);
    this.disposables.push(shGeo);
    this.shadowMat = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.75, color: 0x000000 });
    const shadow = new THREE.Mesh(shGeo, this.shadowMat);
    shadow.position.set(0.25, 0.04, -1.5);
    shadow.renderOrder = -1;
    this.rig.add(shadow);

    // touch shell: generous, invisible, follows the body
    const shellGeo = new THREE.SphereGeometry(1, 12, 8);
    this.disposables.push(shellGeo);
    const shellMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(shellMat);
    this.root = new THREE.Mesh(shellGeo, shellMat);
    this.root.name = 'sal-touch';
    this.root.scale.set(7.5, 7, 9.5);
    this.root.position.set(0.5, 5.5, 0.5);
    this.rig.add(this.root);

    // fire lives in the mount space
    const max = typeof ctx.fireLight.userData.max === 'number' ? (ctx.fireLight.userData.max as number) : 110;
    this.fire = new Fire(ctx.fireLight, max);
    this.fire.rate = D.rate;
    ctx.mount.add(this.fire.group);
    this.disposables.push(this.fire);

    // tail starts lying on the seat
    this.initTail();
    for (const s of this.spotT) s.x = MOOD_T.watch;
    this.update(0, { center: V().set(-20, 8, 0), radius: 3, tempC: 1050, sag: 0, spin: 0, outcome: null });
  }

  // ------------------------------------------------------------------ public API

  get flaming(): boolean {
    return (this.fireState === 'flame' || this.fireState === 'puff') && this.fire.reach > 0.05;
  }

  get fireLevel(): number {
    return this.fireState === 'celebrate' ? 0 : this.fire.level;
  }

  breatheFire(on = true): boolean {
    if (!on) {
      this.fireHeld = false;
      if (this.fireState === 'inhale' || this.fireState === 'flame') this.fireState = 'off';
      return true;
    }
    if (this.mood === 'sad') return false;
    if (this.charges.total > 0 && this.charges.remaining <= 0) {
      this.startFire('sputter');
      return false;
    }
    this.fireHeld = true;
    if (this.fireState !== 'flame' && this.fireState !== 'inhale') this.startFire('inhale');
    return true;
  }

  puff(): boolean {
    if (this.mood === 'sad') return false;
    if (this.charges.total > 0 && this.charges.remaining <= 0) {
      this.startFire('sputter');
      return false;
    }
    this.fireHeld = false;
    this.puffing = true;
    this.startFire('inhale');
    return true;
  }

  point(target: SalGesture | THREE.Vector3 | null): void {
    if (target === this.gesture) return;
    this.gesture = target instanceof THREE.Vector3 ? target.clone() : target;
    this.gestureT = 0;
  }

  setCharges(remaining: number, total: number): void {
    this.charges.remaining = Math.max(0, Math.floor(remaining));
    this.charges.total = Math.max(0, Math.min(CHARGE_ORDER.length, Math.floor(total)));
  }

  react(event: SalEvent): void {
    const now = this.time;
    const add = (kind: string, dur: number) => {
      const r = this.reacts.find((x) => x.kind === kind);
      if (r) {
        // refreshing a held reaction keeps it going without restarting its motion
        r.dur = Math.max(r.dur, now - r.t + dur * 0.6);
      } else this.reacts.push({ kind, t: now, dur, n: 0 });
    };
    switch (event) {
      case 'reset':
        this.reacts = [];
        this.mood = 'watch';
        this.pendingOutcome = null;
        this.fireState = 'off';
        this.fireHeld = false;
        return;
      case 'spin':
        add('nod', 0.7);
        return;
      case 'blow':
        add('lean', 1.3);
        return;
      case 'grow':
        add('grow', 1.2);
        return;
      case 'strain':
        add('strain', 1.8);
        return;
      case 'sag':
        add('sag', 1.4);
        return;
      case 'stiffening':
        if (!this.reacts.some((r) => r.kind === 'hint')) workshopAudio.sal('watch', 0.5);
        add('hint', 3.4);
        return;
      case 'burst':
      case 'shattered':
        this.endFire();
        this.pendingOutcome = null;
        if (this.mood !== 'sad') workshopAudio.sal('startled', 0.85);
        add('startle', 1.7);
        this.mood = 'sad';
        return;
      case 'dropped':
        this.endFire();
        this.pendingOutcome = null;
        if (this.mood !== 'sad') workshopAudio.sal('startled', 0.75);
        add('lunge', 0.8);
        add('startle', 1.2);
        add('lookdown', 4);
        this.mood = 'sad';
        return;
      case 'cracked':
        this.endFire();
        this.pendingOutcome = null;
        add('wince', 0.9);
        this.mood = 'sad';
        return;
      case 'intact':
        this.pendingOutcome = null;
        add('cheer', 2.2);
        this.mood = 'delighted';
        return;
      case 'perfect':
        if (this.prevOutcome === null) {
          // the glass filled the order while still on the pipe: a quick cheer, work goes on
          add('cheer', 1.4);
          return;
        }
        this.pendingOutcome = null;
        add('cheer', 2.6);
        add('cheer2', 2.6);
        this.mood = 'delighted';
        this.startFire('celebrate');
        return;
    }
  }

  hit(raycaster: THREE.Raycaster): boolean {
    this.root.updateWorldMatrix(true, false);
    return raycaster.intersectObject(this.root, false).length > 0;
  }

  screenCircle(width: number, height: number): { x: number; y: number; r: number } {
    const cam = this.ctx.camera;
    this.root.updateWorldMatrix(true, false);
    const c = this.root.getWorldPosition(this.tmp).project(cam);
    const e = this.tmp2.set(1, 0, 0).applyMatrix4(this.root.matrixWorld).project(cam);
    const x = (c.x * 0.5 + 0.5) * width;
    const y = (0.5 - c.y * 0.5) * height;
    const ex = (e.x * 0.5 + 0.5) * width;
    const ey = (0.5 - e.y * 0.5) * height;
    return { x, y, r: Math.hypot(ex - x, ey - y) };
  }

  setQuality(tier: Tier): void {
    this.fire.rate = DETAIL[tier].rate;
  }

  dispose(): void {
    this.body.removeFromParent();
    this.fire.group.removeFromParent();
    this.ctx.fireLight.intensity = 0;
    for (const d of this.disposables) d.dispose();
    this.shadowMat.dispose();
  }

  // ------------------------------------------------------------------ fire

  private startFire(kind: 'inhale' | 'sputter' | 'celebrate') {
    // out of breath: a tired little sigh of smoke (once per try, not on every tap)
    if (kind === 'sputter' && this.fireState === 'sputter') return;
    if (kind === 'sputter') workshopAudio.sal('worried', 0.45);
    this.fireState = kind;
    this.fireT = 0;
    this.lastFire = this.time;
  }

  private endFire() {
    this.fireState = 'off';
    this.fireHeld = false;
    this.puffing = false;
  }

  private stepFire(dt: number) {
    this.fireT += dt;
    switch (this.fireState) {
      case 'inhale':
        if (!this.fireHeld && !this.puffing) this.fireState = 'off';
        else if (this.fireT > 0.12) {
          this.fireState = this.puffing ? 'puff' : 'flame';
          this.fireT = 0;
        }
        break;
      case 'flame':
        if (!this.fireHeld) this.fireState = 'off';
        break;
      case 'puff':
        if (this.fireT > 0.5) {
          this.fireState = 'off';
          this.puffing = false;
        }
        break;
      case 'sputter':
        if (this.fireT > 0.9) this.fireState = 'off';
        break;
      case 'celebrate':
        if (this.fireT > 0.75) this.fireState = 'off';
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ frame

  update(dtIn: number, glass: SalGlass): void {
    const dt = Math.min(0.05, Math.max(0, dtIn));
    const rm = this.ctx.reducedMotion;
    this.time += dt;
    const t = this.time;
    this.ctx.mount.updateWorldMatrix(true, false);
    this.body.updateMatrixWorld(true);

    // the glass and the camera in body space
    this.gB.copy(glass.center);
    this.rig.worldToLocal(this.gB);
    const mountScale = this.ctx.mount.getWorldScale(this.tmp).x || 1;
    this.glassR = Math.max(0.5, glass.radius / mountScale);
    this.ctx.camera.getWorldPosition(this.camB);
    this.rig.worldToLocal(this.camB);

    this.watchGlass(dt, glass);
    this.stepFire(dt);
    this.reacts = this.reacts.filter((r) => t - r.t < r.dur);
    if (this.gesture) this.gestureT += dt;

    // ---------------- targets from the layers
    let rear = 1;
    let leanX = 0;
    let leanZ = 0;
    let crouch = 0;
    let neck = 0;
    let roll = 0;
    let lid = 0.05;
    let pupil = 1;
    let pouch = 0;
    let jaw = 0;
    let inhale = 0;
    let tailCurl = 1;
    let tailLift = 0;
    let toes = 1;
    let pitchOff = 0;
    let headW = 6.5;
    let lookAt: THREE.Vector3 = this.look.copy(this.gB);
    let spotBoost = 0;
    let spotWave = -1;
    let throb = 0;
    const paws: [THREE.Vector3 | null, THREE.Vector3 | null] = [null, null];

    // never put the face into the glass, whatever the bench placement: lean back by the overlap
    const crowd = this.crowd.step(this.crowdNow, dt);
    if (crowd > 0.01) {
      const gx = this.gB.x - this.S.x;
      const gz = this.gB.z - this.S.z;
      const gl = Math.hypot(gx, gz) || 1;
      leanX -= (crowd * 0.8 * gx) / gl;
      leanZ -= (crowd * 0.8 * gz) / gl;
      neck -= crowd * 0.3;
    }

    // the glass itself: lean after a sag, watch it closely when hot
    const sag = clamp01(glass.sag);
    lookAt.y -= sag * this.glassR * 1.6;
    leanZ += sag * 1.4;
    leanX += sag * 0.4;
    neck += sag * 0.5;
    if (this.mood === 'worried') lid = 0.18;

    // idle life
    if (!rm && this.reacts.length === 0 && !this.gesture && this.fireState === 'off') this.idle(t);
    if (this.idleAct) {
      const a = this.idleAct;
      const k = (t - a.t) / a.dur;
      if (k >= 1) this.idleAct = null;
      else {
        const env = Math.sin(Math.PI * k);
        if (a.kind === 'glance') {
          lookAt = this.camB;
          pitchOff -= 0.05;
        } else if (a.kind === 'tilt') roll += a.sign * 0.32 * env;
        else if (a.kind === 'swish') tailCurl += a.sign * 0.5 * env;
        else if (a.kind === 'shift') leanX += a.sign * 0.7 * env;
      }
    }

    // reactions to the material
    for (const r of this.reacts) {
      const age = t - r.t;
      const k = clamp01(age / r.dur);
      const env = Math.sin(Math.PI * Math.min(1, k * 1.15));
      switch (r.kind) {
        case 'nod':
          pitchOff -= 0.32 * Math.sin(Math.PI * clamp01(age / 0.35)) * (age < 0.35 ? 1 : 0);
          pitchOff -= 0.16 * Math.sin(Math.PI * clamp01((age - 0.35) / 0.3)) * (age >= 0.35 ? 1 : 0);
          break;
        case 'lean':
          leanZ += 1.1 * env;
          neck += 0.35 * env;
          pupil += 0.15 * env;
          break;
        case 'grow':
          rear += 0.28 * env;
          neck += 0.9 * env;
          pupil += 0.3 * env;
          lid -= 0.1 * env;
          headW = 9;
          break;
        case 'strain':
          leanZ -= 1.6 * env;
          rear -= 0.12 * env;
          lid = Math.max(lid, 0.5 * env);
          pupil -= 0.25 * env;
          tailCurl += 0.8 * env;
          if (env > 0.25) {
            paws[0] = this.headSide(1, this.pawA);
            paws[1] = this.headSide(-1, this.pawB);
          }
          break;
        case 'sag':
          leanZ += 0.9 * env;
          neck += 0.4 * env;
          lid = Math.max(lid, 0.12);
          pitchOff += 0.15 * env;
          break;
        case 'hint': {
          // glass, then the player, then the glass: «touch me»
          if (k > 0.3 && k < 0.7) lookAt = this.camB;
          throb = Math.max(throb, env);
          break;
        }
        case 'startle': {
          if (r.n === 0) {
            r.n = 1;
            this.hopV = 70;
            this.sp.yaw.v *= 0.2;
          }
          rear += 0.35 * (1 - k);
          leanZ -= 1.8 * (1 - k);
          lid = -0.25;
          pupil = 0.55;
          headW = 16;
          tailCurl += 2.4 * Math.sin(Math.PI * Math.min(1, k * 1.6));
          tailLift = Math.max(tailLift, 0.5 * (1 - k));
          spotBoost += 160 * (1 - k);
          if (k < 0.5) jaw = Math.max(jaw, 0.35);
          break;
        }
        case 'lunge':
          // both paws thrown out after the falling drop: too far, too late
          leanZ += 3.2 * env;
          neck += 0.8 * env;
          if (k < 0.7) {
            paws[0] = this.pawA.copy(this.gB).add(this.tmp.set(1.2, -3 - k * 8, 0));
            paws[1] = this.pawB.copy(this.gB).add(this.tmp.set(-1.2, -3 - k * 8, 0));
          }
          break;
        case 'lookdown':
          if (age > 0.9) {
            lookAt = this.lookAux.copy(this.gB);
            lookAt.y = -25;
            leanZ += 1.2;
            neck += 0.5;
          }
          break;
        case 'wince':
          rear -= 0.2 * env;
          lid = Math.max(lid, 0.8 * env);
          pitchOff += 0.2 * env;
          break;
        case 'cheer':
        case 'cheer2': {
          const second = r.kind === 'cheer2';
          if (r.n === 0 && (!second || age > 0.55)) {
            r.n = 1;
            this.hopV = second ? 60 : 55;
          }
          // three thumps of the tail on the bench
          const beat = (age % 0.42) / 0.42;
          if (age < (second ? 2.1 : 1.3)) tailLift = Math.max(tailLift, beat < 0.35 ? 1 : 0);
          pupil = 1.3;
          lid = -0.08;
          rear += 0.18 * env;
          spotBoost += (second ? 90 : 60) * env;
          if (k > 0.25 && k < 0.6) lookAt = this.camB;
          roll += 0.18 * Math.sin(age * 9) * env;
          break;
        }
        default:
          break;
      }
    }

    // persistent moods
    if (this.mood === 'sad') {
      crouch = Math.max(crouch, 0.75);
      rear -= 0.32;
      lid = Math.max(lid, 0.42);
      pitchOff += 0.28;
      tailCurl += 0.6;
    } else if (this.mood === 'delighted') {
      pupil = Math.max(pupil, 1.18);
      rear += 0.06;
    }

    // onboarding gestures
    if (this.gesture) {
      const g = this.gestureFrame(this.gesture, this.gestureT, lookAt);
      paws[this.gestureSide === 1 ? 0 : 1] = g.paw;
      if (g.look) lookAt = g.look;
      pouch = Math.max(pouch, g.pouch);
      toes = g.toes;
      roll += g.roll;
      pitchOff += g.pitch;
      spotWave = g.wave;
      if (g.paw) leanX -= 0.5 * this.gestureSide;
    }

    // fire on demand
    switch (this.fireState) {
      case 'inhale':
        inhale = 1;
        jaw = 0.15;
        pitchOff -= 0.12;
        lookAt = this.gB;
        spotBoost += 90;
        headW = 14;
        break;
      case 'flame':
      case 'puff':
        inhale = Math.max(-0.35, 0.8 - this.fireT * 0.5);
        jaw = 0.62;
        lid = Math.max(lid, 0.22);
        lookAt = this.gB;
        leanZ += 0.6;
        neck += 0.35;
        spotBoost += 110;
        headW = 14;
        break;
      case 'sputter': {
        const k = this.fireT / 0.9;
        jaw = 0.4 * Math.sin(Math.PI * clamp01(k * 1.4));
        inhale = -0.5 * Math.sin(Math.PI * k);
        lid = Math.max(lid, 0.4);
        pitchOff += 0.2;
        throb = Math.max(throb, 0.6);
        break;
      }
      case 'celebrate':
        jaw = 0.85;
        pitchOff -= 0.75;
        headW = 12;
        spotBoost += 120;
        break;
      default:
        break;
    }

    // blink
    if (t > this.nextBlink && this.blinkT < 0) {
      this.blinkT = 0;
      this.nextBlink = t + 2.4 + Math.random() * 3.4;
      if (Math.random() < 0.2) this.nextBlink = t + 0.32;
    }
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      if (this.blinkT < 0.16) lid = 1;
      else this.blinkT = -1;
    }

    // ---------------- springs
    const sp = this.sp;
    sp.rear.step(rear, dt);
    sp.leanX.step(leanX, dt);
    sp.leanZ.step(leanZ, dt);
    sp.crouch.step(crouch, dt);
    sp.neck.step(neck, dt);
    sp.roll.step(roll, dt);
    sp.lid.step(Math.min(1, lid), dt, lid >= 1 ? 60 : 24);
    sp.pupil.step(pupil, dt);
    sp.pouch.step(pouch, dt);
    sp.jaw.step(jaw, dt);
    sp.inhale.step(inhale, dt, this.fireState === 'inhale' ? 22 : 7);
    sp.tailCurl.step(rm ? 1 : tailCurl, dt);
    sp.tailLift.step(tailLift, dt);
    sp.toes.step(toes, dt);
    sp.ash.step(this.mood === 'sad' ? 1 : 0, dt);

    // look: eyes jump first, the head follows heavily
    this.tmp.subVectors(lookAt, this.N);
    let yaw = Math.atan2(this.tmp.x, this.tmp.z);
    let pitch = Math.atan2(this.tmp.y, Math.hypot(this.tmp.x, this.tmp.z));
    yaw = Math.max(-1.3, Math.min(1.3, yaw));
    pitch = Math.max(-0.95, Math.min(0.75, pitch + pitchOff));
    if (!rm) {
      yaw += drift(t * 0.7, 1) * 0.05;
      pitch += drift(t * 0.6, 2) * 0.035;
    }
    sp.yaw.step(yaw, dt, headW);
    sp.pitch.step(pitch, dt, headW);
    sp.torsoYaw.step(Math.max(-0.45, Math.min(0.45, sp.yaw.x * 0.32)), dt);

    // hop: a real jump under gravity, landing soft
    this.hopV -= 900 * dt;
    this.hopY += this.hopV * dt;
    if (this.hopY < 0) {
      this.hopY = 0;
      this.hopV = 0;
    }

    // breathing: about 3.5 s; slower when sad, faster when afraid or after fire
    const rate = this.mood === 'sad' ? 0.2 : this.reacts.some((r) => r.kind === 'strain' || r.kind === 'startle') ? 0.5 : t - this.lastFire < 2.5 ? 0.42 : 0.286;
    this.breath += dt * Math.PI * 2 * rate;
    const br = Math.sin(this.breath) * (rm ? 0.3 : 1);

    // ---------------- skeleton, head, tail, skin, legs
    this.pose(br, false);
    this.posHead(dt, lookAt, rm);
    {
      const margin = this.glassR + 3.5;
      const d = this.ctrl[0]!.distanceTo(this.gB);
      // accumulate: if leaning back by the current amount is not enough, ask for more next frame
      this.crowdNow = Math.max(0, Math.min(6, this.crowdNow + (margin - d) * 0.5 * Math.min(1, dt * 10)));
      if (d > margin + 1) this.crowdNow = Math.max(0, this.crowdNow - dt * 2);
    }
    this.stepTail(dt, t, rm);
    this.layoutTail();
    this.buildSkin(br);
    this.stepLegs(dt, paws);
    this.writeBatches();

    // spots
    this.spots(dt, br, spotBoost, spotWave, throb, t);

    // fire: from the mouth to the glass, in the mount's space
    this.headGroup.updateMatrixWorld(true);
    this.mouthM.set(0, -0.5, 3.05);
    this.headGroup.localToWorld(this.mouthM);
    this.ctx.mount.worldToLocal(this.mouthM);
    this.glassM.copy(glass.center);
    this.ctx.mount.worldToLocal(this.glassM);
    const firing = this.fireState === 'flame' || this.fireState === 'puff';
    if (this.fireState === 'celebrate') this.aimM.set(0, 1, 0.35).normalize().multiplyScalar(9).add(this.mouthM);
    else this.aimM.copy(this.glassM);
    this.fire.update(
      dt,
      this.mouthM,
      this.aimM,
      this.glassM,
      this.fireState === 'celebrate' ? 0 : this.glassR,
      firing || (this.fireState === 'celebrate' && this.fireT > 0.12 && this.fireT < 0.6),
      this.fireState === 'sputter' && this.fireT > 0.12 && this.fireT < 0.5
    );
    // the mouth glows deep red inside, the flame itself carries the brightness
    const mg = Math.max(this.fire.level * 1.1, this.fireState === 'inhale' ? 0.5 : 0);
    this.skin.uMouth.value.set(0.08 + mg, 0.012 + mg * 0.2, 0.01 + mg * 0.04);
    this.skin.uBellyGlow.value = 0.05 + this.fire.level * 0.05 + (this.mood === 'sad' ? -0.04 : 0);

    this.body.updateMatrixWorld(true);
  }

  /** Copies the posed sweeps and places the rigid parts into the two batches (two draw calls). */
  private writeBatches() {
    for (const p of this.parts) {
      if (p.sweep) p.batch.copy(p.part, p.sweep.pos, p.sweep.nrm);
      else if (p.obj) p.batch.place(p.part, matrixIn(p.obj, this.rig, this.m4));
    }
    this.skinBatch.commit();
    this.eyeBatch.commit();
  }

  // ------------------------------------------------------------------ behaviour helpers

  private watchGlass(dt: number, glass: SalGlass) {
    const t = this.time;
    // outcomes that happen live get an answer at once; the ones decided at Finish wait for the scene
    if (glass.outcome !== this.prevOutcome) {
      const o = glass.outcome;
      if (o === null) this.react('reset');
      else if (o === 'burst' || o === 'dropped') this.react(o);
      else if (o === 'intact' || o === 'cracked' || o === 'shattered') this.pendingOutcome = { kind: o, t };
      this.prevOutcome = o;
    }
    if (this.pendingOutcome && t - this.pendingOutcome.t > 2.2) this.react(this.pendingOutcome.kind as SalEvent);
    if (glass.outcome) return;

    const spin = Math.abs(glass.spin);
    if (spin > 1.2 && !this.spinning) {
      this.spinning = true;
      this.react('spin');
    } else if (spin < 0.5) this.spinning = false;

    if (dt > 0) {
      const dr = (glass.radius - this.prevR) / dt;
      this.growRate += (dr - this.growRate) * (1 - Math.exp(-dt * 6));
    }
    this.prevR = glass.radius;
    if (this.growRate > 0.7) this.react('grow');

    if (glass.sag > 0.35) {
      this.sagHold += dt;
      if (this.sagHold > 0.3) {
        this.react('sag');
        this.sagHold = -1.2;
      }
    } else this.sagHold = Math.min(this.sagHold, 0);

    const stiff = glass.tempC < 800 && glass.tempC > 560;
    if (stiff && this.fireState === 'off' && t > this.nextHint && t - this.lastFire > 4) {
      this.react('stiffening');
      this.nextHint = t + 7;
    }
    if (this.mood !== 'sad' && this.mood !== 'delighted') this.mood = stiff ? 'worried' : glass.tempC > 980 ? 'watch' : 'idle';
  }

  private idle(t: number) {
    if (this.idleAct || t < this.nextIdle) return;
    const r = Math.random();
    const sign = Math.random() < 0.5 ? -1 : 1;
    if (r < 0.34) this.idleAct = { kind: 'glance', t, dur: 0.9 + Math.random() * 0.5, sign };
    else if (r < 0.55) this.idleAct = { kind: 'tilt', t, dur: 1.4, sign };
    else if (r < 0.78) this.idleAct = { kind: 'swish', t, dur: 1.8, sign };
    else {
      this.idleAct = { kind: 'shift', t, dur: 2.2, sign };
      const leg = this.legs[Math.floor(Math.random() * 4)]!;
      leg.restOff.set((Math.random() - 0.5) * 1.0, 0, (Math.random() - 0.5) * 0.9);
    }
    this.nextIdle = t + 3.2 + Math.random() * 3.5;
  }

  /** Paw target, look and extras for an onboarding gesture at time g. */
  private gestureFrame(
    target: SalGesture | THREE.Vector3,
    g: number,
    defLook: THREE.Vector3
  ): { paw: THREE.Vector3 | null; look: THREE.Vector3 | null; pouch: number; toes: number; roll: number; pitch: number; wave: number } {
    const out = { paw: null as THREE.Vector3 | null, look: defLook as THREE.Vector3 | null, pouch: 0, toes: 1, roll: 0, pitch: 0, wave: -1 };
    const S = this.S;
    const gd = this.tmp.set(this.gB.x - S.x, 0, this.gB.z - S.z);
    if (gd.lengthSq() < 1e-4) gd.set(0, 0, 1);
    gd.normalize();
    this.gestureSide = this.gB.x < 0 ? -1 : 1;
    const left = this.tmp2.set(this.gestureSide, 0, 0);
    const paw = new THREE.Vector3();
    const ease = (x: number) => x * x * (3 - 2 * x);
    const lerpPath = (keys: Array<[number, THREE.Vector3]>, p: number) => {
      for (let i = 1; i < keys.length; i++) {
        const [t1, b] = keys[i]!;
        const [t0, a] = keys[i - 1]!;
        if (p <= t1) return paw.copy(a).lerp(b, ease((p - t0) / Math.max(1e-4, t1 - t0)));
      }
      return paw.copy(keys[keys.length - 1]![1]);
    };
    const at = (f: number, u: number, l: number) => new THREE.Vector3().copy(S).addScaledVector(gd, f).addScaledVector(left, l).add(new THREE.Vector3(0, u, 0));
    if (target instanceof THREE.Vector3) {
      const tb = this.rig.worldToLocal(this.lookAux.copy(target));
      paw.subVectors(tb, S).normalize().multiplyScalar(8).add(S);
      out.paw = paw;
      out.look = tb;
      return out;
    }
    switch (target) {
      case 'spin': {
        // reach toward the pipe and stroke down across it, like turning a globe
        const p = (g % 1.5) / 1.5;
        // the stroke runs under the jaw so the head never hides it
        const A = at(4.4, 0.6, 1.2);
        const B = at(5.4, -2.8, 0.9);
        out.look = this.gB;
        out.paw = lerpPath(
          [
            [0, at(1.6, -1.5, 1.6)],
            [0.18, A],
            [0.4, B],
            [0.78, A],
            [1, A],
          ],
          g < 1.5 ? p : 0.18 + (p * 0.82)
        );
        if (Math.floor(g / 1.5) % 2 === 1 && p > 0.8) out.look = this.camB;
        break;
      }
      case 'blow': {
        // puff the throat, look at the player and down at the breath zone, pat the bench twice
        const p = (g % 2.0) / 2.0;
        out.pouch = p < 0.45 ? ease(p / 0.45) : p < 0.7 ? 1 : 1 - ease(clamp01((p - 0.7) / 0.15));
        const bz = this.lookAux.copy(this.camB).lerp(S, 0.55);
        bz.y -= 14;
        out.look = p < 0.4 ? this.camB : bz;
        const rest = this.footRest(this.legs[this.gestureSide === 1 ? 0 : 1]!, new THREE.Vector3());
        const lift = Math.max(Math.sin(Math.PI * clamp01((p - 0.62) / 0.14)), Math.sin(Math.PI * clamp01((p - 0.8) / 0.14)));
        out.paw = rest.addScaledVector(gd, 0.6).add(new THREE.Vector3(0, 1.4 * lift, 0));
        break;
      }
      case 'fire': {
        // look at the player and tap the chest: the spots run hot from head to tail
        const p = (g % 1.7) / 1.7;
        out.look = this.camB;
        // own chest: in front of the shoulders, not toward the glass
        const chest = new THREE.Vector3().copy(S).add(new THREE.Vector3(this.gestureSide * 0.9, -0.5, 2.3));
        const lifted = new THREE.Vector3().copy(S).add(new THREE.Vector3(this.gestureSide * 2.0, 1.4, 2.8));
        out.paw = lerpPath(
          [
            [0, lifted],
            [0.18, chest],
            [0.3, lifted],
            [0.42, chest],
            [0.55, lifted],
            [1, lifted],
          ],
          p
        );
        out.wave = p;
        out.pitch = -0.08;
        break;
      }
      case 'jacks': {
        // paw out to the glass, toes pinching
        const p = (g % 1.3) / 1.3;
        out.paw = at(4.0 + 0.4 * Math.sin(p * Math.PI * 2), 1.2, 0.8);
        out.toes = 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(p * Math.PI * 2));
        break;
      }
      case 'tilt': {
        // paw high, pressing down: the tip of the pipe goes down
        const p = (g % 1.4) / 1.4;
        out.paw = lerpPath(
          [
            [0, at(2.6, 3.2, 1.2)],
            [0.4, at(3.4, -0.6, 1.0)],
            [0.75, at(2.6, 3.2, 1.2)],
            [1, at(2.6, 3.2, 1.2)],
          ],
          p
        );
        out.roll = 0.2 * Math.sin(p * Math.PI * 2);
        break;
      }
      case 'marver': {
        // rolls the paw on the steel
        const p = (g % 1.1) / 1.1;
        const rest = this.footRest(this.legs[this.gestureSide === 1 ? 0 : 1]!, new THREE.Vector3());
        out.paw = rest.addScaledVector(gd, 1.2 * Math.sin(p * Math.PI * 2)).add(new THREE.Vector3(0, 0.25, 0));
        out.look = rest;
        break;
      }
    }
    return out;
  }

  private headSide(side: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.C).addScaledVector(this.hl, side * 2.3).addScaledVector(this.hu, 0.6).addScaledVector(this.hf, -0.6);
  }

  // ------------------------------------------------------------------ skeleton

  /** Spine control points from the springs. */
  private pose(br: number, rest: boolean) {
    const sp = this.sp;
    const rear = rest ? 1 : sp.rear.x;
    const crouch = rest ? 0 : sp.crouch.x;
    const inhale = rest ? 0 : sp.inhale.x;
    const neckS = rest ? 0 : sp.neck.x;
    const ty = rest ? 0 : sp.torsoYaw.x;
    const hop = rest ? 0 : this.hopY;
    const H = this.H.set(0, 2.05 - crouch * 0.45 + hop, -3.0);
    const th = ((10 + 30 * rear - crouch * 14) * Math.PI) / 180;
    const cy = Math.cos(ty);
    const sy = Math.sin(ty);
    this.chest.set(Math.cos(th) * sy, Math.sin(th), Math.cos(th) * cy);
    const S = this.S.copy(H).addScaledVector(this.chest, 6.6);
    if (!rest) {
      S.x += sp.leanX.x;
      S.z += sp.leanZ.x;
      S.y += br * 0.22 + inhale * 0.35 - Math.max(0, sp.leanZ.x) * 0.25;
    }
    this.M.addVectors(H, S).multiplyScalar(0.5);
    this.M.y += 0.55 + br * 0.08 + inhale * 0.15;
    // neck rises from the shoulders toward the head
    const hf = rest ? this.hf.set(0, -0.15, 1).normalize() : this.hf;
    const nd = this.tmp.copy(this.chest).multiplyScalar(0.5).add(this.tmp2.set(0, 0.7, 0)).addScaledVector(hf, 0.6).normalize();
    this.N.copy(S).addScaledVector(nd, 2.3 + neckS * 1.3);
    if (rest) {
      this.hu.set(0, 1, 0);
      this.hl.set(1, 0, 0);
      this.C.copy(this.N).addScaledVector(hf, 2.6).addScaledVector(this.hu, 1.3);
    }
    this.fillCtrl();
    if (rest) {
      // tail lying on the seat, curling to the camera side
      let dir = new THREE.Vector3(0, -0.3, -1).normalize();
      let p = this.tail[0]!.copy(H).addScaledVector(dir, 1.6);
      p.y = Math.max(p.y, 1.5);
      for (let i = 1; i <= TAIL_N; i++) {
        dir = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (-15 * Math.PI) / 180);
        dir.y = 0;
        dir.normalize();
        p = this.tail[i]!.copy(this.tail[i - 1]!).addScaledVector(dir, TAIL_SEG);
        p.y = PROFILE[7 + i]![2];
      }
      this.layoutTail();
    }
  }

  private fillCtrl() {
    const c = this.ctrl;
    const C = this.C;
    c[0]!.copy(C).addScaledVector(this.hf, 3.35).addScaledVector(this.hu, -0.12);
    c[1]!.copy(C).addScaledVector(this.hf, 0.85);
    c[2]!.copy(C).addScaledVector(this.hf, -1.6).addScaledVector(this.hu, 0.1);
    c[3]!.copy(this.N);
    c[4]!.copy(this.S);
    c[5]!.copy(this.M);
    c[6]!.copy(this.H);
    for (let i = 0; i < 3; i++) this.ups[i]!.copy(this.hu);
    this.ups[3]!.copy(this.hu).add(this.tmp3.set(0, 1, 0)).normalize();
    for (let i = 4; i < CTRL_N; i++) this.ups[i]!.set(0, 1, 0);
  }

  private layoutTail() {
    for (let i = 0; i <= TAIL_N; i++) this.ctrl[7 + i]!.copy(this.tail[i]!);
  }

  private initTail() {
    for (const v of this.tailV) v.set(0, 0, 0);
  }

  /** Spring chain: each segment pulls toward its rest angle from its parent; gravity; the seat. */
  private stepTail(dt: number, t: number, rm: boolean) {
    const tl = this.tail;
    const H = this.H;
    // root follows the hips
    const back = this.tmp.copy(this.chest).multiplyScalar(-1);
    back.y = Math.min(back.y, -0.25);
    back.normalize();
    tl[0]!.copy(H).addScaledVector(back, 1.4);
    const curl = this.sp.tailCurl.x;
    const lift = this.sp.tailLift.x;
    const sub = 2;
    const h = dt / sub;
    const Y = this.tmp3.set(0, 1, 0);
    const dir = new THREE.Vector3().subVectors(tl[0]!, H).normalize();
    const rot = new THREE.Vector3();
    const yawB = this.rig.rotation.y;
    const cb = Math.cos(yawB);
    const sb = Math.sin(yawB);
    for (let s = 0; s < sub; s++) {
      dir.subVectors(tl[0]!, H).normalize();
      for (let i = 1; i <= TAIL_N; i++) {
        const p = tl[i]!;
        const v = this.tailV[i]!;
        const wave = rm ? 0 : Math.sin(t * 1.7 - i * 0.62) * 0.11 * (0.6 + 0.4 * Math.sin(t * 0.37));
        const yawA = (-0.25 * curl + wave) * (i < 2 ? 0.5 : 1);
        const pitchA = i <= 4 ? -0.12 + lift * (i === 1 ? 0.9 : 0.55) : -0.05;
        rot.copy(dir).applyAxisAngle(Y, yawA);
        const hx = Math.hypot(rot.x, rot.z) || 1;
        rot.set((rot.x / hx) * Math.cos(pitchA), Math.sin(pitchA), (rot.z / hx) * Math.cos(pitchA));
        const target = this.tmp2.copy(tl[i - 1]!).addScaledVector(rot, TAIL_SEG);
        const k = 260 * (1 - i / (TAIL_N + 4));
        v.addScaledVector(target.sub(p), k * h);
        v.y -= 980 * h * 0.12;
        v.multiplyScalar(Math.exp(-h * 9));
        p.addScaledVector(v, h);
        // keep the segment length
        const d = this.tmp2.subVectors(p, tl[i - 1]!);
        const len = d.length() || 1;
        p.copy(tl[i - 1]!).addScaledVector(d, TAIL_SEG / len);
        // lie on the seat (the seat spans x -13..13, z -7..7 in the mount)
        const r = PROFILE[7 + i]![2] * 0.92;
        const mx = cb * p.x + sb * p.z;
        const mz = -sb * p.x + cb * p.z;
        const onSeat = mx > -13 && mx < 13 && mz > -7 && mz < 7;
        if (onSeat && p.y < r) {
          p.y = r;
          if (v.y < 0) v.y *= -0.15;
          v.x *= 1 - Math.min(1, h * 10);
          v.z *= 1 - Math.min(1, h * 10);
        }
        dir.subVectors(p, tl[i - 1]!).normalize();
      }
    }
  }

  private buildSkin(br: number) {
    const sp = this.sp;
    const n = this.ringA.length;
    const swell = br * 0.045 + sp.inhale.x * 0.13;
    for (let i = 0; i < n; i++) {
      const a = this.ringA[i]!;
      const k = Math.min(CTRL_N - 1, Math.floor(a));
      const f = a - k;
      const P0 = PROFILE[k]!;
      const P1 = PROFILE[Math.min(CTRL_N - 1, k + 1)]!;
      const e = f * f * (3 - 2 * f);
      let w = P0[0] + (P1[0] - P0[0]) * e;
      let ht = P0[1] + (P1[1] - P0[1]) * e;
      let hb = P0[2] + (P1[2] - P0[2]) * e;
      if (a < 1) {
        // round broad snout
        const c = Math.sqrt(Math.max(0, 1 - (1 - a) * (1 - a)));
        w = PROFILE[1]![0] * c;
        ht = PROFILE[1]![1] * c;
        hb = PROFILE[1]![2] * c;
      } else if (a > CTRL_N - 2) {
        const c = Math.sqrt(Math.max(0, 1 - (a - (CTRL_N - 2)) ** 2));
        const T = PROFILE[CTRL_N - 2]!;
        w = T[0] * c;
        ht = T[1] * c;
        hb = T[2] * c;
      }
      // breathing in the trunk
      const trunk = smooth(3.0, 4.2, a) * (1 - smooth(5.6, 6.8, a));
      const s = 1 + swell * trunk;
      w *= s;
      ht *= 1 + swell * 0.7 * trunk;
      hb *= 1 + swell * 1.3 * trunk;
      // throat pouch under the jaw
      const throat = smooth(1.3, 2.1, a) * (1 - smooth(2.7, 3.5, a));
      hb += sp.pouch.x * 1.35 * throat;
      w += sp.pouch.x * 0.35 * throat;
      this.w[i] = w;
      this.ht[i] = ht;
      this.hb[i] = hb;
    }
    this.sweep.update(this.ctrl, this.ups, this.w, this.ht, this.hb);
  }

  private footRest(leg: Leg, out: THREE.Vector3): THREE.Vector3 {
    const ty = this.sp.torsoYaw.x * 0.4;
    if (leg.front) out.set(leg.side * 3.7, 0.32, 3.9);
    else out.set(leg.side * 4.0, 0.32, -1.0);
    out.applyAxisAngle(this.tmp3.set(0, 1, 0), leg.front ? ty : ty * 0.3);
    if (leg.front) out.x += this.sp.leanX.x * 0.35;
    return out.add(leg.restOff);
  }

  private stepLegs(dt: number, paws: [THREE.Vector3 | null, THREE.Vector3 | null]) {
    const left = new THREE.Vector3(Math.cos(this.sp.torsoYaw.x), 0, -Math.sin(this.sp.torsoYaw.x));
    const rest = new THREE.Vector3();
    const target = new THREE.Vector3();
    const Y = new THREE.Vector3(0, 1, 0);
    for (const leg of this.legs) {
      const s = leg.side;
      // anchors on the body
      if (leg.front) leg.anchor.copy(this.S).addScaledVector(left, s * 2.0).addScaledVector(this.chest, -0.3).add(this.tmp.set(0, -0.9, 0));
      else leg.anchor.copy(this.H).addScaledVector(left, s * 1.8).addScaledVector(this.chest, 0.35).add(this.tmp.set(0, -0.45, 0));
      const override = leg.front ? (s === 1 ? paws[0] : paws[1]) : null;
      this.footRest(leg, rest);
      if (override) {
        // a lifted paw: follows the gesture, comes back down with a step
        leg.lift = Math.min(1, leg.lift + dt * 5);
        target.copy(leg.plant).lerp(override, smooth(0, 1, leg.lift));
        leg.from.copy(target);
        leg.step = -2;
      } else if (leg.step === -2) {
        leg.lift = Math.max(0, leg.lift - dt * 4);
        leg.plant.lerp(rest, 1 - Math.exp(-dt * 10));
        target.copy(leg.plant).lerp(leg.from, smooth(0, 1, leg.lift));
        target.y += Math.sin(Math.PI * leg.lift) * 0.6;
        if (leg.lift <= 0) leg.step = -1;
      } else {
        if (leg.step < 0 && leg.plant.distanceTo(rest) > (leg.front ? 1.1 : 0.9)) {
          leg.step = 0;
          leg.from.copy(leg.plant);
          leg.to.copy(rest);
        }
        if (leg.step >= 0) {
          leg.step += dt / 0.3;
          const k = smooth(0, 1, leg.step);
          leg.plant.copy(leg.from).lerp(leg.to, k);
          leg.plant.y = 0.32 + Math.sin(Math.PI * Math.min(1, leg.step)) * 1.1;
          if (leg.step >= 1) {
            leg.step = -1;
            leg.plant.y = 0.32;
            leg.restOff.multiplyScalar(0.6);
          }
        }
        target.copy(leg.plant);
      }
      // two-bone IK, knee toward its pole
      const A = leg.anchor;
      const ankle = this.tmp2.copy(target).add(this.tmp.set(0, 0.42, 0));
      const d = this.tmp.subVectors(ankle, A);
      let dist = d.length();
      const maxD = (leg.l1 + leg.l2) * 0.999;
      if (dist > maxD) {
        ankle.copy(A).addScaledVector(d, maxD / dist);
        dist = maxD;
      }
      dist = Math.max(Math.abs(leg.l1 - leg.l2) + 0.05, dist);
      d.normalize();
      const pole = leg.front
        ? this.tmp3.set(s * 1.8, 0.35, -0.7).applyAxisAngle(Y, this.sp.torsoYaw.x)
        : this.tmp3.set(s * 1.4, 1.0, 0.6);
      pole.addScaledVector(d, -pole.dot(d)).normalize();
      const cosA = (leg.l1 * leg.l1 + dist * dist - leg.l2 * leg.l2) / (2 * leg.l1 * dist);
      const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
      leg.knee.copy(A).addScaledVector(d, leg.l1 * Math.cos(ang)).addScaledVector(pole, leg.l1 * Math.sin(ang));
      // foot direction: toes splayed out and forward; a lifted paw points where it goes
      if (leg.front) leg.footDir.set(s * 0.45, 0, 1);
      else leg.footDir.set(s * 0.95, 0, 0.45);
      leg.footDir.applyAxisAngle(Y, this.sp.torsoYaw.x * 0.5).normalize();
      const lifted = Math.max(leg.lift, leg.step >= 0 ? Math.sin(Math.PI * Math.min(1, leg.step)) * 0.5 : 0);
      if (lifted > 0) {
        this.tmp.subVectors(ankle, leg.knee).normalize();
        leg.footDir.lerp(this.tmp, lifted * 0.7).normalize();
      }
      const footPos = this.tmp.copy(ankle).add(this.tmp3.set(0, -0.42, 0));
      leg.foot.position.copy(footPos);
      this.m4.lookAt(this.tmp3.set(0, 0, 0), leg.footDir, Y);
      leg.foot.quaternion.setFromRotationMatrix(this.m4);
      leg.foot.quaternion.multiply(FLIP_Y);
      const spread = (leg.front && s === this.gestureSide ? this.sp.toes.x : 1) * (leg.front ? 0.55 : 0.5);
      const nt = leg.toes.length;
      for (let k = 0; k < nt; k++) {
        const a = (k / (nt - 1) - 0.5) * 2 * spread * (leg.front ? 1.25 : 1.5);
        const toe = leg.toes[k]!;
        const reach = 0.95 + (k === 1 || k === 2 ? 0.12 : 0);
        toe.position.set(Math.sin(a) * reach, 0.02, Math.cos(a) * reach + 0.22);
        toe.scale.set(1, 0.72, 1.15);
      }
      // the leg tube: from inside the body through the knee to the wrist
      leg.ctrl[0]!.copy(A).addScaledVector(this.tmp3.subVectors(leg.knee, A).normalize(), -1.0);
      leg.ctrl[1]!.copy(A);
      leg.ctrl[2]!.copy(leg.knee);
      leg.ctrl[3]!.copy(ankle);
      leg.ctrl[4]!.copy(footPos).addScaledVector(leg.footDir, 0.45).add(this.tmp3.set(0, 0.18, 0));
      leg.sweep.update(leg.ctrl, leg.ups, leg.w, leg.ht, leg.hb);
    }
  }

  private posHead(dt: number, lookAt: THREE.Vector3, rm: boolean) {
    const sp = this.sp;
    const yaw = sp.yaw.x;
    const pitch = sp.pitch.x;
    this.hf.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
    // the snout points a little below the gaze
    this.hf.y -= 0.12;
    this.hf.normalize();
    const right = this.tmp.crossVectors(this.hf, this.tmp3.set(0, 1, 0)).normalize();
    this.hu.crossVectors(right, this.hf).normalize();
    this.hu.applyAxisAngle(this.hf, sp.roll.x);
    this.hl.crossVectors(this.hu, this.hf).normalize();
    this.C.copy(this.N).addScaledVector(this.hf, 2.6).addScaledVector(this.hu, 1.3);
    this.fillCtrl();
    this.headGroup.position.copy(this.C);
    this.m4.makeBasis(this.hl, this.hu, this.hf);
    this.headGroup.quaternion.setFromRotationMatrix(this.m4);
    this.jaw.rotation.x = sp.jaw.x * 0.5;
    // eyes: aim at the target, quicker than the head, with small saccades
    if (this.time > this.nextSaccade) {
      this.nextSaccade = this.time + 0.5 + Math.random() * 1.6;
      if (!rm) this.saccade.set((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.08, 0);
    }
    this.headGroup.updateMatrixWorld(true);
    const inv = this.m4.copy(this.headGroup.matrix).invert();
    for (let e = 0; e < this.eyes.length; e++) {
      const eye = this.eyes[e]!;
      const local = this.tmp.copy(lookAt).applyMatrix4(inv).sub(eye.socket.position).normalize();
      local.add(this.saccade);
      // keep the gaze inside a cone in front of the head
      local.z = Math.max(local.z, 0.62);
      local.normalize();
      const d = this.eyeDir[e]!;
      d.lerp(local, 1 - Math.exp(-dt * 22)).normalize();
      eye.ball.quaternion.setFromUnitVectors(this.tmp2.set(0, 0, 1), d);
      const ps = Math.max(0.55, Math.min(1.35, sp.pupil.x));
      eye.pupil.scale.set(ps, ps, 1);
      // upper lid: tucked behind the eye when open, over the front when closed
      eye.lid.rotation.x = -1.2 + sp.lid.x * 2.77;
    }
  }

  private spots(dt: number, br: number, boost: number, wave: number, throb: number, t: number) {
    const base = MOOD_T[this.mood];
    const limited = this.charges.total > 0;
    const ash = this.sp.ash.x;
    for (const s of SPOTS) this.spotTarget(s.id, base, limited, s.head === true, s.u, br, boost, wave, throb, t, dt);
    this.spotTarget(LIMB_SPOT, base, limited, true, 0.3, br, boost, wave, throb, t, dt);
    for (let id = 0; id < SPOT_COUNT; id++) {
      const T = this.spotT[id]!.x * (1 - ash);
      const cv = this.skin.uSpotCol.value[id]!;
      if (T < 520) {
        cv.set(0, 0, 0);
        this.skin.uSpotAsh.value[id] = Math.max(ash, 1 - T / 520);
      } else {
        heatLinear(T, this.col);
        const ha = heatAmount(T);
        const inten = 0.25 + 1.35 * ha * ha;
        cv.set(this.col.r * inten, this.col.g * inten, this.col.b * inten);
        this.skin.uSpotAsh.value[id] = ash;
      }
    }
  }

  private spotTarget(id: number, base: number, limited: boolean, head: boolean, u: number, br: number, boost: number, wave: number, throb: number, t: number, dt: number) {
    let T = base;
    if (limited && !head) {
      const ci = CHARGE_ORDER.indexOf(id);
      if (ci < 0 || ci >= this.charges.total) T = Math.min(T, 760);
      else if (ci >= this.charges.remaining) T = 640;
      else if (ci === this.charges.remaining - 1 && this.fire.level > 0.1) T = base + 100 + 60 * Math.sin(t * 24);
    }
    if (T > 600) {
      T += br * 22 + boost;
      if (throb > 0) T += throb * 130 * Math.sin(t * 2 * Math.PI * 2.2);
      if (wave >= 0) T += 190 * Math.exp(-((u - wave * 1.1) ** 2) / 0.006);
    }
    this.spotT[id]!.step(T, dt, T > this.spotT[id]!.x ? 14 : 4);
  }
}
