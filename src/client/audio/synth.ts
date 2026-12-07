// Building blocks for one-shot sounds: a burst of filtered noise, a tone, a bell with partials.
// Each call makes a few short-lived nodes that free themselves when the sound ends.

import { VoiceLimiter, type Rng } from './mapping';

export type NoiseKind = 'white' | 'pink' | 'brown';

export type NoiseHit = {
  type: BiquadFilterType;
  freq: number;
  /** Filter sweeps to this frequency over the whole sound. */
  endFreq?: number;
  q?: number;
  peak: number;
  attack?: number;
  decay: number;
  at: number;
  noise?: NoiseKind;
  priority?: 0 | 1 | 2;
};

export type Tone = {
  freq: number;
  type?: OscillatorType;
  peak: number;
  attack?: number;
  decay: number;
  at: number;
  /** Pitch glides to this frequency over the whole sound. */
  glideTo?: number;
  /** Vibrato in Hz and depth as a fraction of the pitch. */
  vibrato?: [number, number];
  priority?: 0 | 1 | 2;
};

export type NoiseBuffers = Record<NoiseKind, AudioBuffer>;

const FLOOR = 0.0001;

/** Seconds of each noise loop. Two is plenty: every use starts at a random offset and filters it. */
export const NOISE_SECONDS = 2;
const NOISE_RATE = 44100;

/**
 * The three noise loops as plain arrays. They can be filled in small pieces before the first
 * touch (the cost never lands in a frame or in the gesture) and are copied into a context's
 * buffers later. They are made at 44.1 kHz; a context at another rate resamples a noise loop
 * without anyone hearing the difference.
 */
export class NoiseTable {
  readonly white = new Float32Array(NOISE_RATE * NOISE_SECONDS);
  readonly pink = new Float32Array(NOISE_RATE * NOISE_SECONDS);
  readonly brown = new Float32Array(NOISE_RATE * NOISE_SECONDS);
  private pos = 0;
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private b3 = 0;
  private b4 = 0;
  private b5 = 0;
  private b6 = 0;
  private last = 0;
  private sealed = false;

  constructor(private readonly rng: Rng) {}

  get done(): boolean {
    return this.sealed;
  }

  /** Fills up to `count` more samples of each loop. Returns true when the table is complete. */
  step(count: number): boolean {
    if (this.sealed) return true;
    const len = this.white.length;
    const end = Math.min(len, this.pos + count);
    const rng = this.rng;
    const w = this.white;
    const p = this.pink;
    const b = this.brown;
    let { b0, b1, b2, b3, b4, b5, b6, last } = this;
    for (let i = this.pos; i < end; i++) {
      const x = rng() * 2 - 1;
      w[i] = x;
      // Paul Kellet's pink filter
      b0 = 0.99886 * b0 + x * 0.0555179;
      b1 = 0.99332 * b1 + x * 0.0750759;
      b2 = 0.969 * b2 + x * 0.153852;
      b3 = 0.8665 * b3 + x * 0.3104856;
      b4 = 0.55 * b4 + x * 0.5329522;
      b5 = -0.7616 * b5 - x * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
      b6 = x * 0.115926;
      last = (last + 0.02 * x) / 1.02;
      b[i] = last * 3.5;
    }
    this.b0 = b0; this.b1 = b1; this.b2 = b2; this.b3 = b3; this.b4 = b4; this.b5 = b5; this.b6 = b6; this.last = last;
    this.pos = end;
    if (end < len) return false;
    // Make the loops seamless: blend the last 0.05 s into the first.
    const fade = Math.floor(NOISE_RATE * 0.05);
    for (const d of [w, p, b]) {
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        d[len - fade + i] = (d[len - fade + i] ?? 0) * (1 - k) + (d[i] ?? 0) * k;
      }
    }
    this.sealed = true;
    return true;
  }

  /** The loops as buffers of this context. */
  toBuffers(ctx: BaseAudioContext): NoiseBuffers {
    this.step(Infinity);
    const make = (data: Float32Array): AudioBuffer => {
      const buf = ctx.createBuffer(1, data.length, NOISE_RATE);
      buf.getChannelData(0).set(data);
      return buf;
    };
    return { white: make(this.white), pink: make(this.pink), brown: make(this.brown) };
  }
}

export function makeNoiseBuffers(ctx: BaseAudioContext, rng: Rng): NoiseBuffers {
  return new NoiseTable(rng).toBuffers(ctx);
}

export class Synth {
  readonly noise: NoiseBuffers;

  constructor(
    readonly ctx: BaseAudioContext,
    /** Where one-shots go. */
    readonly out: AudioNode,
    readonly rng: Rng,
    private readonly voices: VoiceLimiter,
    table?: NoiseTable,
  ) {
    this.noise = (table ?? new NoiseTable(rng)).toBuffers(ctx);
  }

  /** A random factor 1 +- spread. */
  vary(spread: number): number {
    return 1 + (this.rng() * 2 - 1) * spread;
  }

  /** A level factor between 1 - spread and 1. */
  softer(spread: number): number {
    return 1 - this.rng() * spread;
  }

  private envelope(g: GainNode, at: number, peak: number, attack: number, decay: number): number {
    const top = Math.max(peak, FLOOR * 2);
    g.gain.setValueAtTime(FLOOR, at);
    g.gain.exponentialRampToValueAtTime(top, at + attack);
    g.gain.exponentialRampToValueAtTime(FLOOR, at + attack + decay);
    return at + attack + decay;
  }

  noiseHit(o: NoiseHit): void {
    if (o.peak <= 0 || !this.voices.tryAcquire(o.priority ?? 1)) return;
    const ctx = this.ctx;
    const attack = o.attack ?? 0.004;
    const s = ctx.createBufferSource();
    s.buffer = this.noise[o.noise ?? 'white'];
    s.playbackRate.value = this.vary(0.08);
    const f = ctx.createBiquadFilter();
    f.type = o.type;
    f.Q.value = o.q ?? 0.8;
    f.frequency.setValueAtTime(o.freq, o.at);
    if (o.endFreq) f.frequency.exponentialRampToValueAtTime(o.endFreq, o.at + attack + o.decay);
    const g = ctx.createGain();
    const end = this.envelope(g, o.at, o.peak, attack, o.decay);
    s.connect(f).connect(g).connect(this.out);
    s.onended = () => {
      this.voices.release();
      g.disconnect();
    };
    s.start(o.at, this.rng() * (NOISE_SECONDS - 0.5));
    s.stop(end + 0.03);
  }

  tone(o: Tone): void {
    if (o.peak <= 0 || !this.voices.tryAcquire(o.priority ?? 1)) return;
    const ctx = this.ctx;
    const attack = o.attack ?? 0.003;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, o.at);
    if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(o.glideTo, o.at + attack + o.decay);
    const g = ctx.createGain();
    const end = this.envelope(g, o.at, o.peak, attack, o.decay);
    if (o.vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = o.vibrato[0];
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = o.freq * o.vibrato[1];
      lfo.connect(lfoGain).connect(osc.frequency);
      lfo.start(o.at);
      lfo.stop(end + 0.03);
    }
    osc.connect(g).connect(this.out);
    osc.onended = () => {
      this.voices.release();
      g.disconnect();
    };
    osc.start(o.at);
    osc.stop(end + 0.03);
  }

  /** A small glass ping (a shard, a cooling tick): one tone with a faint overtone. Cheap, decoration. */
  ping(freq: number, at: number, peak: number, life: number): void {
    this.tone({ freq, peak, decay: life, at, attack: 0.002, priority: 0 });
    this.tone({ freq: freq * 2.76, peak: peak * 0.3, decay: life * 0.5, at, attack: 0.002, priority: 0 });
  }

  /** A glass bell: inharmonic partials, each fading at its own speed. */
  bell(freq: number, at: number, peak: number, life: number, partials = BELL_PARTIALS): void {
    for (const [ratio, amp, decay] of partials) {
      this.tone({ freq: freq * ratio, peak: peak * amp, decay: life * decay, at, attack: 0.002, priority: 1 });
    }
  }
}

/** ratio, level, relative life; the ratios of a thin glass bowl are slightly stretched. */
export const BELL_PARTIALS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 1, 1],
  [2.32, 0.5, 0.65],
  [4.25, 0.26, 0.4],
  [6.63, 0.12, 0.25],
  [9.38, 0.06, 0.15],
];
