// The piece itself: a lathe mesh rebuilt every frame from the simulation rings, and the glass
// shader. Hot glass is a glossy liquid that lights itself (glow by temperature and by the length
// of the light path through the wall, a cooler skin with a dark-red edge, one sharp window
// highlight, a thin bright rim at grazing angles). Cold glass is clear and tinted: it refracts the
// room behind it, darkens and greens where the path is long, and reflects the window as a
// rectangle with its bars and the furnace mouth as a warm disc.

import * as THREE from 'three';
import { glslHeat } from './heat';
import type { GlassFrame } from './simView';

export const RINGS = 64;
export const SEG = 48;

export const glslNoise = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i), n100 = hash31(i + vec3(1,0,0)), n010 = hash31(i + vec3(0,1,0)), n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1)), n101 = hash31(i + vec3(1,0,1)), n011 = hash31(i + vec3(0,1,1)), n111 = hash31(i + vec3(1,1,1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
`;

/**
 * How far the temperature has fallen at a point of the cooling after Finish (0..1). Slow at first,
 * so the glow passes through orange and ember red over most of the cooling instead of going out
 * in its first half. The scene uses the same curve for the light the piece throws on the shop.
 */
export function coolCurve(k: number): number {
  return Math.pow(Math.min(1, Math.max(0, k)), 1.6);
}
const glslCoolCurve = /* glsl */ `
float coolCurve(float k) { return pow(clamp(k, 0.0, 1.0), 1.6); }
`;

const glassVert = /* glsl */ `
attribute float aTemp;
attribute float aThick;
attribute float aRad;
attribute float aTwist;
attribute float aDose;
attribute float aU;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vObj;
varying float vTemp;
varying float vThick;
varying float vRad;
varying float vTwist;
varying float vDose;
varying float vU;
varying vec3 vViewN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewN = normalize(normalMatrix * normal);
  vObj = position;
  vTemp = aTemp;
  vThick = aThick;
  vRad = aRad;
  vTwist = aTwist;
  vDose = aDose;
  vU = aU;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** Analytic reflections of the two light sources every glass surface in the room shows. */
export const glslRoomReflections = /* glsl */ `
uniform vec3 uWinPos;
uniform vec3 uWinRight;
uniform vec3 uWinUp;
uniform vec2 uWinHalf;
uniform vec3 uMouthPos;
uniform float uMouthR;
// the moonlit window seen in a mirror direction R from point P: panes with bars
float windowSeen(vec3 P, vec3 R) {
  vec3 n = normalize(cross(uWinRight, uWinUp));
  float dn = dot(R, n);
  if (abs(dn) < 1e-3) return 0.0;
  float t = dot(uWinPos - P, n) / dn;
  if (t <= 0.0) return 0.0;
  vec3 Q = P + R * t - uWinPos;
  // drawn larger than the real window: on a small curved piece the true reflection is a speck,
  // and the barred window is the one thing that says "glass" at a glance
  vec2 q = vec2(dot(Q, uWinRight), dot(Q, uWinUp)) / (uWinHalf * 1.9);
  float soft = 0.06;
  float inside = (1.0 - smoothstep(1.0 - soft, 1.0, abs(q.x))) * (1.0 - smoothstep(1.0 - soft, 1.0, abs(q.y)));
  // two columns and three rows of panes
  vec2 g = vec2(q.x * 1.0, q.y * 1.5);
  vec2 bar = abs(fract(g * 0.5 + 0.5) - 0.5);
  float bars = smoothstep(0.0, 0.045, bar.x) * smoothstep(0.0, 0.03, bar.y);
  return inside * mix(0.25, 1.0, bars) * (0.75 + 0.25 * q.y);
}
// The window glint every glossy surface shows: a small barred pane reflected high on the side of the
// piece facing the window, fixed to the eye (a reflection does not turn with the glass). Taken in
// view space so it is there in every shot, whatever the real window does in the mirror direction.
float windowGlint(vec3 nView, vec2 size) {
  vec3 Rv = reflect(vec3(0.0, 0.0, -1.0), nView);
  vec3 W = normalize(vec3(-0.5, 0.62, 0.6));
  vec3 wr = normalize(cross(vec3(0.0, 1.0, 0.0), W));
  vec3 wu = cross(W, wr);
  float facing = dot(Rv, W);
  if (facing < 0.6) return 0.0;
  vec2 q = vec2(dot(Rv, wr), dot(Rv, wu)) / size;
  float edge = 0.12;
  float inside = (1.0 - smoothstep(1.0 - edge, 1.0, abs(q.x))) * (1.0 - smoothstep(1.0 - edge, 1.0, abs(q.y)));
  // one mullion and one transom: a window, not a dot
  float bars = smoothstep(0.05, 0.12, abs(q.x)) * smoothstep(0.04, 0.1, abs(q.y + 0.12));
  return inside * mix(0.3, 1.0, bars) * (0.8 + 0.2 * q.y);
}
// the round furnace mouth seen in direction R
float mouthSeen(vec3 P, vec3 R) {
  vec3 d = uMouthPos - P;
  float t = dot(d, R);
  if (t <= 0.0) return 0.0;
  vec3 c = d - R * t;
  float r = length(c) / uMouthR;
  return 1.0 - smoothstep(0.7, 1.15, r);
}
`;

const glassFrag = /* glsl */ `
uniform samplerCube uEnv;
uniform sampler2D uScene;
uniform vec2 uRes;
uniform vec2 uView;
uniform float uTime;
uniform vec3 uTint;
uniform float uOpal;
uniform vec3 uRuby;
uniform float uCanes;
uniform vec3 uCaneColor;
uniform float uCool;
uniform float uCrack;
uniform vec3 uCrackAt;
uniform float uGlowGain;
uniform float uGlint;
uniform float uRefract;
uniform float uAbsorb;
uniform float uMaxT;
uniform float uMaxR;
uniform float uAlpha;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vObj;
varying float vTemp;
varying float vThick;
varying float vRad;
varying float vTwist;
varying float vDose;
varying float vU;
varying vec3 vViewN;
${glslNoise}
${glslHeat()}
${glslCoolCurve}
${glslRoomReflections}
// length of a light path through a hollow body of revolution: chord through the outer circle
// minus the chord through the cavity. A solid gather glows brightest in the middle, a thin
// bubble at its edges (two walls in the middle, a long tangent path at the rim).
float shellPath(float R, float h, float c) {
  float ri = max(R - h, 0.0);
  float s2 = 1.0 - c * c;
  float outer = 2.0 * R * c;
  float inner = 2.0 * sqrt(max(ri * ri - R * R * s2, 0.0));
  return max(outer - inner, h);
}
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  if (!gl_FrontFacing) N = -N;
  float cosT = clamp(abs(dot(N, V)), 0.0, 1.0);
  float path = shellPath(max(vRad, 0.25), max(vThick, 0.04), cosT);
  // The colour of the glass is the game's main gauge: it follows the hottest part of the piece
  // (what the coach reads), so a thin wall never looks set while the piece is still workable.
  // After Finish a thin wall clears first and a thick base or neck keeps its glow a little longer.
  float lag = 0.3 * smoothstep(0.15, 0.6, vThick / max(vRad, 0.5));
  float cf = coolCurve(clamp((uCool - lag) / (1.0 - lag), 0.0, 1.0));
  float T = mix(max(vTemp, uMaxT - 130.0), 22.0, cf);
  float ang = atan(vObj.z, vObj.y);
  // cords: slightly different glass inside the wall, soft clouds that turn with the pipe
  float cord = vnoise(vec3(vObj.x * 0.35, cos(ang) * 1.6, sin(ang) * 1.6) + vec3(0.0, 0.0, 3.1)) * 0.65
             + vnoise(vObj * vec3(1.1, 3.2, 3.2)) * 0.35;
  // threads: fine lines in the wall along the meridians, wavy, gone where they would bunch up at
  // the tip or the neck (there they would read as the spokes of a wheel)
  float ringR = length(vObj.yz) / max(uMaxR, 0.5);
  float wav = vnoise(vec3(vObj.x * 0.6, ang * 1.3, 7.0)) - 0.5;
  float thr = abs(fract(ang * 1.4323945 + wav * 0.9 + vObj.x * 0.015) - 0.5);
  float streak = (1.0 - smoothstep(0.012, 0.05, thr)) * smoothstep(0.45, 0.8, ringR) * (0.5 + 0.5 * cord);
  float seeds = smoothstep(0.9965, 0.9995, hash31(floor(vObj * 7.0)));
  // colour canes laid on the gather; twist comes from the simulation
  float cane = 0.0;
  if (uCanes > 0.5) {
    float a = (ang + vTwist) / 6.2831853 * uCanes;
    float d = abs(fract(a) - 0.5);
    cane = 1.0 - smoothstep(0.08, 0.13, d);
  }
  // incandescence
  float hot = smoothstep(560.0, 880.0, T);
  // even a thin bubble wall of hot glass glows clearly: a floor on the emission keeps it liquid fire
  float emitAmt = (0.58 + 0.42 * (1.0 - exp(-0.8 * path))) * (0.9 + 0.16 * cord);
  float graze = pow(1.0 - cosT, 1.4);
  // the skin cools first: grazing views see mostly skin, so the edge reads darker and redder
  float tShift = (cord - 0.5) * 30.0 - streak * 22.0 - graze * 190.0 + (1.0 - exp(-0.25 * path)) * 70.0;
  float Te = T + tShift;
  float darkGlass = 1.0 - 0.55 * smoothstep(0.2, 0.7, 1.0 - dot(uTint, vec3(0.333)));
  // brightness: the kit curve, lifted through the stiffening band so 700–850 °C still reads as a
  // dull red glow (still glass you can work), and only below that goes dark
  float glowB = glowIntensity(Te) + 0.2 * smoothstep(620.0, 860.0, Te);
  vec3 emitC = glowChroma(Te) * glowB * uGlowGain * emitAmt * darkGlass * (1.0 - 0.45 * cane) * (1.0 - 0.35 * uOpal);
  // what is behind, bent by the glass (the copy of the scene already holds the inner wall)
  // (the frame may fill only the lower-left uView part of its target: dynamic resolution)
  vec2 suv = gl_FragCoord.xy / uRes;
  vec3 vn = normalize(vViewN);
  vec2 off = vn.xy * (0.02 + 0.045 * clamp(vThick, 0.0, 1.2)) * uRefract * uView;
  vec3 behind = texture2D(uScene, clamp(suv - off, vec2(0.001), uView - 0.001)).rgb;
  if (!(behind.r == behind.r && behind.g == behind.g && behind.b == behind.b)) behind = vec3(0.0);
  vec3 tint = mix(uTint, uRuby, clamp(vDose, 0.0, 1.0));
  tint = mix(tint, uCaneColor, cane * 0.85);
  // a blown wall is thin: most of the light passes, tinted by the sort; the colour deepens where
  // the path through the glass is long (the edge, a thick base), never to black
  float pathA = min(path, 1.6) + 0.25 * max(path - 1.6, 0.0);
  vec3 absorb = exp(-pathA * (vec3(1.0) - tint) * uAbsorb * 0.55);
  // a curved piece is a lens: it gathers the bright things behind it
  vec3 trans = behind * absorb * 1.18;
  // opal: milky, light scatters inside instead of passing
  vec3 R = reflect(-V, N);
  vec3 env = textureCube(uEnv, vec3(-R.x, R.yz)).rgb;
  vec3 diffEnv = textureCube(uEnv, vec3(-N.x, N.yz)).rgb;
  trans = mix(trans, (diffEnv * 1.6 + vec3(0.2, 0.21, 0.2)) * tint, uOpal * 0.85);
  float F = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
  float cover = clamp(emitAmt * hot * 1.2, 0.0, 0.96);
  // cooling after Finish: the glass clears as fast as its glow fades, so it goes from orange to
  // clear through a see-through ember red, never through a dark opaque red
  cover *= mix(1.0, smoothstep(0.06, 0.7, glowB), smoothstep(0.0, 0.15, uCool));
  // cold glass in a dark room is seen by what it catches: the furnace and the window on its rims
  float catchK = (1.0 - hot) * smoothstep(0.08, 0.6, uCool);
  vec3 col = trans * (1.0 - F) * (1.0 - cover) + env * F * mix(1.0, 0.6, hot) + emitC;
  // reflections of the room: the night window (cool) and the furnace mouth (warm)
  float win = windowSeen(vWorld, R);
  float mouth = mouthSeen(vWorld, R);
  float specF = 0.08 + 0.92 * pow(1.0 - cosT, 3.0);
  // (grazing rays go behind the piece: on the sill the window behind it fills the whole edge, so
  // this follows the fresnel closely or it paints a thick white ring)
  col += vec3(0.55, 0.72, 1.0) * win * (0.12 + 0.6 * specF * specF) * (1.0 - 0.3 * hot);
  col += vec3(1.0, 0.62, 0.3) * mouth * (1.2 + 2.6 * specF);
  // the one sharp window glint: it is what makes the drop wet and the cold piece glass
  float glint = windowGlint(vn, vec2(0.15, 0.21));
  col += mix(vec3(0.8, 0.9, 1.0) * 3.2, vec3(1.0, 0.97, 0.92) * 7.0, hot) * glint;
  // a second, softer warm glint low on the furnace side
  float glint2 = windowGlint(vec3(-vn.x, -vn.y, vn.z), vec2(0.3, 0.12));
  col += vec3(1.0, 0.6, 0.3) * glint2 * mix(0.35, 0.9, hot);
  // a thin bright line right on the silhouette: the room caught at a grazing angle. Inside it the
  // hot skin is darker and redder (tShift above), the cold edge greener and lighter.
  float edgeL = pow(1.0 - cosT, 7.0);
  col += mix(env * 0.9 + vec3(0.05, 0.07, 0.07), vec3(1.0, 0.82, 0.62) * 1.4, hot) * edgeL;
  float band = smoothstep(0.65, 0.9, 1.0 - cosT) * (1.0 - smoothstep(0.93, 0.99, 1.0 - cosT));
  col += (tint * vec3(0.55, 1.0, 0.8)) * band * 0.05 * (1.0 - hot) * (1.0 - uOpal);
  if (catchK > 0.0) {
    // the furnace behind and to the side: its light comes through the rim turned to it, warms the
    // face that looks at it, and fills the glass where the eye looks through it toward the mouth
    vec3 Lf = normalize(uMouthPos - vWorld);
    float nf = dot(N, Lf);
    float rimF = pow(1.0 - cosT, 2.2) * smoothstep(-0.2, 0.75, nf);
    float sheenF = pow(max(nf, 0.0), 3.0) * (0.2 + 0.8 * pow(1.0 - cosT, 1.5));
    float thru = pow(max(dot(-V, Lf), 0.0), 8.0);
    vec3 warm = vec3(1.0, 0.52, 0.2) * tint;
    col += warm * (rimF * 1.1 + sheenF * 0.12) * catchK;
    col += warm * absorb * thru * 0.06 * (1.0 - F) * catchK * (1.0 - uOpal * 0.5);
    // the moonlit window on the opposite rim, cool
    vec3 Lw = normalize(uWinPos - vWorld);
    float rimW = pow(1.0 - cosT, 2.6) * smoothstep(0.0, 0.8, dot(N, Lw));
    col += vec3(0.5, 0.66, 1.0) * rimW * 0.4 * catchK;
  }
  col += seeds * (env * 0.5 + emitC * 0.6 + vec3(0.03));
  // canes are dense coloured glass: they read as stripes of colour on cold glass and as darker,
  // redder lines in the glow of hot glass
  if (cane > 0.0) {
    // (cold: lit by the furnace too, so a stripe reads as coloured glass and not as a dark band)
    vec3 caneCol = uCaneColor * (0.1 + diffEnv * 1.1 + catchK * 0.2) + env * F + emitC * 0.45;
    col = mix(col, caneCol, cane * 0.85);
  }
  // a glint that runs along the piece once it has cooled (the clink)
  if (uGlint > 0.0 && uGlint < 1.0) {
    float g = exp(-pow((vU - uGlint) * 9.0, 2.0)) * pow(1.0 - cosT, 1.5);
    col += vec3(0.8, 0.95, 1.0) * g * 2.5;
  }
  // crack: a jagged bright line that runs around and along the wall from the weak band
  if (uCrack > 0.0) {
    float along = vObj.x - uCrackAt.x;
    float wig = (vnoise(vec3(along * 0.9, 0.0, uCrackAt.z)) - 0.5) * 1.4 + (vnoise(vec3(along * 3.3, 4.0, uCrackAt.z)) - 0.5) * 0.35;
    float d = abs(sin((ang - uCrackAt.y + wig) * 0.5));
    float reach = uCrack * 14.0;
    float line = (1.0 - smoothstep(0.004, 0.018, d)) * (1.0 - smoothstep(reach * 0.75, reach, abs(along)));
    float ringWig = (vnoise(vec3(ang * 2.0, 1.0, uCrackAt.z)) - 0.5) * 0.9;
    float around = abs(sin((ang - uCrackAt.y) * 0.5));
    float ring = (1.0 - smoothstep(0.03, 0.12, abs(along + ringWig))) * (1.0 - smoothstep(uCrack * 0.9 - 0.1, uCrack * 0.9, around));
    float k = max(line, ring * 0.85);
    col = mix(col, vec3(0.95, 0.97, 1.0) * 1.6 + env * 0.5, k * 0.9);
  }
  // (a rival's piece in a race is the same glass drawn see-through; the player's own is opaque)
  gl_FragColor = vec4(col, uAlpha);
}
`;

// The inner wall is drawn additively into the scene before the refraction copy, so the cavity
// shows through the outer wall, bent: when you blow, the bubble grows inside visibly.
const innerFrag = /* glsl */ `
uniform samplerCube uEnv;
uniform float uGlowGain;
uniform float uCool;
uniform float uMaxT;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vObj;
varying float vTemp;
varying float vThick;
varying float vRad;
varying float vTwist;
varying float vDose;
varying float vU;
varying vec3 vViewN;
${glslHeat()}
${glslCoolCurve}
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  float cosT = clamp(abs(dot(N, V)), 0.0, 1.0);
  float T = mix(max(vTemp, uMaxT - 130.0), 22.0, coolCurve(uCool));
  float rim = pow(1.0 - cosT, 2.0);
  vec3 c = glowChroma(T) * glowIntensity(T) * uGlowGain * (0.08 + 0.32 * rim) * clamp(vThick * 1.5, 0.2, 1.0);
  vec3 R = reflect(-V, N);
  vec3 env = textureCube(uEnv, vec3(-R.x, R.yz)).rgb;
  float F = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
  c += env * F * 0.5;
  // this is added into the frame the outer glass refracts: one NaN here would read as a black hole
  if (!(c.r == c.r && c.g == c.g && c.b == c.b)) c = vec3(0.0);
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}
`;

function makeGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const nv = RINGS * (SEG + 1);
  const dyn = (n: number, k: number) => new THREE.BufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dyn(nv, 3));
  g.setAttribute('normal', dyn(nv, 3));
  g.setAttribute('aTemp', dyn(nv, 1));
  g.setAttribute('aThick', dyn(nv, 1));
  g.setAttribute('aRad', dyn(nv, 1));
  g.setAttribute('aTwist', dyn(nv, 1));
  g.setAttribute('aDose', dyn(nv, 1));
  const u = new Float32Array(nv);
  for (let k = 0; k < RINGS; k++) for (let j = 0; j <= SEG; j++) u[k * (SEG + 1) + j] = k / (RINGS - 1);
  g.setAttribute('aU', new THREE.BufferAttribute(u, 1));
  const idx: number[] = [];
  for (let k = 0; k < RINGS - 1; k++)
    for (let j = 0; j < SEG; j++) {
      const a = k * (SEG + 1) + j;
      const b = a + SEG + 1;
      // counter-clockwise seen from outside: the front faces are the outer surface, so the
      // depth the glass writes is its near wall (the order's ghost inside it stays hidden)
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(10, 0, 0), 60);
  return g;
}

const COS = new Float32Array(SEG + 1);
const SIN = new Float32Array(SEG + 1);
for (let j = 0; j <= SEG; j++) {
  COS[j] = Math.cos((j / SEG) * Math.PI * 2);
  SIN[j] = Math.sin((j / SEG) * Math.PI * 2);
}

function cr(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export type GlassLook = {
  tint: THREE.Color;
  opal: number;
  ruby: THREE.Color;
  canes: number;
  caneColor: THREE.Color;
  glowGain: number;
  /** Absorption per cm of path for (1 − tint): how deep the colour of this glass is. */
  absorb: number;
};

export class GlassMesh {
  readonly group = new THREE.Group();
  readonly outer: THREE.Mesh;
  readonly inner: THREE.Mesh;
  readonly outerMat: THREE.ShaderMaterial;
  readonly innerMat: THREE.ShaderMaterial;
  /** Dense profile, local units (cm), for the camera, light, fx and hit tests. */
  readonly pz = new Float32Array(RINGS);
  readonly pr = new Float32Array(RINGS);
  readonly ph = new Float32Array(RINGS);
  readonly pt = new Float32Array(RINGS);
  readonly px = new Float32Array(RINGS);
  readonly py = new Float32Array(RINGS);
  private readonly prs = new Float32Array(RINGS);
  private readonly ptw = new Float32Array(RINGS);
  private readonly pd = new Float32Array(RINGS);
  maxR = 2;
  length = 6;
  /** Local centre of the piece (before the spin), for the camera and the glow light. */
  readonly center = new THREE.Vector3();

  constructor(env: THREE.Texture, sceneTex: THREE.Texture, room: Record<string, THREE.IUniform>) {
    this.outerMat = new THREE.ShaderMaterial({
      vertexShader: glassVert,
      fragmentShader: glassFrag,
      uniforms: {
        ...room,
        uEnv: { value: env },
        uScene: { value: sceneTex },
        uRes: { value: new THREE.Vector2(1, 1) },
        uView: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uTint: { value: new THREE.Color(0.8, 0.93, 0.88) },
        uOpal: { value: 0 },
        uRuby: { value: new THREE.Color(1.0, 0.11, 0.2) },
        uCanes: { value: 0 },
        uCaneColor: { value: new THREE.Color(0.2, 0.35, 1.0) },
        uCool: { value: 0 },
        uCrack: { value: 0 },
        uCrackAt: { value: new THREE.Vector3() },
        uGlowGain: { value: 1 },
        uGlint: { value: 0 },
        uRefract: { value: 1 },
        uAbsorb: { value: 0.3 },
        uMaxT: { value: 0 },
        uMaxR: { value: 2 },
        uAlpha: { value: 1 },
      },
    });
    this.innerMat = new THREE.ShaderMaterial({
      vertexShader: glassVert,
      fragmentShader: innerFrag,
      uniforms: { uEnv: { value: env }, uGlowGain: { value: 1 }, uCool: { value: 0 }, uMaxT: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.outer = new THREE.Mesh(makeGeometry(), this.outerMat);
    this.inner = new THREE.Mesh(makeGeometry(), this.innerMat);
    this.outer.frustumCulled = false;
    this.inner.frustumCulled = false;
    this.group.add(this.inner, this.outer);
  }

  setLook(look: GlassLook): void {
    const u = this.outerMat.uniforms;
    (u['uTint']!.value as THREE.Color).copy(look.tint);
    u['uOpal']!.value = look.opal;
    (u['uRuby']!.value as THREE.Color).copy(look.ruby);
    u['uCanes']!.value = look.canes;
    (u['uCaneColor']!.value as THREE.Color).copy(look.caneColor);
    u['uGlowGain']!.value = look.glowGain;
    u['uAbsorb']!.value = look.absorb;
    this.innerMat.uniforms['uGlowGain']!.value = look.glowGain;
  }

  setCool(k: number): void {
    this.outerMat.uniforms['uCool']!.value = k;
    this.innerMat.uniforms['uCool']!.value = k;
  }

  update(f: GlassFrame): void {
    const n = f.n;
    if (n < 2) return;
    let maxR = 0;
    let maxZ = 0;
    for (let k = 0; k < RINGS; k++) {
      const u = (k / (RINGS - 1)) * (n - 1);
      const i = Math.min(n - 2, Math.floor(u));
      const t = u - i;
      const i0 = Math.max(0, i - 1);
      const i3 = Math.min(n - 1, i + 2);
      const z = cr(f.z[i0]!, f.z[i]!, f.z[i + 1]!, f.z[i3]!, t);
      const r = Math.max(0, cr(f.r[i0]!, f.r[i]!, f.r[i + 1]!, f.r[i3]!, t));
      this.pz[k] = z;
      this.pr[k] = r;
      this.ph[k] = f.h[i]! + (f.h[i + 1]! - f.h[i]!) * t;
      this.pt[k] = f.T[i]! + (f.T[i + 1]! - f.T[i]!) * t;
      this.px[k] = f.sx[i]! + (f.sx[i + 1]! - f.sx[i]!) * t;
      this.py[k] = f.sy[i]! + (f.sy[i + 1]! - f.sy[i]!) * t;
      this.ptw[k] = f.twist[i]! + (f.twist[i + 1]! - f.twist[i]!) * t;
      this.pd[k] = f.dose[i]! + (f.dose[i + 1]! - f.dose[i]!) * t;
      if (r > maxR) maxR = r;
      if (z > maxZ) maxZ = z;
    }
    // the far end is closed: the last ring pinches to the axis
    this.pr[RINGS - 1] = 0;
    // optical radius near the closed end is as round as the body around it
    let run = 0;
    for (let k = RINGS - 1; k >= 0; k--) {
      run = Math.max(run * 0.97, this.pr[k]!);
      this.prs[k] = Math.max(this.pr[k]!, run * 0.9);
    }
    this.maxR = maxR;
    this.length = maxZ;
    this.outerMat.uniforms['uMaxT']!.value = f.maxT;
    this.outerMat.uniforms['uMaxR']!.value = maxR;
    this.innerMat.uniforms['uMaxT']!.value = f.maxT;
    this.fill(this.outer.geometry, false);
    this.fill(this.inner.geometry, true);
    this.center.set(maxZ * 0.5, 0, 0);
  }

  /** Outer radius at axial position z (cm), from the dense profile. */
  radiusAt(z: number): number {
    if (z <= this.pz[0]!) return this.pr[0]!;
    for (let k = 1; k < RINGS; k++) {
      if (z <= this.pz[k]!) {
        const a = this.pz[k - 1]!;
        const b = this.pz[k]!;
        const t = b > a ? (z - a) / (b - a) : 0;
        return this.pr[k - 1]! + (this.pr[k]! - this.pr[k - 1]!) * t;
      }
    }
    return 0;
  }

  private fill(g: THREE.BufferGeometry, inner: boolean): void {
    const pos = (g.attributes['position'] as THREE.BufferAttribute).array as Float32Array;
    const nor = (g.attributes['normal'] as THREE.BufferAttribute).array as Float32Array;
    const tem = (g.attributes['aTemp'] as THREE.BufferAttribute).array as Float32Array;
    const thk = (g.attributes['aThick'] as THREE.BufferAttribute).array as Float32Array;
    const rad = (g.attributes['aRad'] as THREE.BufferAttribute).array as Float32Array;
    const tw = (g.attributes['aTwist'] as THREE.BufferAttribute).array as Float32Array;
    const ds = (g.attributes['aDose'] as THREE.BufferAttribute).array as Float32Array;
    const innerR = (k: number) => Math.max(0, this.pr[k]! - Math.min(this.ph[k]!, this.pr[k]! * 0.92));
    for (let k = 0; k < RINGS; k++) {
      const kp = k > 0 ? k - 1 : 0;
      const kn = k < RINGS - 1 ? k + 1 : RINGS - 1;
      const r = inner ? innerR(k) : this.pr[k]!;
      let dz = this.pz[kn]! - this.pz[kp]!;
      let dr = inner ? innerR(kn) - innerR(kp) : this.pr[kn]! - this.pr[kp]!;
      const l = Math.hypot(dz, dr);
      if (l < 1e-6) {
        // rings on top of each other (a pinched end, a thick base): a zero normal is NaN in the
        // shader, and NaN blended into the frame turns the whole cavity black. Face the axis end.
        dz = 0;
        dr = -1;
      } else {
        dz /= l;
        dr /= l;
      }
      const nz = -dr;
      const nr = dz;
      const th = Math.min(this.ph[k]!, Math.max(this.pr[k]!, 0.05));
      for (let j = 0; j <= SEG; j++) {
        const v = k * (SEG + 1) + j;
        pos[v * 3] = this.pz[k]!;
        pos[v * 3 + 1] = this.py[k]! + r * COS[j]!;
        pos[v * 3 + 2] = this.px[k]! + r * SIN[j]!;
        nor[v * 3] = nz;
        nor[v * 3 + 1] = nr * COS[j]!;
        nor[v * 3 + 2] = nr * SIN[j]!;
        tem[v] = this.pt[k]!;
        thk[v] = th;
        rad[v] = this.prs[k]!;
        tw[v] = this.ptw[k]!;
        ds[v] = this.pd[k]!;
      }
    }
    for (const name of ['position', 'normal', 'aTemp', 'aThick', 'aRad', 'aTwist', 'aDose'])
      (g.attributes[name] as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.outer.geometry.dispose();
    this.inner.geometry.dispose();
    this.outerMat.dispose();
    this.innerMat.dispose();
  }
}
