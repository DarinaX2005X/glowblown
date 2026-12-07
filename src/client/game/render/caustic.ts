// What a piece of glass throws on the surface under it. Hot glass lights a warm pool on the steel.
// Cold glass casts a soft shadow from the moonlight, and inside that shadow a bright, tinted
// focus of light where the curved glass gathers it like a lens: the sign of real glass on a table.

import * as THREE from 'three';

const mat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; uniform float uCold; uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;           // x along the piece, y across
        float r = length(p);
        // the focus: a bright core shifted toward the light, and a thin bright crescent at the rim
        vec2 q = p - vec2(0.15, 0.0);
        float core = exp(-(q.x * q.x * 7.0 + q.y * q.y * 16.0));
        float ring = exp(-pow((length(p * vec2(1.0, 1.25)) - 0.62) * 9.0, 2.0)) * smoothstep(-0.2, 0.6, p.x);
        float shimmer = 0.85 + 0.15 * sin(uTime * 1.3 + p.x * 6.0);
        vec3 light = uTint * (core * 1.6 + ring * 0.9) * shimmer;
        gl_FragColor = vec4(light * uCold * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
      }`,
    uniforms: { uTint: { value: new THREE.Color(0.8, 0.95, 0.9) }, uCold: { value: 0 }, uTime: { value: 0 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

const shadowMat = () =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uA; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float s = (1.0 - smoothstep(0.35, 1.0, r)) * uA;
        gl_FragColor = vec4(0.0, 0.0, 0.0, s);
      }`,
    uniforms: { uA: { value: 0 } },
    transparent: true,
    depthWrite: false,
  });

export class Caustic {
  readonly group = new THREE.Group();
  private readonly light: THREE.Mesh;
  private readonly shadow: THREE.Mesh;
  private readonly lightMat = mat();
  private readonly shadowMat = shadowMat();

  constructor() {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(g, this.shadowMat);
    this.light = new THREE.Mesh(g, this.lightMat);
    this.shadow.renderOrder = 1;
    this.light.renderOrder = 2;
    this.shadow.frustumCulled = false;
    this.light.frustumCulled = false;
    this.group.add(this.shadow, this.light);
    this.group.visible = false;
  }

  /**
   * Lays the caustic on a surface at `at` (world, on the surface), stretched along `along`
   * (horizontal direction of the piece), sized by the piece. cold 0..1.
   */
  set(at: THREE.Vector3, along: THREE.Vector3, length: number, width: number, cold: number, tint: THREE.Color, time: number): void {
    this.group.visible = cold > 0.01;
    if (!this.group.visible) return;
    this.group.position.copy(at);
    this.group.rotation.set(0, Math.atan2(-along.z, along.x), 0);
    this.shadow.scale.set(length * 1.25, 1, width * 1.6);
    this.light.scale.set(length * 0.9, 1, width * 1.05);
    this.light.position.y = 0.03;
    this.shadow.position.y = 0.02;
    this.shadowMat.uniforms['uA']!.value = 0.45 * cold;
    this.lightMat.uniforms['uCold']!.value = cold * 0.55;
    (this.lightMat.uniforms['uTint']!.value as THREE.Color).copy(tint);
    this.lightMat.uniforms['uTime']!.value = time;
  }

  dispose(): void {
    this.light.geometry.dispose();
    this.lightMat.dispose();
    this.shadowMat.dispose();
  }
}
