// Contract of the shared glass simulation. Client (live play) and server (replay of the
// gesture log) run the same code. Everything here is plain data: no DOM, no clocks, no randomness
// outside the seeded generator. See PLAN.md "Общие контракты" and "Симуляция".
//
// Units inside the simulation and in everything it hands out: centimetres, seconds, degrees
// Celsius, radians. The pipe end sits at z = 0 and the piece grows along +z (away from the pipe).

import type { DayKey } from '../day';

/** Bump when the physics, scoring or log format changes after launch: old logs stop being comparable. */
export const SIM_VERSION = 1;

/** Fixed simulation step. Render frames never change the physics. */
export const TICK_HZ = 60;

/**
 * Rings of the piece: nodes of the meridian curve from the pipe (ring 0, radius = pipe) to the far
 * tip on the axis (last ring, radius 0). Between two rings is a band of glass with a fixed volume.
 * 64 rather than the prototype's 56: long necks and twisted stripes need the resolution and the
 * replay budget allows it (see sim.test.ts "server replay budget").
 */
export const RING_COUNT = 64;
export const BAND_COUNT = RING_COUNT - 1;

/** Samples of a quantized profile (along the axis, pipe end first). */
export const PROFILE_SAMPLES = 64;

/** Radius of the blowpipe end, cm. Ring 0 always has this radius. */
export const PIPE_RADIUS = 1;

/** Hard cap of one attempt (4 minutes). The server rejects longer logs. */
export const MAX_TICKS = TICK_HZ * 240;

/** Hard cap of control changes in one log. */
export const MAX_EVENTS = 4000;

// ---------------------------------------------------------------------------------------------
// Input: quantized controls. The sim sees only these integers; the log records every change.
// ---------------------------------------------------------------------------------------------

/**
 * One-hand controls (critique.md §2.3). A log records each change as a triple
 * (tick, field index, value); a control keeps its value until the next change.
 *
 * - blow: breath strength while the finger is held in the breath zone (client sends 255 on press,
 *   0 on release). The sim ramps the actual breath with the time it has been held: a tap is a small
 *   puff, a hold reaches full force in 0.7 s. Pressure follows in ~0.14 s and decays in ~0.3 s.
 * - tilt: pipe tilt while a vertical swipe is held, + is tip down (gravity draws a neck), − is tip up
 *   (settles the piece). The sim turns the pipe towards it at a limited rate; send 0 on release and
 *   the pipe comes back level.
 * - roll: 1 keeps the pipe turning at a steady speed (desktop key held). Optional on touch.
 * - jacks: −1 off, else the jaws close at this axial position, mm from the pipe end. Holding a
 *   finger still on the glass sets it; dragging along the glass moves it (draws a neck).
 * - marver: 1 while the piece rolls on the steel table (cylinder, chills the skin).
 * - fire: 1 while the player holds Sal: Sal breathes fire on the drop. The glass does not move.
 *   Each press is one reheat. Sal's fire has fuel (SimView.fuel) that drains while firing and
 *   comes back slowly; colder than SHOCK_T glass cracks in the flame (not on forgiving orders).
 * - done: 1 breaks the piece off the pipe; annealing decides intact / cracked / shattered.
 * - flick: one-tick spin impulse from a swipe across the glass, sign is the direction
 *   (+ turns the top of the piece away from the camera). Several flicks in one tick are summed.
 *   The spin keeps going by inertia for 6–9 s.
 */
export const FIELDS = ['blow', 'tilt', 'roll', 'jacks', 'marver', 'fire', 'done', 'flick'] as const;
export type Field = (typeof FIELDS)[number];

/** Inclusive integer range of each field. */
export const FIELD_RANGE: Record<Field, readonly [number, number]> = {
  blow: [0, 255],
  tilt: [-100, 100],
  roll: [0, 1],
  jacks: [-1, 600],
  marver: [0, 1],
  fire: [0, 1],
  done: [0, 1],
  flick: [-255, 255],
};

export const FIELD_INDEX = {
  blow: 0,
  tilt: 1,
  roll: 2,
  jacks: 3,
  marver: 4,
  fire: 5,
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

// ---------------------------------------------------------------------------------------------
// Glass, colour, shapes, techniques
// ---------------------------------------------------------------------------------------------

/**
 * Sorts of glass. Physics differs (see GLASS_INFO.line):
 * clear = soft working glass; hard = sets sooner; cobalt = cools and darkens fast;
 * ruby = gold ruby, clear until Sal's fire strikes it red; opal = milky, glows less, holds its shape.
 */
export type GlassId = 'clear' | 'hard' | 'cobalt' | 'ruby' | 'opal';

/** Colour keys for render and 2D. Values live in the kit (`GLASS` in kit/src/object/profiles.ts). */
export type ColorKey = 'clear' | 'sea' | 'cobalt' | 'amber' | 'ruby' | 'smoke' | 'opal';

export const GLASS_INFO: Record<GlassId, { name: string; line: string; color: ColorKey }> = {
  clear: { name: 'Clear', line: 'Soft and forgiving', color: 'clear' },
  hard: { name: 'Hard', line: 'Sets sooner', color: 'sea' },
  cobalt: { name: 'Cobalt', line: 'Cools fast', color: 'cobalt' },
  ruby: { name: 'Gold ruby', line: 'Turns red in the fire', color: 'ruby' },
  opal: { name: 'Opal', line: 'Holds its shape', color: 'opal' },
};

/** Coloured cane stripes laid on the gather. Spinning while the glass is drawn twists them. */
export type Stripes = { count: number; color: ColorKey };

/** A thin layer of coloured glass over the body. Where the piece is blown thinner it reads lighter. */
export type Casing = { color: ColorKey; frac: number };

export type ShapeId =
  | 'sphere'
  | 'ornament'
  | 'flask'
  | 'longneck'
  | 'teardrop'
  | 'icicle'
  | 'gourd'
  | 'bowl'
  | 'lantern'
  | 'bell'
  | 'cylinder'
  | 'plate'
  | 'free';

/** Techniques shown as signs on the order ticket, in the order the master uses them. */
export type Technique = 'breath' | 'spin' | 'fire' | 'jacks' | 'tilt' | 'marver';

/** What the day is about (critique.md §4.1). */
export type Theme =
  | 'breath' // Monday
  | 'fire' // Tuesday
  | 'jacks' // Wednesday
  | 'gravity' // Thursday
  | 'spin' // Friday
  | 'master' // Saturday
  | 'commission' // Sunday
  | 'apprentice' // first piece of a new player
  | 'free'; // free blow, no target

export type OrderKind = 'daily' | 'apprentice' | 'commission' | 'free';

// ---------------------------------------------------------------------------------------------
// Profiles and orders
// ---------------------------------------------------------------------------------------------

/**
 * Quantized silhouette sampled along the axis, PROFILE_SAMPLES values 0..255 each:
 * sample k sits at z = len * k / (PROFILE_SAMPLES − 1);
 * len in 1/255 of PROFILE_MAX_LENGTH, r in 1/255 of PROFILE_MAX_RADIUS (outer radius),
 * h in 1/255 of PROFILE_MAX_WALL (wall thickness at that point).
 * Post data: 1 + 64 + 64 bytes, base64 172 chars.
 */
export type QuantProfile = {
  len: number;
  r: number[];
  h: number[];
};

export const PROFILE_MAX_LENGTH = 48; // cm
export const PROFILE_MAX_RADIUS = 12; // cm
export const PROFILE_MAX_WALL = 2; // cm

/** Customer's whims: conditions on top of the shape. Text for the ticket: conditionText(). */
export type Condition =
  | { kind: 'maxReheats'; n: number } // n = 0 reads "No reheating"
  | { kind: 'maxTime'; ticks: number }
  | { kind: 'maxWall'; mm10: number } // mean body wall under mm10 / 10 mm
  | { kind: 'minTwist'; turns: number } // stripes twisted at least this many full turns
  | { kind: 'maxBreaths'; n: number } // n = 1 reads "One breath"
  | { kind: 'minStrike'; pm: number }; // ruby struck at least this deep (permille)

export type Par = { score: number; timeTicks: number; reheats: number; matchPm: number };

export type Order = {
  v: number;
  kind: OrderKind;
  day: DayKey;
  dayNumber: number;
  seed: number;
  theme: Theme;
  shape: ShapeId;
  glass: GlassId;
  /** Coloured stripes on the gather, or none. */
  stripes: Stripes | null;
  /** Coloured casing over the body, or none. */
  casing: Casing | null;
  /** Apprentice: bursts later, no thermal shock, cracks only under much more stress. */
  forgiving: boolean;
  /** 1 (Monday, apprentice) .. 5 (Saturday). */
  difficulty: number;
  /** Human title, e.g. "Long-neck flask". */
  title: string;
  /** December ornament week (9–16 Dec): titles and colours are festive. */
  festive: boolean;
  /** Technique signs for the ticket, in order of use. */
  techniques: Technique[];
  target: QuantProfile;
  conditions: Condition[];
  /** Master's reference: replay(order, master) reproduces par exactly. */
  par: Par;
  master: GestureLog;
  /** Commission: the player whose piece became the order ("Order by u/name"). */
  author: string | null;
};

export type Outcome = 'intact' | 'cracked' | 'shattered' | 'dropped' | 'burst' | 'unfinished';

export type ReplayResult = {
  v: number;
  outcome: Outcome;
  /** Silhouette match with the order, permille. */
  matchPm: number;
  /** Share of glass with a good wall (1.4–5.5 mm), permille. */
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

// ---------------------------------------------------------------------------------------------
// Output for render, Sal, audio and HUD (live play)
// ---------------------------------------------------------------------------------------------

/** Heat words for the HUD, degrees C (DESIGN "Накал стекла"); the sim's own thresholds. */
export const HEAT = {
  /** Above: runny, sags fast. */
  runny: 1050,
  /** Above: workable. Glass hardly moves below ~850. */
  workable: 850,
  /** Above: stiffening (reheat soon). Below: set. */
  stiff: 700,
  /** Whole piece below this: it is set and the attempt ends by itself. */
  set: 600,
  /** Glass colder than this cracks in Sal's flame (thermal shock). */
  shock: 640,
} as const;

/** Discrete things that happened during the ticks since the last drain (Session.drain()). */
export type SimEventType =
  | 'flick' // value: impulse (signed rad/s)
  | 'breathOn'
  | 'breathOff'
  | 'fireOn'
  | 'fireOff'
  | 'fuelOut' // Sal ran out of fire
  | 'jacksOn' // ring: where the jaws bite
  | 'jacksOff'
  | 'marverOn'
  | 'marverOff'
  | 'sing' // the thinnest wall started to sing (close to bursting); ring
  | 'stiff' // the hottest glass dropped below HEAT.stiff
  | 'burst' // ring: where it burst
  | 'drop' // ring: where it tore (0 = the whole gather fell off)
  | 'shock' // ring: where the flame cracked cold glass
  | 'set' // too cold: the attempt ends by itself (annealing follows in the same tick)
  | 'done'; // annealed: value = stress, ring = worst ring; see view.outcome

export type SimEvent = { type: SimEventType; tick: number; ring: number; value: number };

/**
 * Everything render, Sal, audio and the HUD need, refreshed by Session.view() (same object every
 * call, arrays reused: copy what you keep). Per-ring arrays have RING_COUNT entries, ring 0 at the
 * pipe, the last ring on the axis at the far tip.
 *
 * Geometry is in the GLASS frame (it turns with `angle` around the pipe axis): rotate the mesh by
 * `angle` about the axis, tilt the pipe by `tilt`. A ring is a circle of radius r[i] at axial z[i],
 * its centre pushed off the axis by (sagX[i], sagY[i]) (sag, glass frame; world down at angle 0 is −y).
 * The inner surface is the outer one moved inwards by h[i] along the normal.
 */
export type SimView = {
  tick: number;
  /** Axial position, cm from the pipe end. */
  z: Float64Array;
  /** Outer radius, cm. */
  r: Float64Array;
  /** Wall thickness, cm. */
  h: Float64Array;
  /** Temperature, °C (glow colour by the kit heat curve). */
  T: Float64Array;
  /** Sag offset of the ring centre, cm, glass frame. */
  sagX: Float64Array;
  sagY: Float64Array;
  /** Stripe phase at the ring, radians: stripe k sits at angle 2πk/count + twist[i] (glass frame). */
  twist: Float64Array;
  /** Gold ruby strike 0..1 (0 clear, 1 deep red); 0 for other glass. */
  strike: Float64Array;
  /** Outer casing layer thickness, cm (0 without casing). */
  caseH: Float64Array;
  /** Pipe rotation, radians, and its speed (signed rad/s). */
  angle: number;
  omega: number;
  /** Actual pipe tilt, radians, + tip down. */
  tilt: number;
  /** Bubble pressure 0..1 (mouthpiece ring). */
  pressure: number;
  /** Breath being blown 0..1 (after the hold ramp). */
  breath: number;
  /** Sal's flame on the glass 0..1 (0 when off or out of fuel). */
  fire: number;
  /** Sal's fuel 0..1 (glowing spots). */
  fuel: number;
  reheats: number;
  breaths: number;
  jacks: { on: boolean; z: number; r: number };
  marver: { on: boolean; r: number };
  /** Hottest and coolest glass of the body, °C. */
  maxT: number;
  minT: number;
  /** 0..1 how close the thinnest wall is to bursting while there is pressure (1 = bursts). */
  thin: number;
  /** 0..1 how close the sag is to tearing the gather off. */
  sag: number;
  /** Fastest wall growth this tick, cm/s; sag speed, cm/s; tool contact 0..n (sizzle). */
  growth: number;
  sagSpeed: number;
  contact: number;
  /** Length of the piece, cm, and its widest radius. */
  length: number;
  maxR: number;
  /** Set when the attempt ended (then failAt is the ring where it failed or cracked worst). */
  outcome: Outcome | null;
  failAt: number;
  /** Annealing stress (after done), cracked above 1.3, shattered above 2.3. */
  stress: number;
};

/** Live comparison with the order for the HUD fill bar and the glowing ghost. */
export type LiveFit = {
  /**
   * 0..1000: overlap of the piece's solid with the order's (intersection over union). A fresh
   * gather sits around 300–500; it rises as the piece takes the shape and falls when overblown.
   */
  fillPm: number;
  /** 0..1000: glass outside the order's solid (overblown or drawn too long), share of its volume. */
  overPm: number;
  /** 0..1000: the same match the result will use. */
  matchPm: number;
  /** Per target sample (PROFILE_SAMPLES) 0..255: 255 where the piece wall reached the target wall. */
  reached: Uint8Array;
};
