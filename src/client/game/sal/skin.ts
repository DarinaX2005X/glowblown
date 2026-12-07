// Sal's skin: wet charcoal with big self-lit ember spots. The spots live in a small texture laid
// along the body (u from snout to tail tip, v around the body, seam on the belly); each spot has an
// id, and its colour comes from a uniform array, so a single spot can flare, die to a coal or go
// grey without touching the geometry. Spots behave like the glass: hot is bright yellow, cherry
// means hurry, grey means set or broken (DESIGN, «Персонаж»).

import * as THREE from 'three';

export const SPOT_COUNT = 20;

/** u along the body texture: the body uses [0, BODY_U], limbs use [LIMB_U0, 1]. */
export const BODY_U = 0.8;
export const LIMB_U0 = 0.82;
/** A texture point with no spot (feet, toes, lids, jaw). */
export const PLAIN_UV: [number, number] = [0.81, 0.02];

export type SpotDef = { id: number; u: number; v: number; su: number; sv: number; rot: number; head?: boolean };

// Anatomy along the body: head 0..0.18, neck and trunk 0.18..0.5, tail 0.5..1.
// v: 0.25 Sal's right side, 0.5 the spine, 0.75 the left side (the side the camera sees).
export const SPOTS: SpotDef[] = [
  { id: 0, u: 0.168, v: 0.64, su: 0.04, sv: 0.075, rot: 0.25, head: true }, // left parotoid gland
  { id: 1, u: 0.168, v: 0.36, su: 0.04, sv: 0.075, rot: -0.25, head: true }, // right parotoid gland
  { id: 2, u: 0.05, v: 0.5, su: 0.02, sv: 0.07, rot: 0, head: true }, // snout
  { id: 3, u: 0.238, v: 0.575, su: 0.034, sv: 0.06, rot: 0.3 },
  { id: 4, u: 0.292, v: 0.43, su: 0.036, sv: 0.058, rot: -0.2 },
  { id: 5, u: 0.348, v: 0.585, su: 0.034, sv: 0.062, rot: 0.15 },
  { id: 6, u: 0.405, v: 0.425, su: 0.036, sv: 0.058, rot: -0.3 },
  { id: 7, u: 0.458, v: 0.57, su: 0.032, sv: 0.058, rot: 0.2 },
  { id: 8, u: 0.3, v: 0.72, su: 0.03, sv: 0.05, rot: 0.4 },
  { id: 9, u: 0.4, v: 0.285, su: 0.03, sv: 0.05, rot: -0.4 },
  { id: 10, u: 0.375, v: 0.765, su: 0.022, sv: 0.04, rot: 0 },
  { id: 11, u: 0.548, v: 0.5, su: 0.032, sv: 0.1, rot: 0 },
  { id: 12, u: 0.635, v: 0.44, su: 0.028, sv: 0.11, rot: 0.2 },
  { id: 13, u: 0.722, v: 0.56, su: 0.026, sv: 0.13, rot: -0.2 },
  { id: 14, u: 0.81, v: 0.5, su: 0.022, sv: 0.15, rot: 0 },
  { id: 15, u: 0.895, v: 0.5, su: 0.018, sv: 0.18, rot: 0 },
];
/** One shared id for the spot on each upper leg. */
export const LIMB_SPOT = 16;
/** Spots that count fire charges, from the shoulders to the tail (the camera sees the back). */
export const CHARGE_ORDER = [3, 4, 5, 6, 7, 11, 12, 13];

function hash(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

/** R: spot mask, G: spot id, B: skin mottling. */
export function spotTexture(): THREE.DataTexture {
  const W = 512;
  const H = 256;
  const data = new Uint8Array(W * H * 4);
  const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const ut = (x + 0.5) / W;
      let mask = 0;
      let id = 0;
      let best = 1e9;
      const blob = (s: SpotDef, du: number, dv: number) => {
        const c = Math.cos(s.rot);
        const sn = Math.sin(s.rot);
        const a = (du * c - dv * sn) / s.su;
        const b = (du * sn + dv * c) / s.sv;
        const d = Math.sqrt(a * a + b * b);
        const ang = Math.atan2(b, a);
        // irregular, lumpy edge like a real fire salamander blotch
        const edge = 1 + 0.16 * Math.sin(3 * ang + s.id * 1.9) + 0.09 * Math.sin(5 * ang + s.id * 4.1) + 0.05 * Math.sin(8 * ang + s.id);
        const m = smooth(edge, edge * 0.8, d);
        if (d / edge < best) {
          best = d / edge;
          id = s.id;
        }
        if (m > mask) mask = m;
      };
      if (ut <= BODY_U) {
        const u = ut / BODY_U;
        for (const s of SPOTS) {
          let dv = v - s.v;
          if (dv > 0.5) dv -= 1;
          if (dv < -0.5) dv += 1;
          blob(s, u - s.u, dv);
        }
      } else if (ut >= LIMB_U0) {
        const lp = (ut - LIMB_U0) / (1 - LIMB_U0);
        blob({ id: LIMB_SPOT, u: 0.3, v: 0.5, su: 0.2, sv: 0.2, rot: 0 }, lp - 0.3, v - 0.5);
      } else id = LIMB_SPOT;
      // fine mottling so the black skin is not a flat fill
      const n =
        0.5 +
        0.25 * Math.sin(ut * 173 + Math.sin(v * 31) * 2) * Math.sin(v * 97 + ut * 11) +
        0.25 * (hash(Math.floor(ut * 140) * 7 + Math.floor(v * 60)) - 0.5);
      const o = (y * W + x) * 4;
      data[o] = Math.round(mask * 255);
      data[o + 1] = id;
      data[o + 2] = Math.round(Math.max(0, Math.min(1, n)) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export type SkinUniforms = {
  uSpotMap: { value: THREE.Texture };
  /** Emitted light per spot, linear HDR. */
  uSpotCol: { value: THREE.Vector3[] };
  /** 0 ember-yellow skin under the spot, 1 grey ash (cracked, out). */
  uSpotAsh: { value: number[] };
  uRimWarm: { value: THREE.Color };
  uRimCool: { value: THREE.Color };
  uBellyGlow: { value: number };
  /** Light from inside the open mouth, linear HDR. */
  uMouth: { value: THREE.Vector3 };
};

export function skinUniforms(map: THREE.Texture): SkinUniforms {
  return {
    uSpotMap: { value: map },
    uSpotCol: { value: Array.from({ length: SPOT_COUNT }, () => new THREE.Vector3()) },
    uSpotAsh: { value: new Array<number>(SPOT_COUNT).fill(0) },
    uRimWarm: { value: new THREE.Color(1.0, 0.34, 0.08).multiplyScalar(0.9) },
    uRimCool: { value: new THREE.Color(0.45, 0.6, 1.0).multiplyScalar(0.35) },
    uBellyGlow: { value: 0.06 },
    uMouth: { value: new THREE.Vector3() },
  };
}

/** Wet charcoal skin. Every mesh that uses it needs an `aBody` (vec2) attribute. */
export function skinMaterial(u: SkinUniforms): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#141010'),
    roughness: 0.58,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.22,
    specularIntensity: 0.35,
    // the room's baked environment is bright; full strength turns the black skin grey
    envMapIntensity: 0.28,
  });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aBody;\nvarying vec2 vBody;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = aBody;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vBody;
uniform sampler2D uSpotMap;
uniform vec3 uSpotCol[${SPOT_COUNT}];
uniform float uSpotAsh[${SPOT_COUNT}];
uniform vec3 uRimWarm;
uniform vec3 uRimCool;
uniform float uBellyGlow;
uniform vec3 uMouth;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec4 sm = texture2D(uSpotMap, vBody);
  int sid = int(sm.g * 255.0 + 0.5);
  float m = smoothstep(0.08, 0.6, sm.r);
  diffuseColor.rgb *= 0.78 + 0.44 * sm.b;
  float belly = 1.0 - smoothstep(0.0, 0.2, min(vBody.y, 1.0 - vBody.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.075, 0.045), belly * 0.85);
  totalEmissiveRadiance += vec3(1.0, 0.32, 0.08) * uBellyGlow * belly;
  vec3 spotAlbedo = mix(vec3(0.95, 0.62, 0.16), vec3(0.3, 0.29, 0.28), uSpotAsh[sid]);
  diffuseColor.rgb = mix(diffuseColor.rgb, spotAlbedo, m);
  totalEmissiveRadiance += uSpotCol[sid] * m;
  if (vBody.x > 1.5) {
    // the inside of the mouth (marked by u = 2): dark red, glowing with the fire
    diffuseColor.rgb = vec3(0.16, 0.025, 0.02);
    totalEmissiveRadiance = uMouth;
    m = 1.0;
  }
  float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  // a thin rim only: a wide fresnel band turns the black skin grey
  float fr = pow(1.0 - facing, 5.0);
  totalEmissiveRadiance += fr * mix(uRimWarm, uRimCool, smoothstep(-0.2, 0.8, normal.y)) * (1.0 - m);
}`
      );
  };
  m.customProgramCacheKey = () => 'sal-skin-v2';
  return m;
}

/** Both eyes in one material: colour and glow per vertex (gold iris, black pupil, white glint). */
export function eyeMaterial(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aEmit;\nvarying vec3 vEmit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmit = aEmit;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEmit;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmit;');
  };
  m.customProgramCacheKey = () => 'sal-eye-v1';
  return m;
}

/** Adds constant vertex colour and glow attributes (linear) for the eye batch. */
export function eyePart(geo: THREE.BufferGeometry, color: THREE.Color, emit: THREE.Color): THREE.BufferGeometry {
  const n = geo.attributes.position!.count;
  const c = new Float32Array(n * 3);
  const e = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c.set([color.r, color.g, color.b], i * 3);
    e.set([emit.r, emit.g, emit.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('aEmit', new THREE.BufferAttribute(e, 3));
  return geo;
}

/** Both contact shadows (under the body and under the tail) in one texture for one plane. */
export function contactShadowsTexture(blobs: Array<{ x: number; y: number; rx: number; ry: number; o: number }>): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const g = c.getContext('2d')!;
  for (const b of blobs) {
    g.save();
    g.translate(b.x * c.width, b.y * c.height);
    g.scale(b.rx * c.width, b.ry * c.height);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grd.addColorStop(0, `rgba(0,0,0,${0.85 * b.o})`);
    grd.addColorStop(0.45, `rgba(0,0,0,${0.5 * b.o})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Adds a constant aBody attribute so a plain mesh can wear the skin material. */
export function plainBody(geo: THREE.BufferGeometry, uv: [number, number] = PLAIN_UV): THREE.BufferGeometry {
  const n = geo.attributes.position!.count;
  const a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    a[i * 2] = uv[0];
    a[i * 2 + 1] = uv[1];
  }
  geo.setAttribute('aBody', new THREE.BufferAttribute(a, 2));
  return geo;
}

/** Soft dark contact shadow under a body on the bench. */
export function contactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.45, 'rgba(0,0,0,0.5)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
