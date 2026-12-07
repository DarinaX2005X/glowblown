// The piece in the feed post, drawn by one small shader on raw WebGL (no three.js: the post must
// load in under a second). It is an impostor of a body of revolution: for every pixel the radius
// along the axis comes from the profile, the normal and the length of the path through the glass
// follow from it analytically. The same rules as the game's glass (render/glass.ts): hot glass is a
// glossy liquid that lights itself by the kit's heat ramp, brighter where the path through it is
// longer, its skin cooler and redder, a thin bright line on the silhouette; cold glass is clear,
// bends and softens the baked workshop behind it, takes the tint of its sort along the path and
// greens at the edge. Both carry the one sharp glint of the barred window and a warm one of the furnace.

import { glowColor } from '@kit/object/heat';
import { SAMPLES, type Shape } from './profile';

export type GlassLook = { tint: [number, number, number]; deep: [number, number, number]; body: number; stripes: { count: number; color: [number, number, number] } | null };

export type GlassFrame = {
  shape: Shape;
  /** Mouth of the piece (where the pipe holds it) in canvas CSS px. */
  mouth: { x: number; y: number };
  /** Unit vector from the mouth toward the free end, screen y down. */
  axis: { x: number; y: number };
  /** CSS px per cm along the axis and across it. */
  ka: number;
  kr: number;
  /** °C: 1100 is runny and bright, below 480 the glass no longer glows. */
  temp: number;
  /** 0..1 fade of the whole piece. */
  alpha: number;
  /** Turn of the pipe, radians (moves the stripes). */
  spin: number;
  /** 0..1, a window glint sweeping across cold glass. */
  glint: number;
};

/** How the backdrop maps into this canvas: post px = canvas px + origin; image px = (post px - offset) / scale. */
export type BackdropMap = { originX: number; originY: number; scale: number; offsetX: number; offsetY: number; imgW: number; imgH: number };

const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `precision highp float;
uniform sampler2D uProf; uniform sampler2D uLut; uniform sampler2D uBg;
uniform vec2 uRes; uniform vec2 uMouth; uniform vec2 uAxis;
uniform float uLen; uniform float uRScale; uniform float uKr; uniform float uKa;
uniform float uTemp; uniform float uAlpha; uniform float uSolid; uniform float uSpin; uniform float uGlint;
uniform vec3 uTint; uniform vec3 uDeep; uniform float uBody;
uniform float uStripes; uniform vec3 uStripeCol;
uniform vec4 uBgA; uniform vec2 uBgB; uniform float uBgOk; uniform float uDpr;

vec2 prof(float u){
  float x = clamp(u, 0.0, 1.0) * ${SAMPLES - 1}.0;
  float i0 = floor(x); float f = x - i0;
  vec4 a = texture2D(uProf, vec2((i0 + 0.5) / ${SAMPLES}.0, 0.5));
  vec4 b = texture2D(uProf, vec2((min(i0 + 1.0, ${SAMPLES - 1}.0) + 0.5) / ${SAMPLES}.0, 0.5));
  vec2 va = vec2(a.r * 255.0 * 256.0 + a.g * 255.0, a.b * 255.0 * 256.0 + a.a * 255.0) / 65535.0;
  vec2 vb = vec2(b.r * 255.0 * 256.0 + b.g * 255.0, b.b * 255.0 * 256.0 + b.a * 255.0) / 65535.0;
  return mix(va, vb, f) * uRScale;
}
vec3 bg(vec2 p){
  vec2 uv = (p + uBgA.xy - uBgA.zw) / uBgB;
  return texture2D(uBg, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
}
vec3 heat(float t){ return texture2D(uLut, vec2(clamp((t - 480.0) / 820.0, 0.0, 1.0), 0.5)).rgb; }
float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// A window pane reflected in the surface: the view ray reflected about the normal falls inside a
// barred rectangle around the window's direction. Screen space, y down, z toward the eye.
float pane(vec3 n, vec3 W, vec2 size){
  vec3 R = vec3(2.0 * n.z * n.x, 2.0 * n.z * n.y, 2.0 * n.z * n.z - 1.0);
  if (dot(R, W) < 0.6) return 0.0;
  vec3 wr = normalize(cross(vec3(0.0, -1.0, 0.0), W));
  vec3 wu = cross(W, wr);
  vec2 q = vec2(dot(R, wr), dot(R, wu)) / size;
  float e = 0.16;
  float inside = (1.0 - smoothstep(1.0 - e, 1.0, abs(q.x))) * (1.0 - smoothstep(1.0 - e, 1.0, abs(q.y)));
  // one mullion and one transom: a window, not a dot
  float bars = smoothstep(0.05, 0.13, abs(q.x)) * smoothstep(0.04, 0.11, abs(q.y + 0.12));
  return inside * mix(0.28, 1.0, bars);
}
// soft shoulder: cold glass keeps its values, glints and the hot core roll off instead of clipping
vec3 shoulder(vec3 c){ vec3 k = max(c - 0.78, 0.0); return min(c, vec3(0.78)) + 0.22 * (1.0 - exp(-k * 4.5)); }

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 d = p - uMouth;
  vec2 perp = vec2(-uAxis.y, uAxis.x);
  float a = dot(d, uAxis); float b = dot(d, perp);
  float u = a / uLen;
  if (u < -0.01 || u > 1.01) discard;
  vec2 rt = prof(u);
  float R = rt.x * uKr; float T = rt.y * uKr;
  float edge = R - abs(b);
  if (edge < -1.0 || R < 0.5) discard;
  float cover = clamp(edge + 0.5, 0.0, 1.0) * clamp(a + 0.5, 0.0, 1.0) * clamp(uLen - a + 0.5, 0.0, 1.0);
  // the slope of the wall over a few samples: a neck or a waist turns the surface over a finite
  // length, never in one sample (a one-sample slope cuts a double gourd in two)
  float d1 = 2.0 / ${SAMPLES - 1}.0; float d2 = 4.0 / ${SAMPLES - 1}.0;
  float sl1 = (prof(u + d1).x - prof(u - d1).x) / (2.0 * d1);
  float sl2 = (prof(u + d2).x - prof(u - d2).x) / (2.0 * d2);
  float slope = (sl1 * 0.5 + sl2 * 0.5) * uKr / uLen;
  float s = clamp(b / max(R, 0.001), -1.0, 1.0);
  float nz = sqrt(max(0.0, 1.0 - s * s));
  vec3 n = normalize(vec3(perp * s - uAxis * slope, nz));
  float cosT = clamp(n.z, 0.0, 1.0);
  // path through the glass along the view ray, cm: outer chord minus the hollow inside
  float co = 2.0 * sqrt(max(R * R - b * b, 0.0));
  float Ri = max(R - T, 0.0);
  float ci = uSolid > 0.5 ? 0.0 : 2.0 * sqrt(max(Ri * Ri - b * b, 0.0));
  float path = max(co - ci, T) / uKr;
  float phi = asin(s) + uSpin;
  float cord = vnoise(vec2(u * 7.0, phi * 1.7)) * 0.65 + vnoise(vec2(u * 19.0, phi * 4.0 + 3.0)) * 0.35;
  float F = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
  // the room in the surface: warm floor below, the cool night above
  vec3 env = mix(vec3(0.16, 0.09, 0.06), vec3(0.34, 0.42, 0.62), clamp(-n.y * 0.7 + 0.45, 0.0, 1.0));

  // ---- heat: light from inside. The core, where the path is longest, runs toward yellow-white;
  // the skin cools first, so a grazing view (the edge) is darker and redder
  float hot = smoothstep(560.0, 880.0, uTemp);
  float emitAmt = (0.6 + 0.4 * (1.0 - exp(-0.8 * path))) * (0.97 + 0.06 * cord);
  float graze = pow(1.0 - cosT, 1.4);
  float Te = uTemp - 230.0 * graze + 150.0 * (1.0 - exp(-0.4 * path)) + (cord - 0.5) * 16.0;
  float glowB = clamp((Te - 470.0) / 520.0, 0.0, 1.25);
  vec3 emitC = heat(Te) * emitAmt * (0.25 + 0.95 * glowB);
  // the far, hotter end glows a little brighter than the glass by the pipe
  emitC *= (0.88 + 0.2 * smoothstep(0.0, 0.8, u)) * smoothstep(480.0, 600.0, Te);

  // ---- what is behind, bent by the glass: the curve pulls the room in from beyond the silhouette
  // (straight lines behind it bow), more through thick glass, softened by the far wall (four taps),
  // tinted along the path, never to black
  float solidity = clamp(T / max(R, 0.001), 0.0, 1.0);
  vec2 bend = n.xy * R * (0.3 + 0.2 * solidity) + n.xy * 3.0 * uDpr;
  float bl = (1.5 + 2.5 * solidity) * uDpr;
  vec3 behind = vec3(0.05, 0.05, 0.07);
  if (uBgOk > 0.5) {
    vec2 q = p - bend;
    behind = (bg(q + vec2(bl, 0.0)) + bg(q - vec2(bl, 0.0)) + bg(q + vec2(0.0, bl)) + bg(q - vec2(0.0, bl))) * 0.25;
  }
  // a blown wall is thin: most of the light passes, tinted by the sort; the colour deepens where the
  // path is long (the edge, a thick base), never to black
  float pathA = min(path, 1.2) + 0.15 * max(path - 1.2, 0.0);
  vec3 absorb = exp(-pathA * (vec3(1.0) - uTint) * (0.35 + uBody * 2.2) * 0.55);
  // the edge darker: there the light inside the wall is mostly reflected away from the eye
  vec3 trans = behind * absorb * 1.22 * mix(1.0, 0.45, pow(1.0 - cosT, 2.5));
  // opal: milky, light scatters inside instead of passing
  float opal = smoothstep(0.45, 0.6, uBody);
  trans = mix(trans, (vec3(0.30, 0.31, 0.36) + behind * 0.5) * uTint * (0.75 + 0.35 * cosT), opal * 0.8);
  // the thick base reads deeper
  trans = mix(trans, uDeep * behind * 1.4, smoothstep(0.93, 1.0, u) * 0.35);
  float coverHot = clamp(emitAmt * hot * 1.2, 0.0, 0.96);
  vec3 col = trans * (1.0 - F) * (1.0 - coverHot) + env * F * mix(1.0, 0.6, hot) + emitC;

  // ---- the surface: one sharp window glint (it is what makes the drop wet and the cold piece
  // glass), a softer warm one from the furnace on the other side, a thin line on the silhouette
  vec3 Wn = normalize(vec3(-0.5, -0.62, 0.6));
  float glint = pane(n, Wn, vec2(0.17, 0.23));
  col += mix(vec3(0.82, 0.9, 1.0) * 1.15, vec3(1.0, 0.97, 0.92) * 1.25, hot) * glint;
  float glint2 = pane(vec3(-n.x, -n.y, n.z), Wn, vec2(0.32, 0.13));
  col += vec3(1.0, 0.6, 0.3) * glint2 * mix(0.22, 0.45, hot);
  float edgeL = pow(1.0 - cosT, 7.0);
  col += mix(env * 0.9 + vec3(0.06, 0.08, 0.08), vec3(1.0, 0.82, 0.62) * 1.1, hot) * edgeL;
  // cold: the edge is greener and lighter where the light runs inside the wall
  float band = smoothstep(0.45, 0.85, 1.0 - cosT) * (1.0 - smoothstep(0.9, 0.99, 1.0 - cosT));
  col += uTint * vec3(0.55, 1.0, 0.8) * band * 0.22 * (1.0 - hot) * (1.0 - opal);
  // the window's light gathered by the curve and thrown out low on the far side, inside the glass
  float focus = smoothstep(0.35, 0.95, dot(normalize(n.xy + vec2(0.0001)), normalize(vec2(0.55, 0.6)))) * smoothstep(0.15, 0.75, 1.0 - cosT);
  col += mix(uTint, vec3(1.0), 0.35) * focus * 0.16 * (1.0 - hot);
  // a glint that runs along the piece once it has cooled (the clink)
  if (uGlint > 0.0) col += vec3(0.8, 0.95, 1.0) * exp(-pow((u - (uGlint * 1.4 - 0.2)) * 10.0, 2.0)) * pow(1.0 - cosT, 1.5) * sin(uGlint * 3.14159) * 1.2;

  // stripes of coloured glass wound on the gather: they turn with the pipe
  if (uStripes > 0.5) {
    float m = smoothstep(0.55, 0.8, sin((phi + u * 0.6) * uStripes)) * nz;
    vec3 sc = uStripeCol * (0.12 + env * 1.2) + env * F;
    col = mix(col, mix(sc, emitC * vec3(0.7, 0.45, 0.4), hot), m * 0.8);
  }
  col = shoulder(col);
  float alpha = cover * uAlpha * (uBgOk > 0.5 || hot > 0.0 ? 1.0 : 0.6);
  gl_FragColor = vec4(col * alpha, alpha);
}`;

export type GlassRenderer = {
  draw(frame: GlassFrame): void;
  setBackdrop(img: HTMLImageElement | null, map: BackdropMap | null): void;
  setLook(look: GlassLook): void;
  resize(cssW: number, cssH: number): void;
  dispose(): void;
};

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('[splash] glass shader', gl.getShaderInfoLog(sh));
    return null;
  }
  return sh;
}

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Raw WebGL renderer of the piece, or null where WebGL is missing (the post then draws it in SVG). */
export function createGlassRenderer(canvas: HTMLCanvasElement): GlassRenderer | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = (name: string) => gl.getUniformLocation(prog, name);
  const u = {
    prof: U('uProf'), lut: U('uLut'), bg: U('uBg'), res: U('uRes'), mouth: U('uMouth'), axis: U('uAxis'), len: U('uLen'),
    rscale: U('uRScale'), kr: U('uKr'), ka: U('uKa'), temp: U('uTemp'), alpha: U('uAlpha'), solid: U('uSolid'), spin: U('uSpin'),
    glint: U('uGlint'), tint: U('uTint'), deep: U('uDeep'), body: U('uBody'), stripes: U('uStripes'), stripeCol: U('uStripeCol'),
    bgA: U('uBgA'), bgB: U('uBgB'), bgOk: U('uBgOk'), dpr: U('uDpr'),
  };

  const tex = (unit: number, w: number, filter: number) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (w > 0) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return t;
  };
  // profile: 16-bit radius and wall per sample, normalized to the largest radius of the frame
  tex(0, SAMPLES, gl.NEAREST);
  const profBytes = new Uint8Array(SAMPLES * 4);
  const smR = new Float32Array(SAMPLES);
  const smT = new Float32Array(SAMPLES);
  // heat ramp of the kit, 480..1300 °C
  tex(1, 0, gl.LINEAR);
  const lut = new Uint8Array(128 * 4);
  for (let i = 0; i < 128; i++) {
    const c = hexRgb(glowColor(480 + (i / 127) * 820) ?? '#000000');
    lut.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], i * 4);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 128, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut);
  tex(2, 0, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([12, 14, 20, 255]));
  gl.uniform1i(u.prof, 0);
  gl.uniform1i(u.lut, 1);
  gl.uniform1i(u.bg, 2);
  gl.uniform1f(u.bgOk, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let dpr = 1;
  let lost = false;
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
  };
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    resize(cssW, cssH) {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    setLook(look) {
      gl.uniform3fv(u.tint, look.tint);
      gl.uniform3fv(u.deep, look.deep);
      gl.uniform1f(u.body, look.body);
      gl.uniform1f(u.stripes, look.stripes ? look.stripes.count : 0);
      gl.uniform3fv(u.stripeCol, look.stripes ? look.stripes.color : [1, 1, 1]);
    },
    setBackdrop(img, map) {
      if (!img || !map) {
        gl.uniform1f(u.bgOk, 0);
        return;
      }
      gl.activeTexture(gl.TEXTURE2);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      } catch {
        gl.uniform1f(u.bgOk, 0);
        return;
      }
      // uv = (p_device + origin*dpr - offset*dpr) / (scale*dpr*img)
      gl.uniform4f(u.bgA, map.originX * dpr, map.originY * dpr, map.offsetX * dpr, map.offsetY * dpr);
      gl.uniform2f(u.bgB, map.scale * dpr * map.imgW, map.scale * dpr * map.imgH);
      gl.uniform1f(u.bgOk, 1);
    },
    draw(f) {
      if (lost) return;
      const s = f.shape;
      // the profile softened once along its length ([1 2 1]): a pinched waist or a neck becomes a
      // rounded turn of the wall, as blown glass is, instead of a crease in the surface
      let rmax = 0.01;
      for (let i = 0; i < SAMPLES; i++) {
        const j0 = Math.max(0, i - 1);
        const j1 = Math.min(SAMPLES - 1, i + 1);
        smR[i] = ((s.r[j0] ?? 0) + 2 * (s.r[i] ?? 0) + (s.r[j1] ?? 0)) / 4;
        smT[i] = ((s.t[j0] ?? 0) + 2 * (s.t[i] ?? 0) + (s.t[j1] ?? 0)) / 4;
        rmax = Math.max(rmax, smR[i]!);
      }
      for (let i = 0; i < SAMPLES; i++) {
        const r = Math.round(((smR[i] ?? 0) / rmax) * 65535);
        const t = Math.round((Math.min(smR[i] ?? 0, smT[i] ?? 0) / rmax) * 65535);
        profBytes[i * 4] = r >> 8;
        profBytes[i * 4 + 1] = r & 255;
        profBytes[i * 4 + 2] = t >> 8;
        profBytes[i * 4 + 3] = t & 255;
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SAMPLES, 1, gl.RGBA, gl.UNSIGNED_BYTE, profBytes);
      gl.uniform2f(u.res, canvas.width, canvas.height);
      gl.uniform2f(u.mouth, f.mouth.x * dpr, f.mouth.y * dpr);
      gl.uniform2f(u.axis, f.axis.x, f.axis.y);
      gl.uniform1f(u.len, Math.max(1, s.len * f.ka * dpr));
      gl.uniform1f(u.rscale, rmax);
      gl.uniform1f(u.kr, f.kr * dpr);
      gl.uniform1f(u.ka, f.ka * dpr);
      gl.uniform1f(u.temp, f.temp);
      gl.uniform1f(u.alpha, f.alpha);
      gl.uniform1f(u.solid, s.solid ? 1 : 0);
      gl.uniform1f(u.spin, f.spin);
      gl.uniform1f(u.glint, f.glint);
      gl.uniform1f(u.dpr, dpr);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (f.alpha > 0.001) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      // the canvas may be mounted again (React strict mode, a new layout): keep its context alive
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.deleteProgram(prog);
    },
  };
}
