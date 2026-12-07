// Pure rules of the workshop sound: how a frame of the game becomes levels of the continuous
// layers, how many voices may sound at once, how often one kind of sound may repeat. No audio
// objects here, so it is all checked by unit tests.

import type { AudioEventKind, AudioFrame } from './types';

export function clamp01(x: number): number {
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0;
}

/** Small seeded generator for variation (pitch, level, timing). Never used by the simulation. */
export type Rng = () => number;

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Levels and frequencies of the continuous layers, all already in their final units. */
export type LayerTargets = {
  furnaceGain: number;
  furnaceCutoff: number;
  breathGain: number;
  breathFreq: number;
  chestGain: number;
  songGain: number;
  songFreq: number;
  rollGain: number;
  rollFreq: number;
  bumpRate: number;
  marverGain: number;
  fireGain: number;
  fireCutoff: number;
  fireHiss: number;
  sizzleGain: number;
  /** Furnace and fire crackles per second. */
  crackleRate: number;
  /** Level of the looped crackle of Sal's fire (0..1), which needs no nodes per tick. */
  crackleBed: number;
};

export function layerTargets(f: AudioFrame): LayerTargets {
  const heat = clamp01(f.heat);
  const blow = clamp01(f.blow);
  const growth = clamp01(f.growth);
  const strain = clamp01(f.strain);
  const spin = clamp01(f.spin);
  const fire = clamp01(f.salFire);
  const pinch = clamp01(f.pinch);
  const marver = clamp01(f.marver);
  // Outside play only the furnace bed is left.
  const on = f.playing ? 1 : 0;

  const singing = strain > 0.3 ? (strain - 0.3) / 0.7 : 0;
  return {
    furnaceGain: (f.playing ? 0.04 : 0.028) + 0.032 * heat * on + 0.05 * fire,
    furnaceCutoff: 180 + 230 * heat + 220 * fire,
    breathGain: 0.2 * Math.pow(blow, 1.15) * on,
    breathFreq: 650 + 700 * blow + 450 * growth,
    chestGain: 0.13 * blow * on,
    songGain: 0.03 * singing * singing * (blow > 0.05 ? 1 : 0.45) * on,
    songFreq: 820 + 2300 * strain - 350 * growth,
    rollGain: 0.17 * Math.pow(spin, 0.8) * on,
    rollFreq: 120 + 90 * spin,
    bumpRate: 2 + 11 * spin,
    marverGain: 0.16 * marver * (0.4 + 0.6 * spin) * on,
    fireGain: 0.3 * fire,
    fireCutoff: 380 + 1500 * fire,
    fireHiss: 0.05 * fire,
    sizzleGain: 0.07 * pinch * (0.3 + 0.7 * heat) * on,
    crackleRate: (0.4 + 3 * heat) * on + 38 * fire,
    crackleBed: fire,
  };
}

/**
 * Caps how many sources sound at once. A busy moment (shattering glass) must not eat the voices
 * of the next gesture, so important sounds may go over the cap a little and cheap ones are dropped.
 */
export class VoiceLimiter {
  private active = 0;
  constructor(
    private readonly max: number,
    private readonly overflow = 8,
  ) {}

  /** priority 0 = decoration, 1 = normal, 2 = must be heard. */
  tryAcquire(priority: 0 | 1 | 2): boolean {
    const cap = priority === 2 ? this.max + this.overflow : priority === 1 ? this.max : Math.floor(this.max * 0.7);
    if (this.active >= cap) return false;
    this.active++;
    return true;
  }

  release(): void {
    if (this.active > 0) this.active--;
  }

  get count(): number {
    return this.active;
  }
}

/** Shortest gap between two sounds of one kind, seconds. A kind not listed has no gap. */
export const MIN_GAP: Partial<Record<AudioEventKind, number>> = {
  flick: 0.07,
  pinch: 0.15,
  marver: 0.2,
  targetLit: 0.18,
  tick: 0.05,
  crack: 0.08,
  ignite: 0.4,
  fireEnd: 0.3,
  drop: 0.4,
  burst: 0.5,
  shatter: 0.8,
  done: 0.8,
  quench: 1,
  ring: 1,
  place: 0.5,
};

export class RateGate {
  private last = new Map<string, number>();
  /** True and remembers the time when `key` may sound at `now`. */
  pass(key: string, now: number, gap: number): boolean {
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < gap) return false;
    this.last.set(key, now);
    return true;
  }
}
