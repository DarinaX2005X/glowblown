// Contract of the shared glass simulation. Client (live play) and server (replay of the
// gesture log) run the same code. Everything here is plain data: no DOM, no clocks, no randomness
// outside the seeded generator. See PLAN.md "Общие контракты".

import type { DayKey } from '../day';

/** Bump when the physics, scoring or log format changes: old logs stop being comparable. */
export const SIM_VERSION = 1;

/** Fixed simulation step. Render frames never change the physics. */
export const TICK_HZ = 60;

/** Rings along the pipe axis; ring 0 sits at the pipe, the last ring is the far end. */
export const RING_COUNT = 64;

/** Hard cap of one attempt (4 minutes). The server rejects longer logs. */
export const MAX_TICKS = TICK_HZ * 240;

/** Hard cap of control changes in one log. */
export const MAX_EVENTS = 4000;

export type ShapeId =
  | 'sphere'
  | 'bowl'
  | 'flask'
  | 'longneck'
  | 'gourd'
  | 'cylinder'
  | 'plate'
  | 'goblet';

export type GlassId = 'soft' | 'hard';

/**
 * The sim's only input: quantized controls. A log records each change as a triple
 * (tick, field index, value); a control keeps its value until the next change.
 * Same field list and ranges as the prototype (probe/gaffer/src/sim/runner.ts).
 */
export const FIELDS = ['blow', 'tilt', 'roll', 'jacks', 'marver', 'furnace', 'done', 'flick'] as const;
export type Field = (typeof FIELDS)[number];

/** Inclusive integer range of each field. */
export const FIELD_RANGE: Record<Field, readonly [number, number]> = {
  blow: [0, 255], // breath pressure
  tilt: [-100, 100], // pipe tilt, + is tip down
  roll: [0, 1], // roll held
  jacks: [-1, 600], // -1 off, else jaws position in mm from the pipe
  marver: [0, 1],
  furnace: [0, 1],
  done: [0, 1], // the gaffer breaks the piece off; annealing decides intact/cracked
  flick: [0, 255], // one-tick spin impulse (summed if several in one tick)
};

export const FIELD_INDEX = {
  blow: 0,
  tilt: 1,
  roll: 2,
  jacks: 3,
  marver: 4,
  furnace: 5,
  done: 6,
  flick: 7,
} as const satisfies Record<Field, number>;

export type GestureLog = {
  /** SIM_VERSION the log was recorded with. */
  v: number;
  /** Order day the log was played against. Seed and glass come from that order, never from the client. */
  day: DayKey;
  /** Flat triples: tick, field index, value. Ticks non-decreasing; a change applies before its tick is stepped. */
  ev: number[];
  /** Ticks stepped by the client (finish or abandon). */
  endTick: number;
};

/**
 * Quantized silhouette: outer radius and wall thickness per ring, 0..255 each.
 * Radius unit: 1/255 of PROFILE_MAX_RADIUS; thickness unit: 1/255 of PROFILE_MAX_WALL.
 * Fits post data (64 + 64 bytes, base64 172 chars).
 */
export type QuantProfile = {
  r: number[];
  h: number[];
};

export const PROFILE_MAX_RADIUS = 0.12; // metres
export const PROFILE_MAX_WALL = 0.012; // metres

export type Condition =
  | { kind: 'maxReheats'; n: number }
  | { kind: 'maxWall'; pm: number }
  | { kind: 'mustStand' }
  | { kind: 'maxTime'; ticks: number };

export type Order = {
  v: number;
  day: DayKey;
  dayNumber: number;
  seed: number;
  shape: ShapeId;
  glass: GlassId;
  /** 1 (Monday sphere) .. 5 (weekend two-technique pieces). */
  difficulty: number;
  /** Human title, e.g. "Long-neck flask". */
  title: string;
  target: QuantProfile;
  conditions: Condition[];
  /** Master's reference: replay(order, master) reproduces par exactly. */
  par: { score: number; timeTicks: number; reheats: number; matchPm: number };
  master: GestureLog;
};

export type Outcome = 'intact' | 'cracked' | 'shattered' | 'dropped' | 'burst' | 'unfinished';

export type ReplayResult = {
  v: number;
  outcome: Outcome;
  /** Silhouette match with the order, permille. */
  matchPm: number;
  /** Wall evenness, permille. */
  wallPm: number;
  timeTicks: number;
  reheats: number;
  /** One flag per order condition, same order. */
  conditions: boolean[];
  /** 0..3: survived annealing, match >= 900, all conditions met. */
  stars: number;
  /** Leaderboard score, integer, higher is better. */
  score: number;
  profile: QuantProfile;
  /** FNV-1a of the final state bits; equal hashes mean bit-identical replays. */
  hash: string;
};

export class GestureLogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GestureLogError';
  }
}
