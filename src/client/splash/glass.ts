// The piece in the feed post, drawn by one small shader on raw WebGL (no three.js: the post must
// load in under a second). It is an impostor of a body of revolution: for every pixel the radius
// along the axis comes from the profile, the normal and the length of the path through the glass
// follow from it analytically. Cold glass refracts the baked workshop behind it, takes the tint
// of its sort along that path, reflects the window as a long streak and the furnace on the other
// side. Hot glass glows by the kit's heat ramp, brighter where the path through it is longer, its
// skin cooler and redder, with one sharp glint of the window. Same rules as DESIGN "The glass".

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
  float du = 1.5 / ${SAMPLES - 1}.0;
  float slope = (prof(u + du).x - prof(u - du).x) * uKr / (2.0 * du * uLen);
  float s = clamp(b / max(R, 0.001), -1.0, 1.0);
  float nz = sqrt(max(0.0, 1.0 - s * s));
  vec3 n = normalize(vec3(perp * s - uAxis * slope, nz));
  // path through the glass along the view ray, cm: outer chord minus the hollow inside
  float co = 2.0 * sqrt(max(R * R - b * b, 0.0));
  float Ri = max(R - T, 0.0);
  float ci = uSolid > 0.5 ? 0.0 : 2.0 * sqrt(max(Ri * Ri - b * b, 0.0));
  float path = (co - ci) / uKr;
  float fres = 0.04 + 0.96 * pow(1.0 - nz, 5.0);

  // ---- cold: refraction of the workshop, tint along the path, the window and the furnace reflected
  vec2 bend = n.xy * (6.0 * uDpr + path * 2.0 * uDpr);
  vec3 behind = uBgOk > 0.5 ? bg(p - bend) : vec3(0.05, 0.06, 0.08);
  vec3 absorb = pow(uTint, vec3(0.18 + path * uBody * 0.9));
  vec3 cold = behind * absorb * 0.92;
  vec3 Lw = normalize(vec3(-0.62, -0.42, 0.66));
  float streak = smoothstep(0.80, 0.96, dot(n, Lw));
  float sweep = uGlint > 0.0 ? exp(-pow((u - (uGlint * 1.4 - 0.2)) * 14.0, 2.0)) * smoothstep(0.72, 0.95, dot(n, Lw)) * sin(uGlint * 3.14159) : 0.0;
  vec3 Lf = normalize(vec3(0.75, 0.15, 0.64));
  float warm = smoothstep(0.86, 0.99, dot(n, Lf));
  vec3 env = mix(vec3(0.10, 0.11, 0.16), vec3(0.62, 0.70, 0.92), clamp(-n.y * 0.6 + 0.4, 0.0, 1.0));
  cold = mix(cold, env, fres * 0.7);
  cold += mix(uTint, vec3(0.9, 1.0, 0.97), 0.5) * pow(1.0 - nz, 3.0) * 0.7;
  // the window's light gathered by the curve and thrown out on the far side, inside the glass
  float focus = smoothstep(0.35, 0.95, dot(normalize(n.xy + vec2(0.0001)), normalize(vec2(0.55, 0.6)))) * smoothstep(0.15, 0.75, 1.0 - nz);
  cold += mix(uTint, vec3(1.0), 0.35) * focus * 0.32;
  cold += vec3(0.93, 0.96, 1.0) * streak * 0.75 + vec3(1.0) * sweep * 0.6;
  cold += vec3(1.0, 0.66, 0.42) * warm * 0.28;
  // the thick base reads deeper
  cold = mix(cold, uDeep * 0.7, smoothstep(0.93, 1.0, u) * 0.45);

  // ---- hot: light from inside, the skin cooler, a liquid surface that still reflects
  float glowK = clamp((uTemp - 480.0) / 300.0, 0.0, 1.0);
  // the core, where the path through the glass is longest, runs toward yellow-white; the skin is
  // already cooler and redder; a hollow bubble is brighter along its walls than across its middle
  float emit = 1.0 - exp(-path * 0.7);
  float tCore = uTemp + 170.0 * emit - 300.0 * pow(1.0 - nz, 1.4) + 60.0 * nz;
  vec3 hot = heat(tCore) * (0.7 + 0.7 * emit);
  // the far, hotter end of the piece glows a little brighter than the glass by the pipe
  hot *= 0.86 + 0.24 * smoothstep(0.0, 0.8, u);
  // a liquid surface still reflects: one sharp glint of the window and a thin bright rim
  hot += vec3(1.0, 0.97, 0.9) * smoothstep(0.94, 0.99, dot(n, Lw)) * 0.85;
  hot += heat(uTemp + 160.0) * pow(1.0 - nz, 5.0) * 0.45;

  // stripes of coloured glass wound on the gather: they turn with the pipe
  vec3 col = cold;
  if (uStripes > 0.5) {
    float phi = asin(s) + uSpin + u * 0.6;
    float m = smoothstep(0.55, 0.8, sin(phi * uStripes)) * nz;
    cold = mix(cold, cold * uStripeCol * 1.25 + uStripeCol * 0.08, m * 0.8);
    hot = mix(hot, hot * vec3(0.55, 0.35, 0.3), m * 0.6);
  }
  col = mix(cold, hot, glowK);
  float alpha = cover * uAlpha * (uBgOk > 0.5 || glowK > 0.0 ? 1.0 : 0.55);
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
      let rmax = 0.01;
      for (let i = 0; i < SAMPLES; i++) rmax = Math.max(rmax, s.r[i] ?? 0);
      for (let i = 0; i < SAMPLES; i++) {
        const r = Math.round(((s.r[i] ?? 0) / rmax) * 65535);
        const t = Math.round((Math.min(s.r[i] ?? 0, s.t[i] ?? 0) / rmax) * 65535);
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
