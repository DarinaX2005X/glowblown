// The night hot shop around the piece. Two lights hold it, as in the whole product: the warm low
// furnace mouth behind and to the right (Sal sits against it), the cold high moonlit window
// behind and to the left (it rims the glass and lights the sill where finished pieces stand).
// The furniture is the real kit of a hot shop: the gaffer's bench rails the pipe rolls on, a steel
// marver table under the piece, a bench end for Sal, a rack of blowpipes, a furnace drum.
//
// The room is laid out from the shot, not the other way round: the camera frames the piece first,
// then the furnace mouth, Sal's seat and the window are put where the frame wants them on this
// screen shape (phone or desktop), at believable depths. Units are centimetres.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glslNoise, glslRoomReflections } from './glass';
import { brickTexture, floorTexture, furnaceFaceTexture, furnaceHeatTexture, glowSprite, marverTexture, steelTexture, woodTexture } from './textures';

/**
 * The furnace mouth as a deep round tunnel drawn on one disc: for each pixel the view ray is
 * traced into a cylinder (radius 1, depth uDepth, axis −z) and lands either on the tunnel wall
 * (darker red near the lip, orange deeper in) or on the fire at the back. Seen from any angle it
 * reads as an opening with depth, never as a lamp.
 */
const mouthMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
    uniform float uTime; uniform float uBoost; uniform float uR; uniform float uDepth; uniform vec3 uCam; varying vec3 vL;
    ${glslNoise}
    void main(){
      vec2 p = vL.xy / uR;
      vec3 V = normalize(vL - uCam);
      float tb = V.z < -1e-4 ? -uDepth / V.z : 1e9;
      float a = dot(V.xy, V.xy);
      float b = 2.0 * dot(p, V.xy);
      float c = dot(p, p) - 1.0;
      float disc = b * b - 4.0 * a * c;
      float tw = a > 1e-6 ? (-b + sqrt(max(disc, 0.0))) / (2.0 * a) : 1e9;
      float t = uTime;
      vec3 col;
      if (tw < tb) {
        vec3 h = vec3(p + V.xy * tw, V.z * tw);
        float depth = clamp(-h.z / uDepth, 0.0, 1.0);
        float ang = atan(h.y, h.x);
        float n = vnoise(vec3(ang * 3.0, depth * 7.0 - t * 1.3, t * 0.4));
        col = mix(vec3(0.8, 0.16, 0.03), vec3(1.0, 0.55, 0.16), depth) * (1.0 + 3.2 * depth * depth) * (0.8 + 0.4 * n);
      } else {
        vec2 q = p + V.xy * tb;
        float r = length(q);
        float n = vnoise(vec3(q * 2.6 + vec2(0.0, -t * 1.2), t * 0.5)) * 0.6 + vnoise(vec3(q * 5.5 + vec2(0.0, -t * 2.2), t)) * 0.4;
        float heat = (1.0 - 0.5 * r) * (0.75 + 0.6 * n);
        col = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.7, 0.36), smoothstep(0.6, 1.2, heat)) * (1.0 + 1.5 * heat);
      }
      // the lip is cooler and sooty
      float lip = smoothstep(0.82, 1.0, length(p));
      col *= 1.0 - 0.55 * lip;
      gl_FragColor = vec4(col * uBoost, 1.0);
    }`,
    uniforms: { uTime: { value: 0 }, uBoost: { value: 1 }, uR: { value: 9 }, uDepth: { value: 2.6 }, uCam: { value: new THREE.Vector3(0, 0, 100) } },
  });

/** A tongue of flame licking out over the top lip of the mouth: the sign that this is a furnace. */
const flameMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
    uniform float uTime; uniform float uBoost; varying vec2 vUv;
    ${glslNoise}
    void main(){
      vec2 p = vUv;
      float t = uTime;
      float n = vnoise(vec3(p.x * 4.0, p.y * 3.0 - t * 2.6, t * 0.7)) * 0.65 + vnoise(vec3(p.x * 9.0, p.y * 7.0 - t * 4.0, t)) * 0.35;
      float x = (p.x - 0.5) * 2.0 + (n - 0.5) * 0.9 * p.y;
      float width = mix(0.7, 0.04, pow(p.y, 0.7));
      float body = 1.0 - smoothstep(width * 0.5, width, abs(x));
      float fade = (1.0 - smoothstep(0.35, 1.0, p.y)) * smoothstep(0.0, 0.12, p.y);
      float k = body * fade * (0.55 + 0.6 * n);
      vec3 c = mix(vec3(1.0, 0.25, 0.04), vec3(1.0, 0.7, 0.3), k);
      gl_FragColor = vec4(c * k * 0.55 * uBoost, 1.0);
    }`,
    uniforms: { uTime: { value: 0 }, uBoost: { value: 1 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

/** Night sky seen through the window panes: moonlit blue, brighter low near the horizon glow,
 *  with the moon in the upper pane. */
const skyMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
    uniform vec2 uMoon; varying vec2 vUv;
    void main(){
      vec3 top = vec3(0.012, 0.022, 0.06);
      vec3 low = vec3(0.085, 0.14, 0.3);
      vec3 c = mix(low, top, smoothstep(0.0, 1.0, vUv.y));
      vec2 d = (vUv - uMoon) * vec2(1.0, 1.4);
      float r = length(d);
      c += vec3(0.95, 1.0, 1.1) * (1.0 - smoothstep(0.06, 0.07, r)) * 5.0;
      c += vec3(0.4, 0.55, 0.9) * exp(-r * 7.0) * 0.9;
      // a few cold stars
      vec2 g = floor(vUv * vec2(40.0, 56.0));
      float h = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453);
      vec2 f = fract(vUv * vec2(40.0, 56.0)) - 0.5;
      c += vec3(0.8, 0.9, 1.0) * step(0.985, h) * (1.0 - smoothstep(0.05, 0.16, length(f))) * 1.6 * smoothstep(0.35, 0.8, vUv.y);
      gl_FragColor = vec4(c, 1.0);
    }`,
    uniforms: { uMoon: { value: new THREE.Vector2(0.68, 0.78) } },
    fog: false,
  });

/** A soft additive light shape lying on a surface or hanging in the air (pools, beams). */
function glowPlane(sprite: THREE.Texture, color: THREE.ColorRepresentation, opacity: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: sprite, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  m.frustumCulled = false;
  return m;
}

/** Cheap cold glass for the pieces on the sill: fresnel rim, the window and furnace in it, tint. */
export function coldGlassMaterial(room: Record<string, THREE.IUniform>, tint: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vW; varying vec3 vN;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; varying vec3 vW; varying vec3 vN;
      ${glslRoomReflections}
      void main(){
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
        if (!gl_FrontFacing) N = -N;
        float c = abs(dot(N, V));
        vec3 R = reflect(-V, N);
        float rim = pow(1.0 - c, 2.5);
        vec3 col = uTint * (0.03 + rim * 0.5);
        col += vec3(0.55, 0.72, 1.0) * windowSeen(vW, R) * 1.6;
        col += vec3(1.0, 0.6, 0.3) * mouthSeen(vW, R) * 1.2;
        gl_FragColor = vec4(col, 0.35 + rim * 0.5);
      }`,
    uniforms: { ...room, uTint: { value: tint } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function lathe(points: Array<[number, number]>, seg = 28): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(Math.max(0.05, r), y)),
    seg
  );
}

/** A few finished pieces for the sill, standing (y up), in cm. */
function shelfPieces(): THREE.LatheGeometry[] {
  const flask: Array<[number, number]> = [];
  for (let k = 0; k <= 22; k++) {
    const y = (k / 22) * 15;
    const body = Math.sqrt(Math.max(0, 36 - (y - 6) * (y - 6)));
    flask.push([Math.max(1.3, body), y]);
  }
  const bowl: Array<[number, number]> = [];
  for (let k = 0; k <= 14; k++) {
    const u = k / 14;
    bowl.push([3 + 6.5 * Math.sqrt(Math.max(0, 1 - Math.pow(1 - u, 2.4))), u * 6]);
  }
  const cyl: Array<[number, number]> = [];
  for (let k = 0; k <= 10; k++) cyl.push([k === 10 ? 1.9 : 3.2 - k * 0.06, k * 1.8]);
  return [lathe(flask), lathe(bowl), lathe(cyl)];
}

const FURNACE_I = 1300;
const FILL_I = 320;
const DRUM_R = 19;
/** The marver is long toward the camera so its near edge stays out of frame: a steel foreground. */
export const TABLE_X = 96;
export const TABLE_Z = 120;

/** Where a tool lies on the marver: the point that shows in frame and the way it runs out of it. */
export type ToolSpot = { at: THREE.Vector3; toward: THREE.Vector3 };

/** A flat outline lying on the table (y up), extruded to its thickness, softly bevelled. */
function flatPiece(shape: THREE.Shape, thick: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.3, bevelSize: thick * 0.4, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(Math.PI / 2);
  g.translate(0, thick * 1.3, 0);
  return g;
}

/** Jacks lying on their side, tips at the origin, the spring bow 24 cm away along +x. */
function jacksGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const s of [-1, 1]) {
    // the blade: a long leaf of flat steel, rounded at the tip, that shapes the neck
    const leaf = new THREE.Shape();
    leaf.moveTo(0, -0.16);
    leaf.quadraticCurveTo(-0.22, 0, 0, 0.16);
    leaf.lineTo(5.6, 0.34);
    leaf.lineTo(6.2, 0.2);
    leaf.lineTo(6.2, -0.2);
    leaf.lineTo(5.6, -0.34);
    leaf.closePath();
    const blade = flatPiece(leaf, 0.08);
    blade.rotateY(-s * 0.05);
    blade.translate(0, 0, s * 0.3);
    parts.push(blade);
    const a = new THREE.Vector3(6.1, 0.24, s * 0.62);
    const b = new THREE.Vector3(24, 0.24, s * 2.2);
    const leg = new THREE.CylinderGeometry(0.2, 0.17, a.distanceTo(b), 10, 1);
    leg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    leg.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(leg);
  }
  const bow = new THREE.TorusGeometry(2.2, 0.2, 8, 20, Math.PI);
  bow.rotateX(-Math.PI / 2);
  bow.rotateY(-Math.PI / 2);
  bow.translate(24, 0.24, 0);
  parts.push(bow);
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/** A charred cherry paddle, board at the origin, handle along +x. */
function paddleGeometry(): THREE.BufferGeometry {
  const w = 2.6;
  const board = new THREE.Shape();
  board.moveTo(0.6, -w);
  board.lineTo(7.4, -w);
  board.quadraticCurveTo(8.2, -w, 8.6, -1.2);
  board.lineTo(9.6, -0.55);
  board.lineTo(9.6, 0.55);
  board.lineTo(8.6, 1.2);
  board.quadraticCurveTo(8.2, w, 7.4, w);
  board.lineTo(0.6, w);
  board.quadraticCurveTo(0, w, 0, w - 0.6);
  board.lineTo(0, -w + 0.6);
  board.quadraticCurveTo(0, -w, 0.6, -w);
  const g = flatPiece(board, 0.32);
  const handle = new THREE.CylinderGeometry(0.5, 0.6, 12, 12, 1);
  handle.rotateZ(Math.PI / 2);
  handle.translate(15.4, 0.6, 0);
  return mergeGeometries([g, handle].map((x) => (x.index ? x.toNonIndexed() : x)));
}

export type Layout = {
  /** World point where the furnace mouth centre goes. */
  mouth: THREE.Vector3;
  /** World point of Sal's seat (feet). */
  seat: THREE.Vector3;
  /** World point of the window centre (on the back wall). */
  window: THREE.Vector3;
  /** Top of the marver table, world y; and its centre in x/z. */
  tableY: number;
  tableCenter: THREE.Vector3;
  floorY: number;
  /** Camera yaw: the room is aligned with the shot. */
  yaw: number;
  /** Working camera position (world). */
  camera: THREE.Vector3;
  /** Centre of the piece (world): the furnace mouth points here. */
  work: THREE.Vector3;
  /** Sal's bench follows Sal's size. */
  benchScale: number;
  /** The room (furnace, window, walls) is scaled with the shot. */
  roomScale: number;
};

export class Workshop {
  /** Stage frame: rotated with the shot so the back wall faces the camera. */
  readonly stage = new THREE.Group();
  readonly room = new THREE.Group();
  readonly furnace = new THREE.Group();
  readonly windowGroup = new THREE.Group();
  readonly bench = new THREE.Group();
  readonly table = new THREE.Group();
  readonly rails = new THREE.Group();
  /** Tools on the marver nearest the camera: on a phone they make the lower half a workbench. */
  readonly tools = new THREE.Group();
  private readonly jacksMesh: THREE.Mesh;
  private readonly paddleMesh: THREE.Mesh;
  private readonly toolShadows: THREE.Mesh[] = [];
  readonly sill = new THREE.Group();
  readonly hemi: THREE.HemisphereLight;
  readonly moon: THREE.DirectionalLight;
  readonly furnaceLight: THREE.PointLight;
  readonly fill: THREE.PointLight;
  /** Where the fill light goes on the sill shot (moonlight through the panes on the sill). */
  private readonly sillLightPos = new THREE.Vector3();
  private readonly fillWorkPos = new THREE.Vector3();
  private sillLit = false;
  /** Scale of the room around the shot (Layout.roomScale). */
  private k = 1;
  private readonly decor: THREE.Object3D[] = [];
  readonly sprite = glowSprite();
  readonly tablePool: THREE.Mesh;
  readonly floorPool: THREE.Mesh;
  readonly furnacePool: THREE.Mesh;
  readonly moonPool: THREE.Mesh;
  readonly beam: THREE.Mesh;
  private readonly mouth = mouthMat();
  private readonly flameM = flameMat();
  readonly flame: THREE.Mesh;
  private readonly sky = skyMat();
  readonly mouthCenter = new THREE.Vector3();
  readonly mouthR = 9;
  readonly windowHalf = new THREE.Vector2(16, 23);
  readonly sillTop = new THREE.Vector3();
  readonly tableBox = new THREE.Box3();
  layout: Layout | null = null;

  constructor(
    readonly scene: THREE.Scene,
    private readonly room3: Record<string, THREE.IUniform>
  ) {
    scene.add(this.stage);
    this.stage.add(this.room, this.furnace, this.windowGroup, this.bench);
    scene.add(this.table, this.rails, this.tools);
    this.windowGroup.add(this.sill);

    // sky: the moonlit room above; ground: the warm floor lit by the furnace. Faces turned to us
    // get a little of both, so nothing that faces the camera goes to dead navy
    this.hemi = new THREE.HemisphereLight(0x34302e, 0x3a2214, 1.8);
    scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x8fb4ff, 0.5);
    scene.add(this.moon, this.moon.target);
    this.furnaceLight = new THREE.PointLight(0xff7a30, FURNACE_I, 0, 1.35);
    scene.add(this.furnaceLight);
    // the furnace mouth also lights the floor and the front of things a little (bounce)
    this.fill = new THREE.PointLight(0xff8a48, FILL_I, 0, 1.2);
    scene.add(this.fill);

    this.buildRoom();
    this.buildFurnace();
    this.buildWindow();
    this.buildBench();
    this.buildTable();
    this.buildRails();
    // tools: dark worked steel that catches the furnace on its edges and a charred cherry paddle,
    // each on a soft contact shadow so it rests on the marver
    const toolSteel = new THREE.MeshStandardMaterial({ color: 0x5a5450, roughness: 0.42, metalness: 0.85, map: steelTexture(), envMapIntensity: 0.5 });
    this.jacksMesh = new THREE.Mesh(jacksGeometry(), toolSteel);
    this.jacksMesh.scale.setScalar(0.8);
    const paddleWood = woodTexture();
    paddleWood.repeat.set(0.08, 0.3);
    this.paddleMesh = new THREE.Mesh(paddleGeometry(), new THREE.MeshStandardMaterial({ map: paddleWood, color: 0x6a4630, roughness: 0.8 }));
    this.tools.add(this.jacksMesh, this.paddleMesh);
    const shadowMat = new THREE.MeshBasicMaterial({ map: this.sprite, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat);
      s.renderOrder = -1;
      this.toolShadows.push(s);
      this.tools.add(s);
    }

    this.tablePool = glowPlane(this.sprite, 0xff7a30, 0);
    this.tablePool.rotation.x = -Math.PI / 2;
    this.floorPool = glowPlane(this.sprite, 0xff7a30, 0);
    this.floorPool.rotation.x = -Math.PI / 2;
    this.furnacePool = glowPlane(this.sprite, 0xff6a20, 0.55);
    this.furnacePool.rotation.x = -Math.PI / 2;
    this.moonPool = glowPlane(this.sprite, 0x5a78c8, 0.32);
    this.moonPool.rotation.x = -Math.PI / 2;
    scene.add(this.tablePool, this.floorPool, this.furnacePool, this.moonPool);
    const rack = this.room.getObjectByName('rack');
    this.decor.push(this.floorPool, this.furnacePool, this.moonPool, ...(rack ? [rack] : []));
    // a faint shaft of moonlight from the window down into the room
    this.beam = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform float uA;
          void main(){ float x = abs(vUv.x - 0.5) * 2.0; float k = (1.0 - smoothstep(0.55, 1.0, x)) * smoothstep(0.0, 0.5, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
          gl_FragColor = vec4(vec3(0.35, 0.48, 0.85) * k * uA, 1.0); }`,
        uniforms: { uA: { value: 0.09 } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.beam.frustumCulled = false;
    scene.add(this.beam);
    this.flame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.flameM);
    this.flame.frustumCulled = false;
    this.flame.renderOrder = 3;
    scene.add(this.flame);
  }

  // ---------------------------------------------------------------- build (local coordinates)

  private buildRoom(): void {
    const wallTex = brickTexture();
    wallTex.repeat.set(7, 3.2);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(700, 320), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, color: 0x8a7d74 }));
    wall.name = 'backWall';
    wall.position.set(0, 100, 0);
    this.room.add(wall);
    const sideTex = brickTexture(19);
    sideTex.repeat.set(4, 3.2);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(500, 320), new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.92, color: 0x8a7464 }));
    side.name = 'sideWall';
    side.rotation.y = Math.PI / 2;
    side.position.set(-260, 100, 250);
    this.room.add(side);
    const floorTex = floorTexture();
    floorTex.repeat.set(6, 6);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.05, color: 0xb09a88 }));
    floor.name = 'floor';
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -60, 380);
    this.room.add(floor);
    // a rack of blowpipes leaning on the wall, left of the furnace: thin steel catching the rims
    const pipeGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.CylinderGeometry(0.9, 0.9, 150, 8);
      g.applyMatrix4(new THREE.Matrix4().makeRotationZ(-0.16 - i * 0.03).setPosition(-118 + i * 8, 15, 8 + (i % 2) * 2));
      pipeGeos.push(g);
    }
    const rackBar = new THREE.BoxGeometry(60, 2.5, 3);
    rackBar.translate(-102, 40, 6);
    pipeGeos.push(rackBar);
    const rack = new THREE.Mesh(mergeGeometries(pipeGeos.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x8c8682, roughness: 0.32, metalness: 0.9 }));
    rack.name = 'rack';
    this.room.add(rack);
  }

  private buildFurnace(): void {
    // the drum's axis along local +z: the mouth faces the room
    // drum, bands, collar and stand are one steel, one draw call
    const steel = new THREE.MeshStandardMaterial({ color: 0x34302d, roughness: 0.5, metalness: 0.75, map: steelTexture() });
    const parts: THREE.BufferGeometry[] = [];
    parts.push(new THREE.CylinderGeometry(DRUM_R, DRUM_R, 54, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, -27));
    for (const z of [-3, -27, -50]) parts.push(new THREE.TorusGeometry(DRUM_R + 0.6, 1.3, 8, 56).translate(0, 0, z));
    // a thick collar around the mouth
    parts.push(new THREE.TorusGeometry(this.mouthR + 1.2, 1.4, 10, 48).translate(0, 0, 0.4));
    for (const x of [-DRUM_R * 0.7, DRUM_R * 0.7])
      for (const z of [-8, -46]) parts.push(new THREE.BoxGeometry(4, 200, 4).translate(x, -DRUM_R - 100, z));
    const body = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), steel);
    body.name = 'drum';
    this.furnace.add(body);
    const face = new THREE.Mesh(
      new THREE.RingGeometry(this.mouthR, DRUM_R, 56, 1),
      new THREE.MeshStandardMaterial({
        map: furnaceFaceTexture(),
        roughness: 0.85,
        metalness: 0.3,
        color: 0x4a423d,
        emissive: 0xffffff,
        emissiveMap: furnaceHeatTexture(this.mouthR / DRUM_R),
        emissiveIntensity: 1.6,
      })
    );
    this.furnace.add(face);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(this.mouthR, 48), this.mouth);
    mouth.position.z = 0.05;
    mouth.name = 'mouth';
    this.furnace.add(mouth);
  }

  private buildWindow(): void {
    const w = this.windowHalf.x;
    const h = this.windowHalf.y;
    const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), this.sky);
    skyPlane.position.z = -0.8;
    this.windowGroup.add(skyPlane);
    // frame and bars: dark iron
    const iron = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.6 });
    const bars: THREE.BufferGeometry[] = [];
    const t = 2.2;
    const box = (bw: number, bh: number, x: number, y: number) => {
      const g = new THREE.BoxGeometry(bw, bh, 3);
      g.translate(x, y, 0);
      bars.push(g);
    };
    box(w * 2 + t * 2, t * 2, 0, h + t); // top
    box(w * 2 + t * 2, t, 0, -h - t / 2); // bottom
    box(t * 2, h * 2, -w - t, 0);
    box(t * 2, h * 2, w + t, 0);
    box(t, h * 2, 0, 0); // mullion
    box(w * 2, t * 0.8, 0, h / 3);
    box(w * 2, t * 0.8, 0, -h / 3);
    const frame = new THREE.Mesh(mergeGeometries(bars), iron);
    this.windowGroup.add(frame);
    // the sill: a deep wooden ledge where finished pieces cool and stand
    const wood = woodTexture();
    wood.repeat.set(2, 1);
    // the ledge is level with the bottom of the panes (it swallows the lower frame bar): a piece
    // standing on it has the bright night sky right behind it, not a black bar
    const sillMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 70, 3, 22), new THREE.MeshStandardMaterial({ map: wood, color: 0xb08a68, roughness: 0.65 }));
    sillMesh.position.set(0, -h - 1.5, 9);
    this.windowGroup.add(sillMesh);
    // today's piece stands in front of the middle of the left pane, not the mullion
    this.sillTop.set(-w * 0.5, -h, 11);
    // a few finished pieces on the sill, catching the moon
    const tints = ['#7fd8b8', '#6f93ff', '#cdeee2'];
    const geos = shelfPieces();
    // the middle of the sill stays free: that is where today's piece will stand
    const xs = [-w - 14, -w - 34, w + 16];
    geos.forEach((g, i) => {
      const m = new THREE.Mesh(g, coldGlassMaterial(this.room3, new THREE.Color(tints[i]!).convertSRGBToLinear()));
      m.position.set(xs[i]!, -h, 12 + (i % 2) * 4);
      m.renderOrder = 1;
      this.sill.add(m);
    });
  }

  private buildBench(): void {
    // Sal's bench: a scorched wooden block on short iron feet, standing on the end of the marver
    const wood = woodTexture();
    wood.repeat.set(1, 1);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(30, 2, 16), new THREE.MeshStandardMaterial({ map: wood, color: 0xd0a07a, roughness: 0.7 }));
    seat.position.set(4, -1, 0);
    this.bench.add(seat);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x34302d, roughness: 0.45, metalness: 0.85 });
    const legs: THREE.BufferGeometry[] = [];
    for (const x of [-7, 15])
      for (const z of [-5.5, 5.5]) {
        const g = new THREE.BoxGeometry(2.4, 2, 2.4);
        g.translate(x, -3, z);
        legs.push(g);
      }
    this.bench.add(new THREE.Mesh(mergeGeometries(legs), legMat));
  }

  private buildTable(): void {
    // warm worked steel: it is most of the lower half of a phone. Polished-metal settings made it a
    // mirror of the night window, a blue-violet field under the warm glow
    const steelTex = marverTexture();
    steelTex.repeat.set(1.4, 1.4);
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE_X, 3, TABLE_Z),
      new THREE.MeshStandardMaterial({ map: steelTex, color: 0x6a5a4e, roughness: 0.68, metalness: 0.4, envMapIntensity: 0.16 })
    );
    top.name = 'marverTop';
    top.position.y = -1.5;
    this.table.add(top);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: 0.5, metalness: 0.8 });
    const legs: THREE.BufferGeometry[] = [];
    for (const x of [-TABLE_X / 2 + 4, TABLE_X / 2 - 4])
      for (const z of [-TABLE_Z / 2 + 4, TABLE_Z / 2 - 4]) {
        const g = new THREE.BoxGeometry(3, 120, 3);
        g.translate(x, -63, z);
        legs.push(g);
      }
    this.table.add(new THREE.Mesh(mergeGeometries(legs), legMat));
  }

  private buildRails(): void {
    // the gaffer's bench arms the pipe rolls on, far back along the pipe
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a4541, roughness: 0.38, metalness: 0.9, map: steelTexture() });
    const geos: THREE.BufferGeometry[] = [];
    for (const z of [-9, 9]) {
      const g = new THREE.BoxGeometry(80, 2.4, 3);
      g.translate(-78, -2.6, z);
      geos.push(g);
      const leg = new THREE.BoxGeometry(3, 120, 3);
      leg.translate(-50, -63, z);
      geos.push(leg);
    }
    this.rails.add(new THREE.Mesh(mergeGeometries(geos), mat));
  }

  // ---------------------------------------------------------------- layout

  /** Places the furniture for this shot. All points are world. */
  place(l: Layout): void {
    this.layout = l;
    this.stage.rotation.set(0, l.yaw, 0);
    // the room is a backdrop sized to the shot: a small order gets a smaller room around it, so
    // the furnace and the window keep their place in the frame instead of filling it
    this.k = l.roomScale;
    this.stage.scale.setScalar(this.k);
    this.stage.position.set(0, 0, 0);
    this.stage.updateMatrixWorld(true);
    const toLocal = (p: THREE.Vector3) => this.stage.worldToLocal(p.clone());
    const mouthL = toLocal(l.mouth);
    this.furnace.position.copy(mouthL);
    // its mouth points at the working spot, not at us: we see the drum at an angle and the mouth
    // as an opening with depth, which is what keeps it from reading as a lamp
    const workL = toLocal(l.work);
    this.furnace.rotation.set(0, Math.atan2(workL.x - mouthL.x, workL.z - mouthL.z) - 0.8, 0);
    const wallZ = mouthL.z - 56;
    this.room.position.set(0, 0, wallZ);
    const floorLocalY = l.floorY / this.k;
    const floor = this.room.getObjectByName('floor');
    if (floor) floor.position.y = floorLocalY;
    // window on the back wall
    const winL = toLocal(l.window);
    this.windowGroup.position.set(winL.x, winL.y, wallZ + 1.5);
    // Sal's bench: the seat top at Sal's feet, running away to stage right
    const seatL = toLocal(l.seat);
    this.bench.position.copy(seatL);
    this.bench.rotation.set(0, 0.15, 0);
    this.bench.scale.setScalar(l.benchScale / this.k);
    // marver table under the piece, world-aligned with the pipe
    this.table.position.set(l.tableCenter.x, l.tableY, l.tableCenter.z);
    const tableLegs = this.table.children[1];
    if (tableLegs) {
      const reach = l.tableY - l.floorY;
      tableLegs.scale.y = Math.max(0.1, reach / 123);
      tableLegs.position.y = (1 - tableLegs.scale.y) * -3;
    }
    this.tableBox.setFromCenterAndSize(new THREE.Vector3(l.tableCenter.x, l.tableY, l.tableCenter.z), new THREE.Vector3(TABLE_X, 1, TABLE_Z));
    const railLegs = this.rails.children[0];
    if (railLegs) railLegs.position.y = 0;
    this.stage.updateMatrixWorld(true);
    this.table.updateMatrixWorld(true);

    // lights follow the furniture
    this.furnace.updateMatrixWorld(true);
    this.mouthCenter.set(0, 0, 0).applyMatrix4(this.furnace.matrixWorld);
    const out = new THREE.Vector3(0, 0, 1).transformDirection(this.furnace.matrixWorld);
    this.furnaceLight.position.copy(this.mouthCenter).addScaledVector(out, 34 * this.k);
    this.fillWorkPos.copy(this.mouthCenter).addScaledVector(out, 70 * this.k).setY(l.floorY + 25);
    if (!this.sillLit) this.fill.position.copy(this.fillWorkPos);
    const winW = new THREE.Vector3();
    this.windowGroup.getWorldPosition(winW);
    this.sillLightPos.copy(this.sillTop).add(new THREE.Vector3(0, 14, -4)).applyMatrix4(this.windowGroup.matrixWorld);
    if (this.sillLit) this.fill.position.copy(this.sillLightPos);
    const target = new THREE.Vector3(l.tableCenter.x, 0, 0);
    this.moon.position.copy(winW).add(new THREE.Vector3(0, 40, 0));
    this.moon.target.position.copy(target);
    this.moon.target.updateMatrixWorld();
    // pools of light on the floor: furnace glow in front of the mouth, moon under the window
    this.furnacePool.position.copy(this.mouthCenter).addScaledVector(out, 60).setY(l.floorY + 0.3);
    this.furnacePool.scale.set(170 * this.k, 130 * this.k, 1);
    const moonDir = target.clone().sub(winW).normalize();
    const tFloor = (l.floorY - winW.y) / Math.min(-0.2, moonDir.y);
    const moonHit = winW.clone().addScaledVector(moonDir, tFloor);
    this.moonPool.position.set(moonHit.x, l.floorY + 0.25, moonHit.z);
    this.moonPool.scale.set(90, 140, 1);
    this.moonPool.rotation.z = -l.yaw;
    // beam: a tall quad from the window toward the pool
    const mid = winW.clone().lerp(moonHit, 0.5);
    this.beam.position.copy(mid);
    const len = winW.distanceTo(moonHit);
    this.beam.scale.set(this.windowHalf.x * 1.6 * this.k, len, 1);
    this.beam.lookAt(mid.clone().add(new THREE.Vector3(Math.sin(l.yaw), 0, Math.cos(l.yaw))));
    const up = moonHit.clone().sub(winW).normalize().negate();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    this.beam.quaternion.copy(q);
    // room reflections for every glass shader
    const ru = this.room3;
    (ru['uWinPos']!.value as THREE.Vector3).copy(winW);
    const wr = new THREE.Vector3(1, 0, 0).transformDirection(this.windowGroup.matrixWorld);
    const wu = new THREE.Vector3(0, 1, 0).transformDirection(this.windowGroup.matrixWorld);
    (ru['uWinRight']!.value as THREE.Vector3).copy(wr);
    (ru['uWinUp']!.value as THREE.Vector3).copy(wu);
    (ru['uWinHalf']!.value as THREE.Vector2).copy(this.windowHalf).multiplyScalar(this.k);
    (ru['uMouthPos']!.value as THREE.Vector3).copy(this.mouthCenter);
    ru['uMouthR']!.value = this.mouthR * this.k;
    this.sill.updateMatrixWorld(true);
  }

  /**
   * Lays the tools on the marver top (world y = tableY) where the shot shows the near steel:
   * the jacks' tips and the paddle's board in frame, the rest running out of it.
   */
  placeTools(tableY: number, jacks: ToolSpot, paddle: ToolSpot): void {
    this.tools.matrixAutoUpdate = true;
    const lay = (m: THREE.Object3D, s: ToolSpot, shadow: THREE.Mesh, w: number, l: number, off: number) => {
      const yaw = Math.atan2(-(s.toward.z - s.at.z), s.toward.x - s.at.x);
      m.position.set(s.at.x, tableY, s.at.z);
      m.rotation.set(0, yaw, 0);
      // the shadow runs under the tool's length
      shadow.position.set(s.at.x + Math.cos(yaw) * off, tableY + 0.05, s.at.z - Math.sin(yaw) * off);
      shadow.rotation.set(0, yaw, 0);
      shadow.scale.set(l, 1, w);
    };
    lay(this.jacksMesh, jacks, this.toolShadows[0]!, 5, 24, 10);
    lay(this.paddleMesh, paddle, this.toolShadows[1]!, 7, 26, 9);
    this.tools.updateMatrixWorld(true);
  }

  /**
   * One light, two jobs (every light costs on every surface): the warm bounce of the furnace while
   * you work, the moonlight on the sill once the piece stands there.
   */
  setSillLight(on: boolean): void {
    this.sillLit = on;
    if (on) {
      this.fill.position.copy(this.sillLightPos);
      this.fill.color.set(0x9ab8ff);
      this.fill.intensity = 110;
    } else {
      this.fill.position.copy(this.fillWorkPos);
      this.fill.color.set(0xff8a48);
    }
  }

  /** Quality ladder: the room's small decorative things go before anything that tells the story. */
  setDecor(level: 'high' | 'medium' | 'low'): void {
    for (const o of this.decor) o.visible = level !== 'low';
    this.beam.visible = level === 'high';
  }

  /** World position where a finished piece stands on the sill. */
  sillPoint(out = new THREE.Vector3()): THREE.Vector3 {
    this.windowGroup.updateMatrixWorld(true);
    return out.copy(this.sillTop).applyMatrix4(this.windowGroup.matrixWorld);
  }

  private readonly camLocal = new THREE.Vector3();

  update(time: number, furnaceBoost: number, camera: THREE.Camera): void {
    const u = this.mouth.uniforms;
    u['uTime']!.value = time;
    u['uBoost']!.value = furnaceBoost;
    u['uR']!.value = this.mouthR;
    this.furnace.updateMatrixWorld();
    this.camLocal.copy(camera.position);
    (u['uCam']!.value as THREE.Vector3).copy(this.furnace.worldToLocal(this.camLocal));
    // the flame stands on the upper lip, turned to the camera around the vertical
    const fu = this.flameM.uniforms;
    fu['uTime']!.value = time;
    fu['uBoost']!.value = furnaceBoost;
    const out = this.camLocal.set(0, 0, 1).transformDirection(this.furnace.matrixWorld);
    this.flame.position.copy(this.mouthCenter).addScaledVector(out, 1.5);
    this.flame.position.y += this.mouthR * 0.75 * this.k;
    this.flame.scale.set(this.mouthR * 1.6 * this.k, this.mouthR * 1.7 * this.k, 1);
    this.flame.rotation.set(0, Math.atan2(camera.position.x - this.flame.position.x, camera.position.z - this.flame.position.z), 0);
    const flicker = 0.88 + 0.08 * Math.sin(time * 7.3) + 0.05 * Math.sin(time * 17.1 + 1.3) + 0.03 * Math.sin(time * 3.1);
    // lights fall off with distance; a smaller room needs proportionally less light
    const kd = Math.pow(this.k, 1.35);
    this.furnaceLight.intensity = FURNACE_I * flicker * furnaceBoost * kd;
    if (!this.sillLit) this.fill.intensity = FILL_I * flicker * furnaceBoost * kd;
    (this.furnacePool.material as THREE.MeshBasicMaterial).opacity = 0.5 * flicker;
  }

  /** Marks static meshes so three stops recomputing their matrices every frame. */
  freeze(): void {
    for (const g of [this.room, this.furnace, this.windowGroup, this.bench, this.table, this.rails, this.tools])
      g.traverse((o) => {
        o.updateMatrix();
        o.matrixAutoUpdate = false;
      });
  }

  thaw(): void {
    for (const g of [this.stage, this.room, this.furnace, this.windowGroup, this.bench, this.table, this.rails, this.tools])
      g.traverse((o) => {
        o.matrixAutoUpdate = true;
      });
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat.dispose();
      }
    });
    this.sprite.dispose();
  }
}
