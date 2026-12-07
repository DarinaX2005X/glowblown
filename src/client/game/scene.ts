// three.js workshop scene. Loaded with a dynamic import from the expanded view only, so the
// inline view never downloads it. PLACEHOLDER visuals: a lathe of the live rings glowing by
// temperature; the renderer builder replaces the look, keeps the interface.

import * as THREE from 'three';
import { RING_COUNT, type SimState } from '../../shared/sim';
import { PIXEL_RATIO, type Tier } from './quality';

export type Scene = {
  render(state: SimState): void;
  setTier(tier: Tier): void;
  resize(): void;
  dispose(): void;
  readonly gl: WebGLRenderingContext | WebGL2RenderingContext;
};

const RING_SPACING = 0.004;

function glowColor(T: number, out: THREE.Color): THREE.Color {
  // Dark red at 800 K to yellow-white at 1350 K; frozen glass is dark.
  const k = Math.min(1, Math.max(0, (T - 780) / 570));
  return out.setRGB(0.15 + 0.85 * k, 0.04 + 0.6 * k * k, 0.02 + 0.3 * k * k * k);
}

export function createScene(canvas: HTMLCanvasElement, tier: Tier): Scene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: tier !== 'low', alpha: false });
  renderer.setClearColor(0x0e0b0a);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10);
  camera.position.set(0, 0.05, 0.55);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.AmbientLight(0xffffff, 0.3));

  const points = Array.from({ length: RING_COUNT }, (_, i) => new THREE.Vector2(0.02, -i * RING_SPACING));
  let geometry = new THREE.LatheGeometry(points, 48);
  const material = new THREE.MeshStandardMaterial({ color: 0x221410, emissive: 0xff7a20, roughness: 0.35 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.z = Math.PI / 2;
  mesh.position.x = (RING_COUNT * RING_SPACING) / 2;
  scene.add(mesh);
  const color = new THREE.Color();

  const setTier = (t: Tier) => renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO[t]));
  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  setTier(tier);
  resize();

  return {
    gl: renderer.getContext(),
    render(state) {
      let tMean = 0;
      for (let i = 0; i < RING_COUNT; i++) {
        const p = points[i];
        if (p) p.set(Math.max(0.001, state.r[i] ?? 0), -i * RING_SPACING);
        tMean += state.T[i] ?? 0;
      }
      geometry.dispose();
      geometry = new THREE.LatheGeometry(points, 48);
      mesh.geometry = geometry;
      mesh.rotation.x = state.angle;
      material.emissive.copy(glowColor(tMean / RING_COUNT, color));
      renderer.render(scene, camera);
    },
    setTier,
    resize,
    dispose() {
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
