// Sal, the fire salamander. Temporary stand-in with the final interface; the procedural model
// replaces the body of createSal.

import * as THREE from 'three';
import type { Sal, SalContext } from './types';

export type { Sal, SalContext, SalEvent, SalGesture, SalGlass } from './types';

export function createSal(ctx: SalContext): Sal {
  const root = new THREE.Group();
  root.name = 'sal';
  const body = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), new THREE.MeshStandardMaterial({ color: 0x15100e, emissive: 0x000000 }));
  body.position.set(0, 5, 0);
  root.add(body);
  ctx.mount.add(root);
  let flaming = false;
  return {
    root,
    update() {
      root.updateMatrixWorld(true);
    },
    react() {},
    breatheFire(on = true) {
      flaming = on;
      return true;
    },
    puff() {
      return true;
    },
    get flaming() {
      return flaming;
    },
    get fireLevel() {
      return flaming ? 1 : 0;
    },
    point() {},
    setCharges() {},
    hit(raycaster) {
      return raycaster.intersectObject(root, true).length > 0;
    },
    screenCircle() {
      return { x: 0, y: 0, r: 0 };
    },
    setQuality() {},
    dispose() {
      root.removeFromParent();
      body.geometry.dispose();
      (body.material as THREE.Material).dispose();
    },
  };
}
