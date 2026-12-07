// The camera has one rule: its angle never changes while you work. It looks at the piece from
// three quarters, above the pipe and to the side of its tip, so the body of revolution reads as a
// volume. Only its distance follows the size of the piece (the larger of the order's vessel and
// the glass itself), through a critically damped spring without overshoot. Tilting, firing and
// rolling never move it. The one exception is the walk to the windowsill after Finish.

import * as THREE from 'three';

export type Shot = {
  /** Azimuth from +Z toward +X (toward the tip of the pipe), radians. */
  yaw: number;
  /** Elevation above the pipe axis, radians. */
  pitch: number;
  /** Vertical field of view, degrees. */
  fov: number;
  /** Where the subject's centre sits on screen, NDC (-1..1, y up). */
  at: THREE.Vector2;
  /** Half-size of the screen box the subject must fill, NDC. */
  box: THREE.Vector2;
};

/**
 * Phones and other tall frames: the piece large in the upper half, the bottom third free for the
 * thumb. The yaw is small enough that a body of revolution shows its profile (the order is drawn in
 * profile too) and never turns its tip to the camera like a disc, large enough to read as volume.
 */
export function shotFor(aspect: number): Shot {
  if (aspect < 0.8) {
    return {
      yaw: THREE.MathUtils.degToRad(17),
      pitch: THREE.MathUtils.degToRad(19),
      fov: 40,
      at: new THREE.Vector2(-0.04, 0.3),
      box: new THREE.Vector2(0.9, 0.4),
    };
  }
  if (aspect < 1.25) {
    return {
      yaw: THREE.MathUtils.degToRad(17),
      pitch: THREE.MathUtils.degToRad(19),
      fov: 36,
      at: new THREE.Vector2(-0.06, 0.22),
      box: new THREE.Vector2(0.66, 0.52),
    };
  }
  return {
    yaw: THREE.MathUtils.degToRad(17),
    pitch: THREE.MathUtils.degToRad(17),
    fov: 32,
    at: new THREE.Vector2(-0.12, 0.12),
    box: new THREE.Vector2(0.5, 0.58),
  };
}

const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

/** Orientation of a camera looking along (yaw, pitch). */
export function orientation(yaw: number, pitch: number, out = new THREE.Quaternion()): THREE.Quaternion {
  const e = new THREE.Euler(-pitch, yaw, 0, 'YXZ');
  return out.setFromEuler(e);
}

/**
 * Places a camera of fixed orientation so the box of points fills the screen box of the shot.
 * Returns the camera position. Binary search on distance along the ray through shot.at.
 */
export function solveFraming(
  cam: THREE.PerspectiveCamera,
  shot: Shot,
  center: THREE.Vector3,
  corners: THREE.Vector3[],
  out = new THREE.Vector3()
): THREE.Vector3 {
  orientation(shot.yaw, shot.pitch, tmpQ);
  cam.quaternion.copy(tmpQ);
  cam.fov = shot.fov;
  cam.updateProjectionMatrix();
  const tanV = Math.tan(THREE.MathUtils.degToRad(shot.fov) / 2);
  const tanH = tanV * cam.aspect;
  // ray through the screen point where the centre must sit
  const dir = new THREE.Vector3(shot.at.x * tanH, shot.at.y * tanV, -1).normalize().applyQuaternion(tmpQ);
  const inv = tmpQ.clone().invert();
  let lo = 1;
  let hi = 3000;
  for (let it = 0; it < 30; it++) {
    const d = (lo + hi) / 2;
    cam.position.copy(center).addScaledVector(dir, -d);
    let fits = true;
    for (const c of corners) {
      // into camera space and onto the screen by hand: no near/far planes to break monotonicity
      tmpV.copy(c).sub(cam.position).applyQuaternion(inv);
      const depth = -tmpV.z;
      if (depth < 1) {
        fits = false;
        break;
      }
      const x = tmpV.x / depth / tanH;
      const y = tmpV.y / depth / tanV;
      if (Math.abs(x - shot.at.x) > shot.box.x || Math.abs(y - shot.at.y) > shot.box.y) {
        fits = false;
        break;
      }
    }
    if (fits) hi = d;
    else lo = d;
  }
  return out.copy(center).addScaledVector(dir, -hi);
}

/** Critically damped spring toward a moving goal: no overshoot, settles in about `settle` seconds. */
export class Spring3 {
  readonly x = new THREE.Vector3();
  readonly v = new THREE.Vector3();
  constructor(public settle = 0.8) {}
  snap(p: THREE.Vector3): void {
    this.x.copy(p);
    this.v.set(0, 0, 0);
  }
  step(goal: THREE.Vector3, dt: number): THREE.Vector3 {
    const w = 4.6 / this.settle; // ~1% left after `settle` seconds
    const h = Math.min(dt, 0.05);
    // semi-implicit critically damped integration
    const ax = w * w * (goal.x - this.x.x) - 2 * w * this.v.x;
    const ay = w * w * (goal.y - this.x.y) - 2 * w * this.v.y;
    const az = w * w * (goal.z - this.x.z) - 2 * w * this.v.z;
    this.v.x += ax * h;
    this.v.y += ay * h;
    this.v.z += az * h;
    this.x.addScaledVector(this.v, h);
    return this.x;
  }
}

/** Ease for heavy things that flow (DESIGN --ease-flow). */
export function easeFlow(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  // cubic-bezier(0.45, 0, 0.15, 1) approximated by a smootherstep with a slow start
  return x * x * x * (x * (x * 6 - 15) + 10);
}
