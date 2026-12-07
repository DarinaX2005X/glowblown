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
import { brickTexture, floorTexture, furnaceFaceTexture, glowSprite, steelTexture, woodTexture } from './textures';

const fireMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
    uniform float uTime; uniform float uBoost; varying vec2 vUv;
    ${glslNoise}
    void main(){
      vec2 p = vUv - 0.5;
      float r = length(p);
      float a = atan(p.y, p.x);
      float t = uTime;
      float n = vnoise(vec3(p * 5.0 + vec2(0.0, -t * 1.4), t * 0.5)) * 0.6 + vnoise(vec3(p * 11.0 + vec2(0.0, -t * 2.4), t)) * 0.4;
      float lick = vnoise(vec3(a * 2.0, r * 6.0 - t * 1.8, t * 0.3));
      float core = smoothstep(0.55, 0.0, r);
      float heat = core * (0.6 + 0.7 * n) + lick * 0.25 * core;
      vec3 c = mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.66, 0.3), smoothstep(0.35, 0.95, heat));
      c = mix(c, vec3(1.0, 0.88, 0.66), smoothstep(0.95, 1.3, heat));
      gl_FragColor = vec4(c * (0.6 + heat * 1.9) * uBoost, 1.0);
    }`,
    uniforms: { uTime: { value: 0 }, uBoost: { value: 1 } },
  });

const tunnelMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
    uniform float uTime; uniform float uBoost; varying vec2 vUv;
    ${glslNoise}
    void main(){
      float depth = vUv.y;
      float n = vnoise(vec3(vUv.x * 18.0, depth * 6.0 - uTime * 1.1, uTime * 0.4));
      vec3 c = mix(vec3(0.7, 0.16, 0.03), vec3(1.0, 0.52, 0.17), depth) * (0.35 + 1.4 * depth * depth) * (0.8 + 0.4 * n);
      gl_FragColor = vec4(c * uBoost, 1.0);
    }`,
    uniforms: { uTime: { value: 0 }, uBoost: { value: 1 } },
    side: THREE.BackSide,
  });

/** Night sky seen through the window panes: moonlit blue, brighter low near the horizon glow,
 *  with the moon in the upper pane. */
const skyMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
    uniform vec2 uMoon; varying vec2 vUv;
    void main(){
      vec3 top = vec3(0.05, 0.09, 0.2);
      vec3 low = vec3(0.16, 0.24, 0.42);
      vec3 c = mix(low, top, smoothstep(0.0, 1.0, vUv.y));
      vec2 d = (vUv - uMoon) * vec2(1.0, 1.4);
      float r = length(d);
      c += vec3(0.95, 1.0, 1.1) * (1.0 - smoothstep(0.055, 0.065, r)) * 3.2;
      c += vec3(0.4, 0.55, 0.9) * exp(-r * 9.0) * 0.8;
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
  readonly sill = new THREE.Group();
  readonly hemi: THREE.HemisphereLight;
  readonly moon: THREE.DirectionalLight;
  readonly furnaceLight: THREE.PointLight;
  readonly fill: THREE.PointLight;
  readonly sprite = glowSprite();
  readonly tablePool: THREE.Mesh;
  readonly floorPool: THREE.Mesh;
  readonly furnacePool: THREE.Mesh;
  readonly moonPool: THREE.Mesh;
  readonly beam: THREE.Mesh;
  private readonly fire = fireMat();
  private readonly tunnel = tunnelMat();
  private readonly sky = skyMat();
  readonly mouthCenter = new THREE.Vector3();
  readonly mouthR = 11;
  readonly windowHalf = new THREE.Vector2(26, 38);
  readonly sillTop = new THREE.Vector3();
  readonly tableBox = new THREE.Box3();
  layout: Layout | null = null;

  constructor(
    readonly scene: THREE.Scene,
    private readonly room3: Record<string, THREE.IUniform>
  ) {
    scene.add(this.stage);
    this.stage.add(this.room, this.furnace, this.windowGroup, this.bench);
    scene.add(this.table, this.rails);
    this.windowGroup.add(this.sill);

    this.hemi = new THREE.HemisphereLight(0x33405a, 0x120a06, 1.6);
    scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x8fb4ff, 1.5);
    scene.add(this.moon, this.moon.target);
    this.furnaceLight = new THREE.PointLight(0xff7a30, 9000, 0, 1.35);
    scene.add(this.furnaceLight);
    // the furnace mouth also lights the floor and the front of things a little (bounce)
    this.fill = new THREE.PointLight(0xff8a48, 1600, 0, 1.2);
    scene.add(this.fill);

    this.buildRoom();
    this.buildFurnace();
    this.buildWindow();
    this.buildBench();
    this.buildTable();
    this.buildRails();

    this.tablePool = glowPlane(this.sprite, 0xff7a30, 0);
    this.tablePool.rotation.x = -Math.PI / 2;
    this.floorPool = glowPlane(this.sprite, 0xff7a30, 0);
    this.floorPool.rotation.x = -Math.PI / 2;
    this.furnacePool = glowPlane(this.sprite, 0xff6a20, 0.55);
    this.furnacePool.rotation.x = -Math.PI / 2;
    this.moonPool = glowPlane(this.sprite, 0x5a78c8, 0.32);
    this.moonPool.rotation.x = -Math.PI / 2;
    scene.add(this.tablePool, this.floorPool, this.furnacePool, this.moonPool);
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
  }

  // ---------------------------------------------------------------- build (local coordinates)

  private buildRoom(): void {
    const wallTex = brickTexture();
    wallTex.repeat.set(7, 3.2);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(700, 320), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92, color: 0x9a8676 }));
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
    for (let i = 0; i < 7; i++) {
      const g = new THREE.CylinderGeometry(0.9, 0.9, 150, 8);
      g.applyMatrix4(new THREE.Matrix4().makeRotationZ(-0.08 - i * 0.012).setPosition(-120 + i * 6.5, 15, 8 + (i % 2) * 2));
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
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3532, roughness: 0.55, metalness: 0.7, map: steelTexture() });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(34, 34, 54, 48, 1, true), steel);
    shell.rotation.x = Math.PI / 2;
    shell.position.z = -27;
    this.furnace.add(shell);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x24201e, roughness: 0.4, metalness: 0.9 });
    for (const z of [-3, -27, -50]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(34.6, 1.3, 8, 56), bandMat);
      band.position.z = z;
      this.furnace.add(band);
    }
    const face = new THREE.Mesh(new THREE.RingGeometry(this.mouthR, 34, 56, 1), new THREE.MeshStandardMaterial({ map: furnaceFaceTexture(), roughness: 0.9, color: 0xc8b4a0 }));
    this.furnace.add(face);
    const lip = new THREE.Mesh(
      new THREE.RingGeometry(this.mouthR, this.mouthR + 1.4, 56, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.6, 0.16), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    lip.position.z = 0.05;
    this.furnace.add(lip);
    const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(this.mouthR, this.mouthR, 26, 36, 1, true), this.tunnel);
    tunnel.rotation.x = -Math.PI / 2;
    tunnel.position.z = -13;
    this.furnace.add(tunnel);
    const fire = new THREE.Mesh(new THREE.CircleGeometry(this.mouthR + 0.1, 44), this.fire);
    fire.position.z = -25.5;
    this.furnace.add(fire);
    // brick plinth under the drum, down to the floor
    const plinthTex = brickTexture(31);
    plinthTex.repeat.set(1.5, 2);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(76, 200, 60), new THREE.MeshStandardMaterial({ map: plinthTex, color: 0x8a7464, roughness: 0.95 }));
    plinth.name = 'plinth';
    plinth.position.set(0, -34 - 100, -27);
    this.furnace.add(plinth);
  }

  private buildWindow(): void {
    const w = this.windowHalf.x;
    const h = this.windowHalf.y;
    const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), this.sky);
    skyPlane.position.z = -2;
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
    const sillMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 22, 3, 22), new THREE.MeshStandardMaterial({ map: wood, color: 0x9a7a5e, roughness: 0.7 }));
    sillMesh.position.set(0, -h - t - 1.5, 9);
    this.windowGroup.add(sillMesh);
    this.sillTop.set(0, -h - t, 10);
    // a few finished pieces on the sill, catching the moon
    const tints = ['#7fd8b8', '#6f93ff', '#cdeee2'];
    const geos = shelfPieces();
    const xs = [-w + 4, w * 0.15, w + 2];
    geos.forEach((g, i) => {
      const m = new THREE.Mesh(g, coldGlassMaterial(this.room3, new THREE.Color(tints[i]!).convertSRGBToLinear()));
      m.position.set(xs[i]!, -h - t, 12 + (i % 2) * 4);
      m.renderOrder = 1;
      this.sill.add(m);
    });
  }

  private buildBench(): void {
    // Sal's bench: a heavy plank on steel legs, its near end under Sal, running off to the right
    const wood = woodTexture();
    wood.repeat.set(3, 1);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(90, 4.5, 18), new THREE.MeshStandardMaterial({ map: wood, color: 0xa08066, roughness: 0.75 }));
    seat.position.set(38, -2.25, 0);
    this.bench.add(seat);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x34302d, roughness: 0.45, metalness: 0.85 });
    const legs: THREE.BufferGeometry[] = [];
    for (const x of [2, 74])
      for (const z of [-7, 7]) {
        const g = new THREE.BoxGeometry(3, 120, 3);
        g.translate(x, -64.5, z);
        legs.push(g);
      }
    const rail = new THREE.BoxGeometry(76, 2.5, 2.5);
    rail.translate(38, -40, 7);
    legs.push(rail);
    this.bench.add(new THREE.Mesh(mergeGeometries(legs), legMat));
  }

  private buildTable(): void {
    const steelTex = steelTexture();
    steelTex.repeat.set(2, 1);
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(70, 3, 46),
      new THREE.MeshStandardMaterial({ map: steelTex, color: 0x5d636b, roughness: 0.38, metalness: 1.0, envMapIntensity: 0.9 })
    );
    top.name = 'marverTop';
    top.position.y = -1.5;
    this.table.add(top);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: 0.5, metalness: 0.8 });
    const legs: THREE.BufferGeometry[] = [];
    for (const x of [-31, 31])
      for (const z of [-19, 19]) {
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
    this.stage.position.set(0, 0, 0);
    this.stage.updateMatrixWorld(true);
    const toLocal = (p: THREE.Vector3) => this.stage.worldToLocal(p.clone());
    const mouthL = toLocal(l.mouth);
    // the furnace faces the room, turned a little toward the piece
    this.furnace.position.copy(mouthL);
    this.furnace.rotation.set(0, -0.32, 0);
    const wallZ = mouthL.z - 56;
    this.room.position.set(0, 0, wallZ);
    const floorLocalY = l.floorY;
    const floor = this.room.getObjectByName('floor');
    if (floor) floor.position.y = floorLocalY;
    const plinth = this.furnace.getObjectByName('plinth');
    if (plinth) {
      // from under the drum down to the floor
      const top = -34;
      const bottom = floorLocalY - mouthL.y;
      plinth.scale.y = Math.max(0.05, (top - bottom) / 200);
      plinth.position.y = (top + bottom) / 2;
    }
    // window on the back wall
    const winL = toLocal(l.window);
    this.windowGroup.position.set(winL.x, winL.y, wallZ + 1.5);
    // Sal's bench: the seat top at Sal's feet, running away to stage right
    const seatL = toLocal(l.seat);
    this.bench.position.copy(seatL);
    this.bench.position.x -= 8;
    this.bench.rotation.set(0, 0.1, 0);
    // scale the bench legs to reach the floor
    const legs = this.bench.children[1];
    if (legs) {
      const reach = seatL.y - floorLocalY;
      legs.scale.y = Math.max(0.1, reach / 124.5);
      legs.position.y = (1 - legs.scale.y) * -4.5;
    }
    // marver table under the piece, world-aligned with the pipe
    this.table.position.set(l.tableCenter.x, l.tableY, l.tableCenter.z);
    const tableLegs = this.table.children[1];
    if (tableLegs) {
      const reach = l.tableY - floorLocalY;
      tableLegs.scale.y = Math.max(0.1, reach / 123);
      tableLegs.position.y = (1 - tableLegs.scale.y) * -3;
    }
    this.tableBox.setFromCenterAndSize(new THREE.Vector3(l.tableCenter.x, l.tableY, l.tableCenter.z), new THREE.Vector3(70, 1, 46));
    const railLegs = this.rails.children[0];
    if (railLegs) railLegs.position.y = 0;
    this.stage.updateMatrixWorld(true);
    this.table.updateMatrixWorld(true);

    // lights follow the furniture
    this.furnace.updateMatrixWorld(true);
    this.mouthCenter.set(0, 0, 0).applyMatrix4(this.furnace.matrixWorld);
    const out = new THREE.Vector3(0, 0, 1).transformDirection(this.furnace.matrixWorld);
    this.furnaceLight.position.copy(this.mouthCenter).addScaledVector(out, 14);
    this.fill.position.copy(this.mouthCenter).addScaledVector(out, 70).setY(l.floorY + 25);
    const winW = new THREE.Vector3();
    this.windowGroup.getWorldPosition(winW);
    const target = new THREE.Vector3(l.tableCenter.x, 0, 0);
    this.moon.position.copy(winW).add(new THREE.Vector3(0, 40, 0));
    this.moon.target.position.copy(target);
    this.moon.target.updateMatrixWorld();
    // pools of light on the floor: furnace glow in front of the mouth, moon under the window
    this.furnacePool.position.copy(this.mouthCenter).addScaledVector(out, 60).setY(l.floorY + 0.3);
    this.furnacePool.scale.set(170, 130, 1);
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
    this.beam.scale.set(this.windowHalf.x * 1.6, len, 1);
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
    (ru['uWinHalf']!.value as THREE.Vector2).copy(this.windowHalf);
    (ru['uMouthPos']!.value as THREE.Vector3).copy(this.mouthCenter);
    ru['uMouthR']!.value = this.mouthR;
    this.sill.updateMatrixWorld(true);
  }

  /** World position where a finished piece stands on the sill. */
  sillPoint(out = new THREE.Vector3()): THREE.Vector3 {
    this.windowGroup.updateMatrixWorld(true);
    return out.copy(this.sillTop).applyMatrix4(this.windowGroup.matrixWorld);
  }

  update(time: number, furnaceBoost: number): void {
    this.fire.uniforms['uTime']!.value = time;
    this.tunnel.uniforms['uTime']!.value = time;
    this.fire.uniforms['uBoost']!.value = furnaceBoost;
    this.tunnel.uniforms['uBoost']!.value = furnaceBoost;
    const flicker = 0.88 + 0.08 * Math.sin(time * 7.3) + 0.05 * Math.sin(time * 17.1 + 1.3) + 0.03 * Math.sin(time * 3.1);
    this.furnaceLight.intensity = 9000 * flicker * furnaceBoost;
    this.fill.intensity = 1600 * flicker * furnaceBoost;
    (this.furnacePool.material as THREE.MeshBasicMaterial).opacity = 0.5 * flicker;
  }

  /** Marks static meshes so three stops recomputing their matrices every frame. */
  freeze(): void {
    for (const g of [this.room, this.furnace, this.windowGroup, this.bench, this.table, this.rails])
      g.traverse((o) => {
        o.updateMatrix();
        o.matrixAutoUpdate = false;
      });
  }

  thaw(): void {
    for (const g of [this.stage, this.room, this.furnace, this.windowGroup, this.bench, this.table, this.rails])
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
