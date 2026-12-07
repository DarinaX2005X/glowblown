// Render passes. 1) world + the inner glass wall into an HDR target; 2) a half-size copy of it
// for refraction; 3) the outer glass and the order's ghost on top, depth-tested against the
// world; 4) bloom from what is brighter than white; 5) composite: heat shimmer above the hot
// glass, ACES tone mapping, a soft vignette and fine grain, to the screen.

import * as THREE from 'three';
import { glslNoise } from './glass';

export const LAYER_WORLD = 0;
export const LAYER_GLASS = 1;
export const LAYER_OVER = 2;

const fsVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function fsMat(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: fsVert, fragmentShader, uniforms, depthTest: false, depthWrite: false });
}

export type PipelineSettings = { dpr: number; bloomLevels: number; shimmer: boolean };

export class Pipeline {
  private readonly quad: THREE.Mesh;
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly copyMat = fsMat(`uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }`, { t: { value: null } });
  private readonly brightMat = fsMat(
    `uniform sampler2D t; uniform float uTh; varying vec2 vUv;
     void main(){ vec3 c = texture2D(t, vUv).rgb;
     // one bad pixel (inf or NaN from a too bright light) must not spread through the blur
     if (!(c.r == c.r && c.g == c.g && c.b == c.b)) c = vec3(0.0);
     c = min(c, vec3(60.0));
     float l = max(c.r, max(c.g, c.b));
     float k = smoothstep(uTh, uTh * 2.4, l); gl_FragColor = vec4(c * k, 1.0); }`,
    { t: { value: null }, uTh: { value: 1.0 } }
  );
  private readonly blurMat = fsMat(
    `uniform sampler2D t; uniform vec2 uDir; varying vec2 vUv;
     void main(){
       vec3 c = texture2D(t, vUv).rgb * 0.2270270270;
       c += texture2D(t, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
       c += texture2D(t, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
       c += texture2D(t, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
       c += texture2D(t, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
       gl_FragColor = vec4(c, 1.0);
     }`,
    { t: { value: null }, uDir: { value: new THREE.Vector2() } }
  );
  readonly composite = fsMat(
    /* glsl */ `
    uniform sampler2D tMain; uniform sampler2D tB1; uniform sampler2D tB2; uniform sampler2D tB3;
    uniform float uBloom; uniform float uExposure; uniform float uTime; uniform float uShimmer;
    uniform vec2 uHeatPos; uniform vec2 uHeatSize; uniform float uAspect; uniform float uFlash; uniform float uFade;
    varying vec2 vUv;
    ${glslNoise}
    vec3 aces(vec3 x){ const float a=2.51; const float b=0.03; const float c=2.43; const float d=0.59; const float e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0); }
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
    void main(){
      vec2 uv = vUv;
      // rising, wobbling air above the hot glass
      vec2 d = (uv - uHeatPos) / uHeatSize;
      float col = exp(-d.x * d.x * 2.2) * smoothstep(-0.5, 0.5, d.y) * exp(-max(d.y, 0.0) * 0.55);
      float m = col * uShimmer;
      if (m > 0.002) {
        vec3 p = vec3(uv.x * 34.0 * uAspect, uv.y * 20.0 - uTime * 2.2, uTime * 0.6);
        uv += m * (vec2(vnoise(p), vnoise(p + 17.3)) - 0.5) * 0.011;
      }
      vec3 c = texture2D(tMain, uv).rgb;
      if (!(c.r == c.r && c.g == c.g && c.b == c.b)) c = vec3(0.0);
      c = min(c, vec3(200.0));
      vec3 b =texture2D(tB1, uv).rgb * 0.45 + texture2D(tB2, uv).rgb * 0.7 + texture2D(tB3, uv).rgb * 0.95;
      c += b * uBloom;
      c += uFlash * vec3(1.0, 0.75, 0.5);
      c = aces(c * uExposure);
      vec2 q = vUv - 0.5;
      float vig = 1.0 - dot(q * vec2(uAspect > 1.0 ? 0.75 : 1.0, 0.9), q) * 0.75;
      c *= clamp(vig, 0.0, 1.0);
      c = toSRGB(c);
      c *= uFade;
      float g = hash31(vec3(gl_FragCoord.xy, floor(uTime * 24.0))) - 0.5;
      c += g * 0.016;
      gl_FragColor = vec4(c, 1.0);
    }`,
    {
      tMain: { value: null },
      tB1: { value: null },
      tB2: { value: null },
      tB3: { value: null },
      uBloom: { value: 0.7 },
      uExposure: { value: 1.0 },
      uTime: { value: 0 },
      uShimmer: { value: 0 },
      uHeatPos: { value: new THREE.Vector2(0.5, 0.6) },
      uHeatSize: { value: new THREE.Vector2(0.15, 0.2) },
      uAspect: { value: 1 },
      uFlash: { value: 0 },
      uFade: { value: 1 },
    }
  );

  rtMain!: THREE.WebGLRenderTarget;
  rtRefr!: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget[] = [];
  private rtT: THREE.WebGLRenderTarget[] = [];
  private staleBloom = true;
  width = 1;
  height = 1;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    public settings: PipelineSettings
  ) {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyMat);
    this.quad.frustumCulled = false;
    this.makeTargets(2, 2);
  }

  /** Called when the drawing buffer size changes. */
  setSize(pw: number, ph: number): void {
    this.width = pw;
    this.height = ph;
    this.makeTargets(pw, ph);
  }

  private makeTargets(w: number, h: number): void {
    this.rtMain?.dispose();
    this.rtRefr?.dispose();
    for (const t of this.rtB) t.dispose();
    for (const t of this.rtT) t.dispose();
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rtMain = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true });
    this.rtRefr = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), half);
    this.rtB = [];
    this.rtT = [];
    for (let i = 0; i < 3; i++) {
      const d = 4 << i;
      const bw = Math.max(1, Math.floor(w / d));
      const bh = Math.max(1, Math.floor(h / d));
      this.rtB.push(new THREE.WebGLRenderTarget(bw, bh, half));
      this.rtT.push(new THREE.WebGLRenderTarget(bw, bh, half));
    }
    this.staleBloom = true;
  }

  private pass(mat: THREE.Material, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.cam);
  }

  /** Steps 1–3. `drawOver` draws the glass layers into rtMain after the refraction copy. */
  renderScene(scene: THREE.Scene, camera: THREE.PerspectiveCamera, drawOver: () => void): void {
    const r = this.renderer;
    camera.layers.set(LAYER_WORLD);
    r.setRenderTarget(this.rtMain);
    r.setClearColor(0x07090c, 1);
    r.clear(true, true, false);
    r.render(scene, camera);
    this.copyMat.uniforms['t']!.value = this.rtMain.texture;
    this.pass(this.copyMat, this.rtRefr);
    r.setRenderTarget(this.rtMain);
    drawOver();
    camera.layers.set(LAYER_WORLD);
  }

  /** Steps 4–5. */
  finish(): void {
    const levels = this.settings.bloomLevels;
    this.brightMat.uniforms['t']!.value = this.rtMain.texture;
    this.pass(this.brightMat, this.rtB[0]!);
    for (let i = 0; i < 3; i++) {
      const b = this.rtB[i]!;
      const t = this.rtT[i]!;
      if (i > 0) {
        if (i < levels) {
          this.copyMat.uniforms['t']!.value = this.rtB[i - 1]!.texture;
          this.pass(this.copyMat, b);
        } else {
          if (this.staleBloom) {
            this.renderer.setRenderTarget(b);
            this.renderer.setClearColor(0x000000, 1);
            this.renderer.clear(true, false, false);
          }
          continue;
        }
      }
      this.blurMat.uniforms['t']!.value = b.texture;
      (this.blurMat.uniforms['uDir']!.value as THREE.Vector2).set(1 / b.width, 0);
      this.pass(this.blurMat, t);
      this.blurMat.uniforms['t']!.value = t.texture;
      (this.blurMat.uniforms['uDir']!.value as THREE.Vector2).set(0, 1 / b.height);
      this.pass(this.blurMat, b);
    }
    this.staleBloom = false;
    const u = this.composite.uniforms;
    u['tMain']!.value = this.rtMain.texture;
    u['tB1']!.value = this.rtB[0]!.texture;
    u['tB2']!.value = this.rtB[1]!.texture;
    u['tB3']!.value = this.rtB[2]!.texture;
    this.renderer.setRenderTarget(null);
    this.renderer.clear(true, true, false);
    this.pass(this.composite, null);
  }

  setBloomLevels(n: number): void {
    if (n !== this.settings.bloomLevels) this.staleBloom = true;
    this.settings.bloomLevels = n;
  }

  dispose(): void {
    this.rtMain.dispose();
    this.rtRefr.dispose();
    for (const t of this.rtB) t.dispose();
    for (const t of this.rtT) t.dispose();
    this.quad.geometry.dispose();
    this.copyMat.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.composite.dispose();
  }
}
