// Contract between Sal and the workshop. The scene (render) creates Sal, mounts it on the bench and
// calls update() every frame; the game (play) drives fire, gestures and reactions through the
// same object (scene.sal).

import type * as THREE from 'three';
import type { Outcome } from '../../../shared/sim';

/** What the scene gives Sal once. Units are centimetres. */
export type SalContext = {
  /** Point on the bench seat. Local +y up, origin on the seat surface, local -x looks at the glass, +z roughly to the camera. */
  mount: THREE.Group;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Already in the scene with intensity 0; Sal moves it to its mouth and lights it while breathing fire. */
  fireLight: THREE.PointLight;
  reducedMotion: boolean;
};

/** The glass as Sal sees it, every frame. */
export type SalGlass = {
  /** World position of the glass centre. */
  center: THREE.Vector3;
  /** Glass radius in world units (cm). */
  radius: number;
  /** Mean glass temperature, degrees C. */
  tempC: number;
  /** 0..1 how far the glass is sliding off the pipe. */
  sag: number;
  /** Pipe spin, rad/s (sign = direction). */
  spin: number;
  outcome: Outcome | null;
};

export type SalEvent =
  | 'spin' // the player set the pipe turning: a small nod
  | 'blow' // breath started: leans in
  | 'grow' // bubble growing fast: neck stretches, holds still
  | 'strain' // wall close to bursting: backs off, paws to the head
  | 'sag' // drop sliding off: head and body follow it down
  | 'stiffening' // glass going dark: looks at the glass, then at the player, spots throb
  | 'burst'
  | 'dropped'
  | 'cracked'
  | 'shattered'
  | 'intact'
  | 'perfect' // fit from 90 %
  | 'reset'; // new attempt: back to rest

/** Techniques Sal can demonstrate with a gesture. */
export type SalGesture = 'spin' | 'blow' | 'fire' | 'jacks' | 'tilt' | 'marver';

export type Sal = {
  /** Sal's whole body (for screen bounds and hit tests): a generous invisible shell is inside. */
  readonly root: THREE.Object3D;
  /** Per frame, before rendering. dt in seconds. */
  update(dt: number, glass: SalGlass): void;
  react(event: SalEvent): void;
  /**
   * Hold-to-fire. true: a short inhale, then flame at the glass while held; false: the flame dies.
   * Returns false (and Sal puffs a little smoke) when no charge is left.
   */
  breatheFire(on?: boolean): boolean;
  /** One short puff on its own (onboarding hint). Returns false without charges. */
  puff(): boolean;
  /** True while the flame actually reaches the glass: the game sets the sim heat field from it. */
  readonly flaming: boolean;
  /** 0..1 strength of the flame right now (light, sound). */
  readonly fireLevel: number;
  /** Shows a technique with a gesture until cleared with null. A world point makes Sal point at it. */
  point(target: SalGesture | THREE.Vector3 | null): void;
  /** Fire charges shown as the ember spots on the back. total 0 = unlimited (every spot burns). */
  setCharges(remaining: number, total: number): void;
  /** Ray test against the touch shell. */
  hit(raycaster: THREE.Raycaster): boolean;
  /** Circle around Sal on screen, CSS px from the canvas corner. */
  screenCircle(width: number, height: number): { x: number; y: number; r: number };
  setQuality(tier: 'high' | 'medium' | 'low'): void;
  dispose(): void;
};
