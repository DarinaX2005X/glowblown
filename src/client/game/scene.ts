// three.js workshop scene. Loaded with a dynamic import from the expanded view only, so the inline
// view never downloads it. The game (main.tsx, loop.ts) creates it, feeds it the simulation's view
// every frame and asks it where things are on screen; the renderer owns the camera, the room, the
// glass, the order's ghost, Sal's place on the bench and what happens to the piece at the end.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLASS_INFO, type LiveFit, type Order, type Outcome, type SimView } from '../../shared/sim';
import { SCALE_STEPS, TIER_SETTINGS, pixelRatioFor, type Tier } from './quality';
import { Caustic } from './render/caustic';
import { Spring3, easeFlow, orientation, shotFor, solveFraming, type Shot } from './render/camera';
import { Fx } from './render/fx';
import { Ghost } from './render/ghost';
import { GlassMesh, coolCurve, type GlassLook } from './render/glass';
import { glowChroma, glowIntensity, heatAmount } from './render/heat';
import { LAYER_GLASS, LAYER_OVER, Pipeline } from './render/pipeline';
import { GLASS_COLOR, createFrame, readSim, readTarget, type Target } from './render/simView';
import { Workshop } from './render/workshop';
import { createSal, type Sal } from './sal';

export type ScenePhase = 'idle' | 'play' | 'cooling' | 'done';
export type SceneView = {
  phase?: ScenePhase;
  /** Sal is breathing fire on the glass right now (lights the drop and the table). */
  fire?: boolean;
  /** Live comparison with the order (session.fit()): lights the ghost where the glass reached it. */
  fit?: LiveFit | null;
};
export type HitZone = 'sal' | 'glass' | 'marver' | 'pipe';
export type AnchorName = 'glass' | 'tip' | 'sal' | 'pipe' | 'marver' | 'mouth';
export type Anchor = { x: number; y: number; r: number };

export type Scene = {
  /** Draw one frame. Keep calling it after the attempt ends until whenSettled() resolves. */
  render(view: SimView, opts?: SceneView): void;
  /** What is under a pointer (CSS px from the canvas corner). Sal wins over glass, glass over the table. */
  hit(x: number, y: number): HitZone | null;
  /** Millimetres from the pipe end along the axis for a pointer on the glass (jacks). */
  axialMm(x: number, y: number): number;
  /** Where a thing is on screen (CSS px) and roughly how big. */
  anchor(name: AnchorName): Anchor | null;
  /** New attempt: the order's vessel, a fresh drop on the pipe, the working shot (a cut). */
  reset(order: Order): void;
  /** The one camera move of the session: the finished piece is carried to the windowsill. */
  toSill(): Promise<void>;
  /** Resolves when the end of the attempt has played out (cooling, crack, shards, fall). */
  whenSettled(): Promise<Outcome>;
  /**
   * A race: the rival's run drawn as a see-through piece on its own pipe just behind the player's.
   * The view is read every frame (pass the companion's live view once); null removes it.
   */
  setRival(view: SimView | null): void;
  /** Where the rival's piece is on screen (for a name tag), or null when there is none. */
  rivalAnchor(): Anchor | null;
  readonly sal: Sal | null;
  setTier(tier: Tier): void;
  /** Resolution step within the tier's pixel budget (quality.ts SCALE_STEPS; 0 = full). */
  setScale(step: number): void;
  /** GPU time of a recent frame, ms; -1 where the browser has no GPU timer. */
  readonly gpuMs: number;
  /** Every shader of the room, the glass, Sal and the effects is compiled (or 6 s passed). */
  readonly ready: Promise<void>;
  resize(): void;
  dispose(): void;
  readonly gl: WebGLRenderingContext | WebGL2RenderingContext;
  /** Internals for the render lab; not for the game. */
  readonly _debug?: unknown;
};

/** The gaffer's hands: the pipe tilts about this point, far back along it. */
const PIVOT_X = -4;
const COOL_S = 1.8;
/** Hot glass is the brightest thing in the room, brighter than the furnace mouth behind it. */
const GLOW_GAIN = 1.7;

/**
 * Where the furniture stands for each screen shape, in cm along the stage axes (a: to the right
 * on screen, b: away from the camera) from the centre of the piece. Phones: Sal sits low and to
 * the right of the piece, within the thumb's reach and above the breath zone; the furnace mouth
 * glows above and behind him; the window is cut by the top-left corner.
 */
const PLACE = {
  tall: { salA: 0.85, salA0: 4, salB: -10, salScale: 0.66, mouthA: 18, mouthB: 125, mouthY: -14, winA: 18, winY: 16 },
  square: { salA: 1.0, salA0: 12, salB: -2, salScale: 0.85, mouthA: 30, mouthB: 125, mouthY: -15, winA: 26, winY: 14 },
  wide: { salA: 1.0, salA0: 18, salB: 6, salScale: 0.85, mouthA: 40, mouthB: 125, mouthY: -16, winA: 30, winY: 14 },
};

/** Screen points (NDC) where the jacks' tips and the paddle's board lie on the near marver. */
const TOOLS = {
  tall: { jacks: [-0.3, -0.42], paddle: [0.42, -0.7] },
  square: { jacks: [-0.4, -0.45], paddle: [0.5, -0.7] },
  wide: { jacks: [-0.42, -0.42], paddle: [0.55, -0.62] },
} as const;

type EndState = {
  kind: Outcome;
  t: number;
  settled: boolean;
  crack: number;
  shardsDone: boolean;
  falling: boolean;
  landed: boolean;
  landT: number;
  vel: THREE.Vector3;
  heat: number;
};

type SillMove = {
  t: number;
  dur: number;
  fromCam: THREE.Vector3;
  fromQ: THREE.Quaternion;
  toCam: THREE.Vector3;
  toQ: THREE.Quaternion;
  relFrom: THREE.Matrix4;
  relTo: THREE.Matrix4;
  resolve: () => void;
};

export function createScene(canvas: HTMLCanvasElement, tier: Tier): Scene {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  // reading a program's log after it links waits for the GPU process to finish everything queued
  // before it (150 ms on Intel graphics on the first breath of fire); shader errors are a
  // development matter
  const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  renderer.debug.checkShaderErrors = !!env?.DEV;
  let settings = { ...TIER_SETTINGS[tier] };
  let scaleStep = 0;
  // the canvas size, kept by a ResizeObserver: reading clientWidth every frame would force a
  // style and layout pass whenever the HUD has changed anything since the last frame
  let cssW = canvas.clientWidth || 1;
  let cssH = canvas.clientHeight || 1;
  const sizeObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => {
          const r = entries[entries.length - 1]?.contentRect;
          if (r) {
            cssW = Math.max(1, Math.round(r.width));
            cssH = Math.max(1, Math.round(r.height));
          }
        })
      : null;
  sizeObserver?.observe(canvas);
  renderer.setPixelRatio(pixelRatioFor(tier, scaleStep, cssW, cssH, window.devicePixelRatio || 1));

  const scene = new THREE.Scene();
  // matrices are updated once per frame by hand (render() below), not on every pass
  scene.matrixWorldAutoUpdate = false;
  scene.fog = new THREE.Fog(new THREE.Color('#16100e').convertSRGBToLinear(), 220, 700);
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 2000);

  // shared by every glass shader in the room: where the window and the furnace mouth are
  const room: Record<string, THREE.IUniform> = {
    uWinPos: { value: new THREE.Vector3(-60, 30, -120) },
    uWinRight: { value: new THREE.Vector3(1, 0, 0) },
    uWinUp: { value: new THREE.Vector3(0, 1, 0) },
    uWinHalf: { value: new THREE.Vector2(26, 38) },
    uMouthPos: { value: new THREE.Vector3(60, 10, -90) },
    uMouthR: { value: 11 },
  };

  const envRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const pipeline = new Pipeline(renderer, { dpr: settings.dpr, bloomLevels: settings.bloomLevels, shimmer: settings.shimmer });
  const ws = new Workshop(scene, room);

  // ---------------------------------------------------------------- the pipe and the glass
  const tiltPivot = new THREE.Group();
  tiltPivot.position.set(PIVOT_X, 0, 0);
  const pipeGroup = new THREE.Group();
  pipeGroup.position.set(-PIVOT_X, 0, 0);
  tiltPivot.add(pipeGroup);
  scene.add(tiltPivot);
  const spin = new THREE.Group();
  pipeGroup.add(spin);

  const glass = new GlassMesh(envRT.texture, pipeline.rtRefr.texture, room);
  glass.outer.layers.set(LAYER_GLASS);
  spin.add(glass.group);

  const ghost = new Ghost(room);
  ghost.group.traverse((o) => o.layers.set(LAYER_OVER));
  pipeGroup.add(ghost.group);

  // the rival in a race: the same glass, see-through, on a faint pipe just behind the player's
  const rival = new GlassMesh(envRT.texture, pipeline.rtRefr.texture, room);
  for (const k of ['uScene', 'uRes', 'uView'] as const) rival.outerMat.uniforms[k] = glass.outerMat.uniforms[k]!;
  rival.outerMat.uniforms['uAlpha']!.value = 0.42;
  rival.outerMat.transparent = true;
  rival.outerMat.depthWrite = false;
  rival.outer.layers.set(LAYER_GLASS);
  rival.inner.visible = false;
  const rivalGroup = new THREE.Group();
  const rivalSpin = new THREE.Group();
  rivalGroup.add(rivalSpin);
  rivalSpin.add(rival.group);
  const rivalPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 120, 10, 1).rotateZ(Math.PI / 2).translate(-60.5, 0, 0),
    // a dark steel silhouette: it reads as a second blowpipe, not as a shaft of light
    new THREE.MeshBasicMaterial({ color: 0x2a2420, transparent: true, opacity: 0.6, depthWrite: false })
  );
  rivalGroup.add(rivalPipe);
  rivalGroup.visible = false;
  scene.add(rivalGroup);
  let rivalView: SimView | null = null;
  const rivalFrame = createFrame();

  const steel = new THREE.MeshStandardMaterial({ color: 0x8a8480, roughness: 0.42, metalness: 0.9 });
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 170, 16, 1), steel);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.x = -85 - 0.5;
  pipeGroup.add(pipe);
  const pipeHotMat = new THREE.MeshBasicMaterial({ color: 0xff4a08, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const pipeHot = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 2.4, 16, 1), pipeHotMat);
  pipeHot.rotation.z = Math.PI / 2;
  pipeHot.position.x = -1.2;
  pipeGroup.add(pipeHot);
  // a brass collar with notches near the hands: shows the pipe turning
  const collar = new THREE.Group();
  const tinted = (g: THREE.BufferGeometry, hex: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex).convertSRGBToLinear();
    const n = (ng.attributes['position'] as THREE.BufferAttribute).count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return ng;
  };
  const collarParts = [tinted(new THREE.CylinderGeometry(1.7, 1.7, 3.4, 20, 1).rotateZ(Math.PI / 2), 0x7a6440)];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const g = new THREE.BoxGeometry(3.5, 0.4, 0.6);
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(a).setPosition(0, Math.cos(a) * 1.7, Math.sin(a) * 1.7));
    collarParts.push(tinted(g, 0xd8c89a));
  }
  collar.add(new THREE.Mesh(mergeGeometries(collarParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.8 })));
  collar.position.x = -22;
  pipeGroup.add(collar);
  // jacks: two rounded steel blades that close on the glass where the finger holds
  const jacks = new THREE.Group();
  const jawMat = new THREE.MeshStandardMaterial({ color: 0x3a3634, roughness: 0.3, metalness: 0.92 });
  const mkJaw = (sign: number) => {
    const jaw = new THREE.Group();
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.2, 12), jawMat);
    edge.rotation.x = Math.PI / 2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 22), jawMat);
    arm.position.set(0, sign * 0.4, 11);
    jaw.add(edge, arm);
    return jaw;
  };
  const jawTop = mkJaw(1);
  const jawBot = mkJaw(-1);
  jacks.add(jawTop, jawBot);
  jacks.visible = false;
  pipeGroup.add(jacks);

  const glassLight = new THREE.PointLight(0xff8840, 0, 0, 1.4);
  scene.add(glassLight);
  const fireLight = new THREE.PointLight(0xffa040, 0, 0, 1.5);
  scene.add(fireLight);

  const fx = new Fx(scene, ws.sprite, envRT.texture);
  const caustic = new Caustic();
  scene.add(caustic.group);

  // ---------------------------------------------------------------- Sal on the bench
  const salMount = new THREE.Group();
  scene.add(salMount);
  let sal: Sal | null = null;
  try {
    sal = createSal({ mount: salMount, scene, camera, fireLight, reducedMotion: reduced }, tier);
    sal.setQuality(tier);
  } catch (e) {
    console.error('[scene] Sal failed to load', e);
    sal = null;
  }
  ws.setDecor(tier);

  // ---------------------------------------------------------------- state
  const frame = createFrame();
  let target: Target | null = null;
  /** The order needs tilting (necks, icicles): the piece hangs below the pipe. */
  let hanging = false;
  let shot: Shot = shotFor(1);
  const camSpring = new Spring3(0.8);
  const camGoal = new THREE.Vector3();
  let camSnapped = false;
  let subjectKey = '';
  let time = 0;
  let last = performance.now();
  let end: EndState | null = null;
  let settleWaiters: Array<(o: Outcome) => void> = [];
  let sill: SillMove | null = null;
  let onSill = false;
  let sillUsed = false;
  let marverVis = 0;
  let fireVis = 0;
  let jackVis = 0;
  let shake = 0;
  let flash = 0;
  let idleTheta = 0;
  let displayMeanT = 25;
  let lastW = 0;
  let lastH = 0;
  let lastPR = 0;
  let bakedKey = '';
  let disposed = false;
  const tint = new THREE.Color();
  const look: GlassLook = {
    tint: new THREE.Color('#cdeee2').convertSRGBToLinear(),
    opal: 0,
    ruby: new THREE.Color('#ff5d78').convertSRGBToLinear(),
    canes: 0,
    caneColor: new THREE.Color('#6f93ff').convertSRGBToLinear(),
    glowGain: GLOW_GAIN,
    absorb: 0.25,
  };
  glass.setLook(look);
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const glassCenterW = new THREE.Vector3();
  const sillPiece = new THREE.Group();
  scene.add(sillPiece);

  // ---------------------------------------------------------------- layout
  /** Size of what the camera must hold: the order's vessel or the glass, whichever is larger. */
  function subject(): { L: number; R: number } {
    // never frame tighter than a mid-sized flask: a 3 cm ornament still reads large, and Sal, the
    // pipe and the furnace keep the size they have in the world instead of filling the screen
    const tall = camera.aspect < 0.8;
    const L = Math.max(target ? target.length : 0, glass.length, tall ? 9 : 11);
    const R = Math.max(target ? target.maxR : 0, glass.maxR, tall ? 3.8 : 4.5);
    return { L, R };
  }

  /** Centre of what the camera holds: the middle of the real piece or vessel, padded sizes aside. */
  function subjectCenter(): THREE.Vector3 {
    const real = Math.max(target ? target.length : 0, glass.length, 4);
    return new THREE.Vector3(real * 0.5 - 1, 0, 0);
  }

  function corners(L: number, R: number): THREE.Vector3[] {
    const c = subjectCenter();
    const out: THREE.Vector3[] = [];
    for (const x of [c.x - L * 0.5 - 1, c.x + L * 0.5 + 1])
      for (const y of [-R - 1, R + 1]) for (const z of [-R - 1, R + 1]) out.push(new THREE.Vector3(x, y, z));
    return out;
  }

  /** Camera goal for the current subject (fixed angle, distance by size). */
  function frameSubject(): void {
    const { L, R } = subject();
    const key = `${Math.round(L * 2)}:${Math.round(R * 2)}:${shot.fov}:${camera.aspect.toFixed(3)}`;
    if (key === subjectKey) return;
    subjectKey = key;
    const c = subjectCenter();
    const probe = camera.clone();
    solveFraming(probe, shot, c, corners(L, R), camGoal);
  }

  /** Builds the room around the working shot for this screen shape. */
  function layout(): void {
    const aspect = camera.aspect;
    shot = shotFor(aspect);
    subjectKey = '';
    const { L, R } = subject();
    const c = subjectCenter();
    const cam = camera.clone();
    cam.aspect = aspect;
    const pos = solveFraming(cam, shot, c, corners(L, R));
    camGoal.copy(pos);
    cam.position.copy(pos);
    cam.quaternion.copy(orientation(shot.yaw, shot.pitch));
    cam.updateMatrixWorld(true);
    // Stage axes: right on screen and away from the camera, both horizontal. Furniture stands at
    // believable heights; how far right and back it stands is chosen per screen shape.
    const SR = new THREE.Vector3(Math.cos(shot.yaw), 0, -Math.sin(shot.yaw));
    const SB = new THREE.Vector3(-Math.sin(shot.yaw), 0, -Math.cos(shot.yaw));
    const at = (a: number, b: number, y: number) => c.clone().addScaledVector(SR, a).addScaledVector(SB, b).setY(y);
    const tall = aspect < 0.8;
    const wide = aspect >= 1.25;
    // on days the piece is drawn down by gravity the pipe tips steeply: the marver sits lower so
    // the hanging neck clears it
    const hangs = hanging ? Math.max(0, (target ? target.length : L) * 0.95 - 4) : 0;
    const tableY = -(Math.max(R + 5, hangs + 3, 9));
    const P = tall ? PLACE.tall : wide ? PLACE.wide : PLACE.square;
    // Sal is sized to the order, not to the room: next to a 3 cm ornament a full-size Sal would
    // outweigh the drop, the main object of the screen
    const realR = Math.max(target ? target.maxR : 0, 3);
    const salK = THREE.MathUtils.clamp(realR / 6.5, 0.55, 1.15);
    let seat = at(R * P.salA + P.salA0 * salK, P.salB * salK, tableY + 4 * salK);
    if (tall) {
      // phone: Sal sits where the frame has room, below and to the right of the order's vessel,
      // never between the camera and the drop: the seat is where the ray through that screen
      // point meets the table, and never nearer to the camera than the piece
      const tanV = Math.tan(THREE.MathUtils.degToRad(shot.fov) / 2);
      const dir = new THREE.Vector3(0.5 * tanV * aspect, -0.3 * tanV, -1).normalize().applyQuaternion(cam.quaternion);
      const t = (tableY + 4 * salK - pos.y) / Math.min(-1e-3, dir.y);
      const hitP = pos.clone().addScaledVector(dir, t);
      const depthOf = (p: THREE.Vector3) => p.clone().sub(pos).dot(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion));
      if (depthOf(hitP) >= depthOf(c) - 4) seat = hitP;
    }
    const rk = THREE.MathUtils.clamp(Math.max(R / 7, L / 17), 0.6, 1.3);
    const mouth = at(R + P.mouthA * rk, P.mouthB * rk, P.mouthY * rk);
    const win = at(-(L * 0.5 + P.winA * rk), (P.mouthB + 56 - 1.5) * rk, P.winY * rk);
    ws.thaw();
    ws.place({
      mouth,
      seat,
      window: win,
      tableY,
      tableCenter: new THREE.Vector3(c.x + 5, tableY, 32),
      floorY: tableY - 70,
      yaw: shot.yaw,
      camera: pos,
      work: c,
      benchScale: salK,
      roomScale: rk,
    });
    // the tools on the near steel, found through screen points like Sal's seat: jacks lower left
    // with their tips toward the drop, the paddle lower right, both running out of the frame
    {
      const tanV = Math.tan(THREE.MathUtils.degToRad(shot.fov) / 2);
      const onTable = (nx: number, ny: number) => {
        const dir = new THREE.Vector3(nx * tanV * aspect, ny * tanV, -1).normalize().applyQuaternion(cam.quaternion);
        return pos.clone().addScaledVector(dir, (tableY - pos.y) / Math.min(-1e-3, dir.y));
      };
      const T = tall ? TOOLS.tall : wide ? TOOLS.wide : TOOLS.square;
      ws.placeTools(
        tableY,
        { at: onTable(T.jacks[0], T.jacks[1]), toward: onTable(-1.4, T.jacks[1] - 0.8) },
        { at: onTable(T.paddle[0], T.paddle[1]), toward: onTable(1.6, T.paddle[1] - 0.25) }
      );
    }
    salMount.scale.setScalar(P.salScale * salK);
    ws.freeze();
    fx.mouth.copy(ws.mouthCenter);
    fx.mouthDir.set(0, 0, 1).transformDirection(ws.furnace.matrixWorld);
    fx.floorY = tableY - 70;
    fx.table.copy(ws.tableBox);
    // Sal on the bench, chest between the glass and the camera; local -x looks at the glass
    salMount.position.copy(seat);
    const toGlass = c.clone().sub(seat).setY(0).normalize();
    const toCam = pos.clone().sub(seat).setY(0).normalize();
    const look = toGlass.clone().multiplyScalar(0.7).add(toCam.multiplyScalar(0.3)).normalize();
    salMount.rotation.set(0, Math.atan2(look.z, -look.x), 0);
    // the reflection cube is six renders of the room: redo it only when the room moved (a new
    // attempt at the same order and screen keeps it)
    const r1 = (v: THREE.Vector3) => `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)}`;
    const envKey = `${r1(mouth)}|${r1(seat)}|${r1(win)}|${tableY.toFixed(1)}|${salK.toFixed(3)}|${rk.toFixed(3)}|${shot.yaw.toFixed(3)}`;
    if (envKey !== bakedKey) {
      bakedKey = envKey;
      bakeEnv();
    }
    if (!camSnapped) {
      camSpring.snap(camGoal);
      camSnapped = true;
    }
  }

  function bakeEnv(): void {
    const cubeCam = new THREE.CubeCamera(1, 1500, envRT);
    cubeCam.position.set(6, 0, 0);
    scene.updateMatrixWorld();
    cubeCam.updateMatrixWorld(true);
    const hidden = [tiltPivot, fx.embers, fx.sparks, fx.shards, caustic.group, sillPiece, rivalGroup];
    const was = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    cubeCam.update(renderer, scene);
    hidden.forEach((o, i) => (o.visible = was[i]!));
    scene.environment = envRT.texture;
  }

  /** Per frame: follows the observed canvas size and the governor's resolution, cheaply. */
  function fit(): void {
    const w = cssW;
    const h = cssH;
    // the canvas and the targets follow the tier's budget; the governor's finer steps only change
    // how much of the targets a frame fills (pipeline.setScale), which costs nothing
    const pr = pixelRatioFor(tier, 0, w, h, window.devicePixelRatio || 1);
    if (w === lastW && h === lastH && pr === lastPR) return;
    const aspectChanged = Math.abs(w / h - lastW / Math.max(1, lastH)) > 0.01;
    lastW = w;
    lastH = h;
    lastPR = pr;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    const dpr = renderer.getPixelRatio();
    const pw = Math.max(1, Math.floor(w * dpr));
    const ph = Math.max(1, Math.floor(h * dpr));
    pipeline.setSize(pw, ph);
    glass.outerMat.uniforms['uScene']!.value = pipeline.rtRefr.texture;
    (glass.outerMat.uniforms['uRes']!.value as THREE.Vector2).set(pw, ph);
    pipeline.view(glass.outerMat.uniforms['uView']!.value as THREE.Vector2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.composite.uniforms['uAspect']!.value = w / h;
    if (aspectChanged) {
      camSnapped = false;
      layout();
      if (onSill) placeSillCamera(true);
    }
  }

  /** On demand (window resize, start): reads the canvas size now instead of waiting for the observer. */
  function resize(): void {
    cssW = canvas.clientWidth || 1;
    cssH = canvas.clientHeight || 1;
    fit();
  }

  function setTier(t: Tier): void {
    if (t === tier && lastW > 0) return;
    tier = t;
    settings = { ...TIER_SETTINGS[t] };
    pipeline.setBloomLevels(settings.bloomLevels);
    pipeline.settings.shimmer = settings.shimmer;
    fx.sparkScale = settings.sparkScale;
    sal?.setQuality(t);
    ws.setDecor(t);
    fit();
  }

  function setScale(step: number): void {
    scaleStep = Math.max(0, Math.min(SCALE_STEPS.length - 1, step));
    pipeline.setScale(SCALE_STEPS[scaleStep]!);
    pipeline.view(glass.outerMat.uniforms['uView']!.value as THREE.Vector2);
  }

  // ---------------------------------------------------------------- order and attempt
  function applyLook(o: Order): void {
    const info = GLASS_INFO[o.glass] ?? GLASS_INFO.clear;
    const key = info.color;
    tint.set(GLASS_COLOR[key] ?? GLASS_COLOR.clear).convertSRGBToLinear();
    const density: Record<string, number> = { clear: 0.06, sea: 0.18, cobalt: 0.34, amber: 0.3, ruby: 0.32, smoke: 0.26, opal: 0.1 };
    look.tint.copy(o.glass === 'ruby' ? new THREE.Color(GLASS_COLOR.clear).convertSRGBToLinear() : tint);
    look.absorb = (o.glass === 'ruby' ? 0.32 : (density[key] ?? 0.1)) * 4;
    look.opal = o.glass === 'opal' ? 1 : 0;
    look.glowGain = GLOW_GAIN * (o.glass === 'cobalt' ? 0.72 : o.glass === 'opal' ? 0.8 : 1);
    if (o.casing) {
      look.tint.lerp(new THREE.Color(GLASS_COLOR[o.casing.color] ?? GLASS_COLOR.clear).convertSRGBToLinear(), Math.min(0.85, o.casing.frac * 3));
      look.absorb = Math.max(look.absorb, 1.0);
    }
    look.canes = o.stripes ? o.stripes.count : 0;
    if (o.stripes) look.caneColor.set(GLASS_COLOR[o.stripes.color] ?? GLASS_COLOR.cobalt).convertSRGBToLinear();
    glass.setLook(look);
    rival.setLook(look);
  }

  function setRival(v: SimView | null): void {
    rivalView = v;
    if (!v) rivalGroup.visible = false;
  }

  /** The rival's piece follows its own run, on its pipe behind and above the player's. */
  function updateRival(): void {
    const show = !!rivalView && !sill && !onSill && tiltPivot.visible;
    rivalGroup.visible = show;
    if (!show || !rivalView) return;
    readSim(rivalView, rivalFrame);
    if (rivalFrame.n >= 2) rival.update(rivalFrame);
    rival.setCool(rivalFrame.outcome ? 1 : 0);
    rival.group.visible = rivalFrame.outcome !== 'burst' && rivalFrame.outcome !== 'dropped';
    rivalSpin.rotation.x = -rivalFrame.angle;
    const { R } = subject();
    const tall = camera.aspect < 0.8;
    const back = Math.max(R * (tall ? 2.2 : 2.4), tall ? 8 : 10);
    const right = tall ? -R * 0.5 : R * 1.5 + 3;
    // away from the camera, smaller. Desktop: to the furnace side, beside the player's piece.
    // Phone: below and behind it, over the table, where neither slip (top corners) nor Sal sits
    rivalGroup.position.set(
      -Math.sin(shot.yaw) * back + Math.cos(shot.yaw) * right,
      tall ? -(R * 1.05 + 1.5) : R * 0.35 + 1,
      -Math.cos(shot.yaw) * back - Math.sin(shot.yaw) * right
    );
    rivalGroup.rotation.set(0, 0, -Math.min(rivalFrame.tilt, 0.6));
    rivalGroup.updateMatrixWorld(true);
  }

  function reset(o: Order): void {
    target = readTarget(o);
    hanging = (o.techniques ?? []).includes('tilt') || ['longneck', 'icicle', 'teardrop'].includes(o.shape);
    ghost.setTarget(target.z, target.r, target.n);
    ghost.setAlpha(1, 0);
    // the walk to the sill hides the order's vessel; every new piece has its order again
    ghost.group.visible = true;
    applyLook(o);
    end = null;
    sill = null;
    onSill = false;
    ws.setSillLight(false);
    // the piece back on the pipe
    if (glass.group.parent !== spin) {
      glass.group.removeFromParent();
      spin.add(glass.group);
    }
    glass.group.position.set(0, 0, 0);
    glass.group.rotation.set(0, 0, 0);
    glass.group.scale.set(1, 1, 1);
    glass.group.visible = true;
    glass.setCool(0);
    glass.outerMat.uniforms['uCrack']!.value = 0;
    glass.outerMat.uniforms['uGlint']!.value = 0;
    fx.clear();
    caustic.group.visible = false;
    flash = 0;
    shake = 0;
    tiltPivot.visible = true;
    camSnapped = false;
    layout();
    camSpring.snap(camGoal);
  }

  // ---------------------------------------------------------------- end of an attempt
  function startEnd(kind: Outcome): void {
    end = { kind, t: 0, settled: false, crack: 0, shardsDone: false, falling: false, landed: false, landT: 0, vel: new THREE.Vector3(), heat: frame.meanT };
    const u = glass.outerMat.uniforms;
    const failZ = frame.failAt >= 0 && frame.failAt < frame.n ? frame.z[frame.failAt]! : glass.length * 0.6;
    (u['uCrackAt']!.value as THREE.Vector3).set(failZ, Math.random() * 6.28, Math.random() * 10);
    if (kind === 'burst') {
      flash = reduced ? 0 : 0.35;
      shake = reduced ? 0 : 1.2;
      shatter(26, frame.meanT);
    } else if (kind === 'dropped') {
      // the gather leaves the pipe keeping its world pose, then falls
      glass.group.updateWorldMatrix(true, false);
      const m = glass.group.matrixWorld.clone();
      glass.group.removeFromParent();
      scene.add(glass.group);
      m.decompose(glass.group.position, glass.group.quaternion, glass.group.scale);
      end.falling = true;
      end.vel.set(-6, -10, 2);
    } else if (kind === 'unfinished') {
      end.settled = true;
    }
  }

  function shatter(speed: number, heat: number): void {
    const g = (glass.outer.geometry.attributes['position'] as THREE.BufferAttribute).array as Float32Array;
    glass.outer.updateWorldMatrix(true, false);
    const mw = glass.outer.matrixWorld;
    const nv = g.length / 3;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < 130; k++) {
      const v = Math.floor(Math.random() * nv);
      pts.push(new THREE.Vector3(g[v * 3]!, g[v * 3 + 1]!, g[v * 3 + 2]!).applyMatrix4(mw));
    }
    glass.group.localToWorld(glassCenterW.copy(glass.center));
    fx.spawnShards(pts, glassCenterW, speed, heat, look.tint);
    fx.burstSparks(glassCenterW, 40, 42, 0.6, heat > 700 ? 1 : 0.3);
    glass.group.visible = false;
  }

  function updateEnd(dt: number): void {
    if (!end) return;
    end.t += dt;
    const e = end;
    const u = glass.outerMat.uniforms;
    const cool = reduced ? 1 : easeFlow(e.t / COOL_S);
    if (e.kind === 'intact' || e.kind === 'cracked' || e.kind === 'shattered') {
      glass.setCool(cool);
      if (e.kind === 'intact') {
        const g = (e.t - COOL_S) / 0.55;
        u['uGlint']!.value = g > 0 && g < 1 && !reduced ? g : 0;
        if (e.t > COOL_S + 0.6) settle();
      } else {
        if (e.t > COOL_S * 0.7) {
          if (e.crack === 0) {
            shake = reduced ? 0 : 0.4;
            sal?.react(e.kind);
          }
          e.crack = Math.min(1, e.crack + dt * (reduced ? 10 : 1.5));
          u['uCrack']!.value = e.crack;
        }
        if (e.kind === 'shattered' && e.t > COOL_S * 0.7 + 0.75 && !e.shardsDone) {
          e.shardsDone = true;
          flash = reduced ? 0 : 0.2;
          shake = reduced ? 0 : 1.4;
          shatter(16, 22 + (frame.meanT - 22) * (1 - cool));
        }
        if (e.t > COOL_S + (e.kind === 'shattered' ? 1.4 : 0.8)) settle();
      }
      if (e.kind === 'intact' && e.t > COOL_S && e.t - dt <= COOL_S) sal?.react('intact');
    } else if (e.kind === 'burst') {
      if (e.t > 1.6) settle();
    } else if (e.kind === 'dropped') {
      if (e.falling && !e.landed) {
        e.vel.y -= 520 * dt;
        glass.group.position.addScaledVector(e.vel, dt);
        glass.group.rotateZ(-dt * 1.4);
        glass.group.localToWorld(glassCenterW.copy(glass.center));
        const ground = fx.groundAt(glassCenterW);
        if (glassCenterW.y - glass.maxR * 0.6 < ground) {
          e.landed = true;
          e.landT = e.t;
          shake = reduced ? 0 : 1.6;
          tmp.copy(glassCenterW).setY(ground + 0.05);
          fx.burstSparks(tmp, 46, 36, 0.7, 1);
          fx.startPuddle(tmp, frame.meanT, glass.length * 1.6 + glass.maxR * 2);
        }
      } else if (e.landed) {
        const k = reduced ? 1 : easeFlow((e.t - e.landT) / 0.45);
        // the hot gather slumps into the puddle
        const s = 1 - 0.6 * k;
        glass.group.scale.set(1 + 0.3 * k, s, 1 + 0.3 * k);
        glass.group.localToWorld(glassCenterW.copy(glass.center));
        const ground = fx.groundAt(glassCenterW);
        glass.group.position.y += (ground + glass.maxR * 0.25 - glassCenterW.y) * Math.min(1, dt * 10);
        glass.setCool(Math.min(0.85, (e.t - e.landT) / 6));
        if (e.t - e.landT > 2.0) settle();
      }
    }
  }

  function settle(): void {
    if (!end || end.settled) return;
    end.settled = true;
    const o = end.kind;
    const w = settleWaiters;
    settleWaiters = [];
    w.forEach((f) => f(o));
  }

  // ---------------------------------------------------------------- the walk to the windowsill
  function sillShot(aspect: number): Shot {
    // the result panel covers the bottom half on a phone and the right ~40 % on a wide screen
    if (aspect < 0.8)
      return { yaw: shot.yaw, pitch: THREE.MathUtils.degToRad(10), fov: 38, at: new THREE.Vector2(0, 0.42), box: new THREE.Vector2(0.42, 0.22) };
    return { yaw: shot.yaw, pitch: THREE.MathUtils.degToRad(9), fov: 32, at: new THREE.Vector2(-0.3, 0.04), box: new THREE.Vector2(0.2, 0.32) };
  }

  /** World box of the glass under a rotation q (no translation), from its rings. */
  function posedBox(q: THREE.Quaternion, out: THREE.Box3): THREE.Box3 {
    out.makeEmpty();
    const a = tmp2.set(1, 0, 0).applyQuaternion(q);
    const ex = Math.sqrt(Math.max(0, 1 - a.x * a.x));
    const ey = Math.sqrt(Math.max(0, 1 - a.y * a.y));
    const ez = Math.sqrt(Math.max(0, 1 - a.z * a.z));
    const c = new THREE.Vector3();
    for (let k = 0; k < glass.pz.length; k++) {
      const r = glass.pr[k]!;
      c.set(glass.pz[k]!, glass.py[k]!, glass.px[k]!).applyQuaternion(q);
      out.expandByPoint(new THREE.Vector3(c.x - r * ex, c.y - r * ey, c.z - r * ez));
      out.expandByPoint(new THREE.Vector3(c.x + r * ex, c.y + r * ey, c.z + r * ez));
    }
    return out;
  }

  /**
   * Where the finished piece stands on the sill. A piece taller than wide stands mouth up on its
   * closed end; a flat one (a plate, an overblown disc) stands on its rim like a plate on a shelf,
   * its round face turned to us, so it never shows only its thin edge.
   */
  function sillPose(): THREE.Matrix4 {
    const base = ws.sillPoint(new THREE.Vector3());
    const last = glass.pz.length - 1;
    const mouth = new THREE.Vector3(glass.pz[0]!, glass.py[0]!, glass.px[0]!);
    const tip = new THREE.Vector3(glass.pz[last]!, glass.py[last]!, glass.px[last]!);
    const along = tip.clone().sub(mouth);
    if (along.lengthSq() < 1e-6) along.set(1, 0, 0);
    along.normalize();
    const flat = glass.maxR * 2 > Math.max(glass.length, 1) * 1.25;
    let q: THREE.Quaternion;
    if (flat) {
      // the axis points out of the window toward the room, turned a little aside and leaning back
      const toCam = new THREE.Vector3(Math.sin(shot.yaw - 0.55), 0.28, Math.cos(shot.yaw - 0.55)).normalize();
      q = new THREE.Quaternion().setFromUnitVectors(along, toCam);
    } else {
      // mouth up on its closed end. A piece that sagged is not straight: the line from the mouth to
      // the tip (with the sag) is what stands vertical, so it does not lean
      q = new THREE.Quaternion().setFromUnitVectors(along, new THREE.Vector3(0, -1, 0));
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), shot.yaw + 0.4));
    }
    // its lowest point touches the sill, its middle over the spot kept free for it
    const box = posedBox(q, new THREE.Box3());
    const mid = box.getCenter(new THREE.Vector3());
    const p = base.clone().add(new THREE.Vector3(-mid.x, -box.min.y, -mid.z));
    return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
  }

  function sillCamera(outPos: THREE.Vector3, outQ: THREE.Quaternion): void {
    const s = sillShot(camera.aspect);
    const pose = sillPose();
    const pq = new THREE.Quaternion();
    const pp = new THREE.Vector3();
    pose.decompose(pp, pq, new THREE.Vector3());
    const box = posedBox(pq, new THREE.Box3());
    box.min.add(pp);
    box.max.add(pp);
    // never frame tighter than a small flask: a tiny piece still stands in a room
    const size = box.getSize(new THREE.Vector3());
    const grow = new THREE.Vector3(Math.max(0, 6 - size.x), Math.max(0, 8 - size.y), Math.max(0, 6 - size.z)).multiplyScalar(0.5);
    box.min.sub(new THREE.Vector3(grow.x, 0, grow.z));
    box.max.add(new THREE.Vector3(grow.x, grow.y * 2, grow.z));
    // Sal sits beside it and stays in the picture
    if (sal) {
      const spot = salSillSpot();
      const s = salMount.scale.x;
      box.expandByPoint(spot.clone().add(new THREE.Vector3(0, 13 * s, 0)));
      box.expandByPoint(spot);
    }
    const c = box.getCenter(new THREE.Vector3());
    const cs: THREE.Vector3[] = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) cs.push(new THREE.Vector3(x, y, z));
    const cam = camera.clone();
    solveFraming(cam, s, c, cs, outPos);
    outQ.copy(orientation(s.yaw, s.pitch));
  }

  /**
   * Sal comes along to the sill and sits by the finished piece, on the side the result sheet leaves
   * free (a phone's sheet covers the bottom, a desktop's the right). reset() puts him back on the
   * bench through layout().
   */
  function salSillSpot(): THREE.Vector3 {
    const base = ws.sillPoint(new THREE.Vector3());
    const wr = (room['uWinRight']!.value as THREE.Vector3).clone().setY(0).normalize();
    const toCam = new THREE.Vector3(Math.sin(shot.yaw), 0, Math.cos(shot.yaw));
    const side = camera.aspect < 0.8 ? 1 : -1;
    return base.addScaledVector(wr, side * (glass.maxR + 9 * salMount.scale.x + 3)).addScaledVector(toCam, 2);
  }

  function salToSill(): void {
    if (!sal) return;
    const base = ws.sillPoint(new THREE.Vector3());
    const toCam = new THREE.Vector3(Math.sin(shot.yaw), 0, Math.cos(shot.yaw));
    const pos = salSillSpot();
    salMount.position.copy(pos);
    const toPiece = base.clone().sub(pos).setY(0).normalize();
    const look = toPiece.multiplyScalar(0.45).add(toCam.clone().multiplyScalar(0.55)).normalize();
    salMount.rotation.set(0, Math.atan2(look.z, -look.x), 0);
    salMount.updateMatrixWorld(true);
  }

  function placeSillCamera(snap: boolean): void {
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    sillCamera(p, q);
    if (snap) {
      camera.position.copy(p);
      camera.quaternion.copy(q);
    }
    const m = sillPose();
    m.decompose(sillPiece.position, sillPiece.quaternion, sillPiece.scale);
    salToSill();
  }

  function toSill(): Promise<void> {
    if (!end || (end.kind !== 'intact' && end.kind !== 'cracked')) return Promise.resolve();
    if (onSill || sill) return Promise.resolve();
    // the piece leaves the pipe and becomes its own object
    glass.group.updateWorldMatrix(true, false);
    const startWorld = glass.group.matrixWorld.clone();
    glass.group.removeFromParent();
    sillPiece.add(glass.group);
    glass.group.position.set(0, 0, 0);
    glass.group.quaternion.identity();
    glass.group.scale.set(1, 1, 1);
    // the sill pose is for the group whose local frame is the glass frame without the spin
    const toPos = new THREE.Vector3();
    const toQ = new THREE.Quaternion();
    sillCamera(toPos, toQ);
    camera.updateMatrixWorld(true);
    const fromCamM = camera.matrixWorld.clone();
    const toCamM = new THREE.Matrix4().compose(toPos, toQ, new THREE.Vector3(1, 1, 1));
    const relFrom = fromCamM.clone().invert().multiply(startWorld);
    const relTo = toCamM.clone().invert().multiply(sillPose());
    tiltPivot.visible = false;
    ws.setSillLight(true);
    ghost.group.visible = false;
    return new Promise((resolve) => {
      const animate = !sillUsed && !reduced;
      sillUsed = true;
      sill = {
        t: animate ? 0 : 1,
        dur: 1.2,
        fromCam: camera.position.clone(),
        fromQ: camera.quaternion.clone(),
        toCam: toPos,
        toQ,
        relFrom,
        relTo,
        resolve: () => {
          onSill = true;
          resolve();
        },
      };
    });
  }

  const mA = new THREE.Matrix4();
  const pA = new THREE.Vector3();
  const qA = new THREE.Quaternion();
  const sA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const qB = new THREE.Quaternion();
  const sB = new THREE.Vector3();

  function updateSill(dt: number): void {
    if (!sill) return;
    sill.t = Math.min(1, sill.t + dt / sill.dur);
    const k = easeFlow(sill.t);
    camera.position.lerpVectors(sill.fromCam, sill.toCam, k);
    // a slight lift in the middle of the move, as if walking over
    camera.position.y += Math.sin(Math.PI * k) * 6;
    camera.quaternion.slerpQuaternions(sill.fromQ, sill.toQ, k);
    camera.updateMatrixWorld(true);
    // the piece keeps its place in the frame while the room swings past
    sill.relFrom.decompose(pA, qA, sA);
    sill.relTo.decompose(pB, qB, sB);
    pA.lerp(pB, k);
    qA.slerp(qB, k);
    mA.compose(pA, qA, sA.set(1, 1, 1));
    mA.premultiply(camera.matrixWorld);
    mA.decompose(sillPiece.position, sillPiece.quaternion, sillPiece.scale);
    if (sill.t >= 1) {
      camera.position.copy(sill.toCam);
      camera.quaternion.copy(sill.toQ);
      camera.updateMatrixWorld(true);
      sillPose().decompose(sillPiece.position, sillPiece.quaternion, sillPiece.scale);
      salToSill();
      const done = sill.resolve;
      sill = null;
      done();
    }
  }

  // ---------------------------------------------------------------- per frame
  function render(view: SimView, opts: SceneView = {}): void {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;
    fit();
    readSim(view, frame);
    const phase = opts.phase ?? 'play';

    if (frame.outcome && !end) startEnd(frame.outcome);
    if (!frame.outcome && end && end.kind !== 'unfinished' && frame.tick === 0) end = null;

    // the glass from the simulation (frozen once it has left the pipe)
    const attached = glass.group.parent === spin;
    if (attached && glass.group.visible) glass.update(frame);
    if (phase === 'idle' && !reduced) idleTheta += dt * 0.7;
    spin.rotation.x = -(frame.angle + idleTheta);
    collar.rotation.x = spin.rotation.x;

    // pipe pose: tilt about the gaffer's hands; down onto the marver while rolling
    marverVis += ((frame.marver ? 1 : 0) - marverVis) * Math.min(1, dt * 8);
    const mv = marverVis * marverVis * (3 - 2 * marverVis);
    const tableTop = ws.tableBox.max.y;
    const drop = Math.max(0, -(tableTop + glass.maxR));
    tiltPivot.position.set(PIVOT_X, -drop * mv, 0);
    // the piece never sinks into the steel: tipping down stops where the tip would touch the table
    const clearance = -tableTop - glass.maxR * 0.3 - 1;
    const maxDown = clearance > 0 ? Math.asin(Math.min(1, clearance / Math.max(1, glass.length - PIVOT_X))) : 0;
    tiltPivot.rotation.set(0, 0, -Math.min(frame.tilt, maxDown));

    // jacks ride on the glass at the bite
    jackVis += ((frame.jacksOn && !end ? 1 : 0) - jackVis) * Math.min(1, dt * 16);
    jacks.visible = jackVis > 0.02;
    if (jacks.visible) {
      const r = Math.max(0.4, frame.jacksR || glass.radiusAt(frame.jacksZ));
      const open = (1 - jackVis) * 6;
      jacks.position.set(frame.jacksZ, 0, 0);
      jacks.rotation.set(-0.25, Math.PI - 0.4, 0);
      jawTop.position.set(0, r + 0.45 + open, 0);
      jawBot.position.set(0, -r - 0.45 - open, 0);
      if (frame.contact > 0.2 && Math.random() < dt * 10 && frame.meanT > 750) {
        tmp.set(frame.jacksZ, r, 0);
        pipeGroup.localToWorld(tmp);
        fx.burstSparks(tmp, 2, 20, 0.3, 0.8);
      }
    }

    updateEnd(dt);
    updateSill(dt);
    updateRival();
    // one matrix update for the whole frame (things placed after this follow a frame later)
    scene.updateMatrixWorld();

    // the order's vessel lights where the glass reached its wall
    ghost.updateCenter();
    ghost.setPixel(renderer.getPixelRatio() * pipeline.scale);
    if (phase === 'play' || phase === 'idle') {
      if (opts.fit) ghost.updateReachFrom(opts.fit.reached, Math.min(1, dt * 6));
      else ghost.updateReach((z) => glass.radiusAt(z), Math.min(1, dt * 6));
      ghost.setAlpha(1, 0);
    } else if (end) {
      ghost.setAlpha(Math.max(0.25, 1 - end.t * 0.5), Math.min(1, end.t));
    }

    // light from the hot glass onto the shop
    const coolK = coolCurve((glass.outerMat.uniforms['uCool']!.value as number) || 0);
    const meanT = 22 + (frame.meanT - 22) * (1 - coolK);
    displayMeanT = meanT;
    glass.group.localToWorld(glassCenterW.copy(glass.center));
    const [cr, cg, cb] = glowChroma(meanT);
    const gI = glass.group.visible ? glowIntensity(meanT) : end && end.kind === 'dropped' ? glowIntensity(meanT) * 0.6 : 0;
    glassLight.color.setRGB(cr, cg, cb);
    glassLight.position.copy(glassCenterW).add(tmp.set(0, glass.maxR * 0.4 + 1, glass.maxR + 3));
    glassLight.intensity = gI * 260 * (0.6 + glass.maxR / 5);
    fireVis += ((opts.fire || frame.fire > 0.05 ? 1 : 0) - fireVis) * Math.min(1, dt * 10);
    const pool = ws.tablePool.material as THREE.MeshBasicMaterial;
    const hY = glassCenterW.y - tableTop;
    pool.opacity = Math.min(0.9, (gI * 9 + fireVis * 0.6) / (hY * hY * 0.05 + 3));
    // a pool of light too faint to see is not drawn at all
    ws.tablePool.visible = pool.opacity > 0.004;
    pool.color.setRGB(cr, cg * 0.9, cb);
    ws.tablePool.position.set(glassCenterW.x, tableTop + 0.08, glassCenterW.z);
    ws.tablePool.scale.set(glass.length * 2.2 + 12, glass.maxR * 5 + 12, 1);
    ws.tablePool.rotation.z = 0;
    const fpool = ws.floorPool.material as THREE.MeshBasicMaterial;
    fpool.opacity = Math.min(0.5, (gI * 16) / ((glassCenterW.y - fx.floorY) * 1.2 + 20));
    ws.floorPool.visible = fpool.opacity > 0.004 && tier !== 'low';
    fpool.color.setRGB(cr, cg, cb);
    ws.floorPool.position.set(glassCenterW.x + 6, fx.floorY + 0.2, glassCenterW.z + 10);
    ws.floorPool.scale.set(90, 70, 1);
    pipeHotMat.opacity = Math.min(0.3,glowIntensity(frame.n > 0 ? 22 + (frame.T[0]! - 22) * (1 - coolK) : 22) * 0.3);
    pipeHot.visible = pipeHotMat.opacity > 0.004;
    // the caustic and shadow of cooled glass on the table (or on the sill)
    const cold = 1 - heatAmount(meanT);
    if (onSill || sill) {
      const sp = ws.sillPoint(tmp2);
      const along = tmp.set(Math.cos(shot.yaw), 0, -Math.sin(shot.yaw));
      sp.add(new THREE.Vector3(Math.sin(shot.yaw), 0, Math.cos(shot.yaw)).multiplyScalar(glass.maxR * 0.45)).setY(sp.y + 0.05);
      caustic.set(sp, along, glass.maxR * 2.2, glass.maxR * 1.4, sill ? cold * sill.t : cold, look.tint, time);
    } else if (glass.group.visible && attached) {
      tmp2.set(glassCenterW.x + 4, tableTop + 0.05, glassCenterW.z + 5);
      caustic.set(tmp2, tmp.set(1, 0, 0), glass.length * 1.1, glass.maxR * 1.6, cold * 0.9, look.tint, time);
    } else caustic.group.visible = false;

    // furnace and embers
    ws.update(time, 1 + 0.15 * fireVis, camera);
    fx.emberRate = settings.embers && !reduced ? 1.4 : 0;
    fx.update(dt, time, settings.embers && !reduced);

    // camera: fixed angle, distance by the size of the piece (or the walk to the sill)
    if (!sill && !onSill) {
      if (!end || end.kind === 'intact' || end.kind === 'cracked' || end.kind === 'shattered') frameSubject();
      const p = camSpring.step(camGoal, dt);
      camera.position.copy(p);
      camera.quaternion.copy(orientation(shot.yaw, shot.pitch));
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
    }
    if (shake > 0.01) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-dt * 10);
    }
    camera.updateMatrixWorld(true);

    // Sal
    if (sal) {
      try {
        sal.update(dt, {
          center: glassCenterW,
          radius: glass.maxR,
          tempC: meanT,
          sag: frame.sag,
          spin: frame.spin,
          outcome: frame.outcome,
        });
      } catch (e) {
        console.error('[scene] Sal update failed', e);
      }
      salMount.updateMatrixWorld(true);
    }

    // passes
    gpuTimer.begin();
    const glassVisible = glass.group.visible && (glass.group.parent !== spin || tiltPivot.visible);
    // the glass and ghost passes draw their own meshes directly instead of walking the scene
    // again (the walk is most of the CPU cost of a pass)
    pipeline.renderScene(scene, camera, () => {
      if (glassVisible) {
        camera.layers.set(LAYER_GLASS);
        renderer.render(glass.outer, camera);
      }
      if (rivalGroup.visible && rival.group.visible) {
        camera.layers.set(LAYER_GLASS);
        renderer.render(rival.outer, camera);
      }
      if (ghost.group.visible && ghost.mesh.visible) {
        camera.layers.set(LAYER_OVER);
        renderer.render(ghost.group, camera);
      }
    });
    const cu = pipeline.composite.uniforms;
    cu['uTime']!.value = time;
    cu['uFlash']!.value = flash;
    flash *= Math.exp(-dt * 7);
    tmp.copy(glassCenterW).project(camera);
    (cu['uHeatPos']!.value as THREE.Vector2).set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5 + 0.03);
    const pr = projectedRadius(glassCenterW, Math.max(2, glass.maxR));
    (cu['uHeatSize']!.value as THREE.Vector2).set(((pr / Math.max(1, lastW)) * 1.6) / 1, (pr / Math.max(1, lastH)) * 2.4);
    cu['uShimmer']!.value = settings.shimmer && !reduced && glass.group.visible ? Math.min(1, heatAmount(meanT) * 1.2) : 0;
    pipeline.finish();
    gpuTimer.end();
  }

  // ---------------------------------------------------------------- GPU time per frame
  // EXT_disjoint_timer_query_webgl2 (desktop Chrome and some Android). Queries are pooled and read
  // a few frames late, never waited on. Without it the governor goes by frame intervals alone.
  const gpuTimer = (() => {
    const gl2 = renderer.getContext() as WebGL2RenderingContext;
    const ext = (typeof WebGL2RenderingContext !== 'undefined' && gl2 instanceof WebGL2RenderingContext
      ? gl2.getExtension('EXT_disjoint_timer_query_webgl2')
      : null) as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    const free: WebGLQuery[] = [];
    const busy: WebGLQuery[] = [];
    let active: WebGLQuery | null = null;
    const t = {
      ms: -1,
      begin(): void {
        if (!ext || active || busy.length > 6) return;
        const q = free.pop() ?? gl2.createQuery();
        if (!q) return;
        gl2.beginQuery(ext.TIME_ELAPSED_EXT, q);
        active = q;
      },
      end(): void {
        if (!ext) return;
        if (active) {
          gl2.endQuery(ext.TIME_ELAPSED_EXT);
          busy.push(active);
          active = null;
        }
        while (busy.length) {
          const q = busy[0]!;
          if (!gl2.getQueryParameter(q, gl2.QUERY_RESULT_AVAILABLE)) break;
          busy.shift();
          const disjoint = gl2.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
          if (!disjoint) t.ms = (gl2.getQueryParameter(q, gl2.QUERY_RESULT) as number) / 1e6;
          free.push(q);
        }
      },
      dispose(): void {
        for (const q of [...free, ...busy]) gl2.deleteQuery(q);
        free.length = busy.length = 0;
      },
    };
    return t;
  })();

  // ---------------------------------------------------------------- screen queries
  function toScreen(p: THREE.Vector3): { x: number; y: number; z: number } {
    tmp.copy(p).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * lastW, y: (-tmp.y * 0.5 + 0.5) * lastH, z: tmp.z };
  }

  function projectedRadius(center: THREE.Vector3, r: number): number {
    const a = toScreen(center);
    const up = tmp2.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(r).add(center);
    const b = toScreen(up);
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  function axisPoint(z: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(z, 0, 0);
    pipeGroup.localToWorld(out);
    return out;
  }

  const ray = new THREE.Raycaster();
  function hit(x: number, y: number): HitZone | null {
    if (lastW === 0) return null;
    camera.updateMatrixWorld(true);
    ray.setFromCamera(new THREE.Vector2((x / lastW) * 2 - 1, -(y / lastH) * 2 + 1), camera);
    if (sal) {
      try {
        if (sal.hit(ray)) return 'sal';
      } catch {
        /* Sal not ready */
      }
    }
    if (glass.group.parent === spin && tiltPivot.visible) {
      const L = Math.max(glass.length, target ? target.length : 0, 4);
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const z = (i / steps) * L;
        const r = Math.max(glass.radiusAt(z), target ? sampleTarget(z) : 0, 2) + 1.2;
        const c = axisPoint(z, new THREE.Vector3());
        const s = toScreen(c);
        const pr = projectedRadius(c, r);
        if (Math.hypot(x - s.x, y - s.y) < pr + 14) return 'glass';
      }
    }
    const b = ws.tableBox;
    const t = (b.max.y - ray.ray.origin.y) / (ray.ray.direction.y || -1e-6);
    if (t > 0) {
      const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
      if (p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z) return 'marver';
    }
    const a = toScreen(axisPoint(0, new THREE.Vector3()));
    const back = toScreen(axisPoint(-45, new THREE.Vector3()));
    const dx = a.x - back.x;
    const dy = a.y - back.y;
    const l2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((x - back.x) * dx + (y - back.y) * dy) / l2));
    if (Math.hypot(x - (back.x + dx * k), y - (back.y + dy * k)) < 26) return 'pipe';
    return null;
  }

  function sampleTarget(z: number): number {
    if (!target || target.n < 2 || z < 0 || z > target.length) return 0;
    const u = (z / Math.max(1e-3, target.length)) * (target.n - 1);
    const i = Math.min(target.n - 2, Math.floor(u));
    return target.r[i]! + (target.r[i + 1]! - target.r[i]!) * (u - i);
  }

  function axialMm(x: number, y: number): number {
    const L = Math.max(glass.length, 1);
    const a = toScreen(axisPoint(0, new THREE.Vector3()));
    const b = toScreen(axisPoint(L, new THREE.Vector3()));
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    const t = ((x - a.x) * dx + (y - a.y) * dy) / l2;
    return Math.round(Math.max(0.3, Math.min(L - 0.3, t * L)) * 10);
  }

  function anchor(name: AnchorName): Anchor | null {
    if (lastW === 0) return null;
    camera.updateMatrixWorld(true);
    switch (name) {
      case 'glass': {
        const c = glassCenterW.clone();
        const s = toScreen(c);
        return { x: s.x, y: s.y, r: projectedRadius(c, Math.max(glass.maxR, glass.length * 0.5)) };
      }
      case 'tip': {
        const s = toScreen(axisPoint(0, new THREE.Vector3()));
        return { x: s.x, y: s.y, r: 8 };
      }
      case 'pipe': {
        const p = axisPoint(-14, new THREE.Vector3());
        const s = toScreen(p);
        return { x: s.x, y: s.y, r: projectedRadius(p, 2) };
      }
      case 'sal': {
        if (sal) {
          try {
            const c = sal.screenCircle(lastW, lastH);
            if (c.r > 0) return c;
          } catch {
            /* fall back to the seat */
          }
        }
        const p = salMount.position.clone().add(new THREE.Vector3(0, 7, 0));
        const s = toScreen(p);
        return { x: s.x, y: s.y, r: projectedRadius(p, 9) };
      }
      case 'marver': {
        // the patch of steel just under the piece, kept above the breath zone (the lowest third
        // of a phone, the lowest quarter of a desktop) where the finger blows instead
        const limit = lastH * (lastW < lastH ? 0.6 : 0.7);
        const top = ws.tableBox.max.y;
        const p = new THREE.Vector3(glassCenterW.x + 2, top, glassCenterW.z + 8);
        let s = toScreen(p);
        for (let i = 0; i < 12 && s.y > limit; i++) {
          p.z -= 3;
          s = toScreen(p);
        }
        return { x: s.x, y: s.y, r: projectedRadius(p, 6) };
      }
      case 'mouth': {
        const s = toScreen(ws.mouthCenter);
        return { x: s.x, y: s.y, r: projectedRadius(ws.mouthCenter, ws.mouthR) };
      }
    }
  }

  function rivalAnchor(): Anchor | null {
    if (lastW === 0 || !rivalGroup.visible) return null;
    camera.updateMatrixWorld(true);
    const c = rival.group.localToWorld(rival.center.clone());
    const s = toScreen(c);
    return { x: s.x, y: s.y, r: projectedRadius(c, Math.max(rival.maxR, rival.length * 0.5, 2)) };
  }

  function whenSettled(): Promise<Outcome> {
    if (end && end.settled) return Promise.resolve(end.kind);
    return new Promise((resolve) => settleWaiters.push(resolve));
  }

  function dispose(): void {
    disposed = true;
    sizeObserver?.disconnect();
    gpuTimer.dispose();
    sal?.dispose();
    glass.dispose();
    rival.dispose();
    rivalPipe.geometry.dispose();
    (rivalPipe.material as THREE.Material).dispose();
    ghost.dispose();
    fx.dispose();
    caustic.dispose();
    ws.dispose();
    pipeline.dispose();
    envRT.dispose();
    renderer.dispose();
  }

  resize();
  layout();
  void displayMeanT;
  // Compile every shader now, in parallel where the driver allows (KHR_parallel_shader_compile),
  // instead of stalling the first frames of play, the first breath of fire or the first crack.
  // On Windows each program is an HLSL compile of 100–900 ms on the main thread if it happens at
  // draw time. compile() walks hidden objects too (fire, shards, puddle, jacks), but the program
  // it builds depends on where it will draw: into the HDR target (linear, no tone mapping), not
  // the screen, so the target is set first or every program would be built twice. The room was
  // already drawn once into the reflection cube above, so the environment map is in place.
  let ready: Promise<void>;
  try {
    camera.position.copy(camGoal);
    camera.quaternion.copy(orientation(shot.yaw, shot.pitch));
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld();
    for (const l of [LAYER_GLASS, LAYER_OVER, 0]) camera.layers.enable(l);
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(pipeline.rtMain);
    const compiling = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(prevTarget);
    camera.layers.set(0);
    const late = new Promise<void>((r) => setTimeout(r, 6000));
    ready = Promise.race([compiling.then(() => undefined), late])
      .catch(() => undefined)
      .then(() => {
        if (!disposed) warmDraw();
      });
  } catch {
    camera.layers.set(0);
    ready = Promise.resolve();
  }

  /**
   * One draw of everything that is hidden now but drawn later (Sal's flame, sparks, shards, the
   * puddle, the jacks, the cooled-glass caustic), into the real target, behind the poster. ANGLE
   * on Direct3D finishes a program only when it first draws with it: without this the first
   * breath of fire froze the game for 150 ms on Intel graphics.
   */
  function warmDraw(): void {
    const shown: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) {
        o.visible = true;
        shown.push(o);
      }
    });
    const shardCount = fx.shards.count;
    fx.shards.count = Math.max(1, shardCount);
    try {
      scene.updateMatrixWorld();
      for (const l of [LAYER_GLASS, LAYER_OVER, 0]) camera.layers.enable(l);
      renderer.setRenderTarget(pipeline.rtMain);
      renderer.render(scene, camera);
      camera.layers.set(0);
      pipeline.finish();
    } catch (e) {
      console.warn('[scene] warm-up draw failed', e);
    }
    camera.layers.set(0);
    fx.shards.count = shardCount;
    for (const o of shown) o.visible = false;
    scene.updateMatrixWorld();
  }

  // internals for the render lab and screenshot scripts (not part of the contract)
  const debug = { camera, scene, ws, glass, ghost, fx, pipeline, salMount, tiltPivot, layout, sillPiece, rival, rivalGroup };

  return {
    _debug: debug,
    render,
    hit,
    axialMm,
    anchor,
    reset,
    toSill,
    whenSettled,
    setRival,
    rivalAnchor,
    get sal() {
      return sal;
    },
    setTier,
    setScale,
    get gpuMs() {
      return gpuTimer.ms;
    },
    ready,
    resize,
    dispose,
    gl: renderer.getContext(),
  };
}
