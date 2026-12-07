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

export function makeNoiseBuffers(ctx: BaseAudioContext, rng: Rng): NoiseBuffers {
  const len = Math.floor(ctx.sampleRate * 3);
  const white = ctx.createBuffer(1, len, ctx.sampleRate);
  const pink = ctx.createBuffer(1, len, ctx.sampleRate);
  const brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const w = white.getChannelData(0);
  const p = pink.getChannelData(0);
  const b = brown.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  let last = 0;
  for (let i = 0; i < len; i++) {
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
  // Make the loops seamless: blend the last 0.05 s into the first.
  const fade = Math.floor(ctx.sampleRate * 0.05);
  for (const d of [w, p, b]) {
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      d[len - fade + i] = (d[len - fade + i] ?? 0) * (1 - k) + (d[i] ?? 0) * k;
    }
  }
  return { white, pink, brown };
}

export class Synth {
  readonly noise: NoiseBuffers;

  constructor(
    readonly ctx: BaseAudioContext,
    /** Where one-shots go. */
    readonly out: AudioNode,
    readonly rng: Rng,
    private readonly voices: VoiceLimiter,
  ) {
    this.noise = makeNoiseBuffers(ctx, rng);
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
    s.start(o.at, this.rng() * 2);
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
