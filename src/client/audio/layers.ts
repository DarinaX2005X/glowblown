// The sounds that last as long as the cause does: the furnace bed, the breath, the song of a thin
// wall, the pipe rolling on the rails, the steel table, Sal's fire, the sizzle of the jaws.
// All of them run from the start at zero level and follow `layerTargets()` smoothly.

import { clamp01, layerTargets, type Rng } from './mapping';
import { NOISE_SECONDS, type NoiseBuffers, type Synth } from './synth';
import type { AudioFrame } from './types';

type Loop = { src: AudioBufferSourceNode };

function loopOf(ctx: BaseAudioContext, buf: AudioBuffer, rng: Rng): Loop {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.start(0, rng() * buf.duration);
  return { src };
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function gain(ctx: BaseAudioContext, value = 0): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.start();
  return o;
}

/** Dry ticks at random moments, made once: the fire's crackle then costs a gain value, not nodes. */
function crackleBuffer(ctx: BaseAudioContext, rng: Rng): AudioBuffer {
  const rate = 44100;
  const buf = ctx.createBuffer(1, rate * NOISE_SECONDS, rate);
  const d = buf.getChannelData(0);
  const ticks = Math.floor(38 * NOISE_SECONDS);
  for (let n = 0; n < ticks; n++) {
    const at = Math.floor(rng() * (d.length - 2400));
    const len = Math.floor(rate * (0.006 + 0.02 * rng()));
    const amp = (0.012 + 0.03 * rng()) * 1.6;
    for (let i = 0; i < len; i++) d[at + i] = (d[at + i] ?? 0) + (rng() * 2 - 1) * amp * Math.exp((-5 * i) / len);
  }
  // seamless loop: nothing sounds across the seam because ticks stop short of the end
  return buf;
}

export class Layers {
  private furnaceF: BiquadFilterNode;
  private furnaceG: GainNode;
  private breathF: BiquadFilterNode;
  private breathG: GainNode;
  private chestG: GainNode;
  private songA: OscillatorNode;
  private songB: OscillatorNode;
  private songF: BiquadFilterNode;
  private songG: GainNode;
  private rollG: GainNode;
  private rollF: BiquadFilterNode;
  private bumpLfo: OscillatorNode;
  private marverG: GainNode;
  private fireF: BiquadFilterNode;
  private fireG: GainNode;
  private hissG: GainNode;
  private sizzleG: GainNode;
  private crackG: GainNode;
  private sent = new Map<AudioParam, number>();
  private lastAt = -1;
  private crackleDebt = 0;
  private fireWas = 0;

  constructor(
    private readonly s: Synth,
    bed: AudioNode,
    noise: NoiseBuffers,
  ) {
    const ctx = s.ctx;
    const rng = s.rng;

    // furnace: a low rumble, two hums that beat slowly, and a slow breathing of the filter
    this.furnaceF = filter(ctx, 'lowpass', 220, 0.6);
    this.furnaceG = gain(ctx);
    loopOf(ctx, noise.brown, rng).src.connect(this.furnaceF).connect(this.furnaceG).connect(bed);
    const hum = gain(ctx, 0.12);
    hum.connect(this.furnaceG);
    osc(ctx, 'sine', 52).connect(hum);
    osc(ctx, 'sine', 52.8).connect(hum);
    // a phone speaker has nothing under 150 Hz, so the bed also has a body that it can play
    const body = gain(ctx, 0.5);
    body.connect(this.furnaceG);
    loopOf(ctx, noise.pink, rng).src.connect(filter(ctx, 'bandpass', 360, 0.6)).connect(body);
    osc(ctx, 'triangle', 104.6).connect(gain(ctx, 0.05)).connect(this.furnaceG);
    const breathe = osc(ctx, 'sine', 0.13);
    const breatheDepth = gain(ctx, 40);
    breathe.connect(breatheDepth).connect(this.furnaceF.frequency);

    // breath: the hush of air plus a chest thump under it
    this.breathF = filter(ctx, 'bandpass', 900, 0.7);
    this.breathG = gain(ctx);
    loopOf(ctx, noise.pink, rng).src.connect(this.breathF).connect(filter(ctx, 'lowpass', 5200, 0.5)).connect(this.breathG).connect(bed);
    this.chestG = gain(ctx);
    loopOf(ctx, noise.brown, rng).src.connect(filter(ctx, 'lowpass', 260, 0.5)).connect(this.chestG).connect(bed);

    // the song of a thin wall: two close, wavering notes
    this.songA = osc(ctx, 'triangle', 1500);
    this.songB = osc(ctx, 'triangle', 1511);
    this.songF = filter(ctx, 'lowpass', 3600, 0.5);
    this.songG = gain(ctx);
    const vib = osc(ctx, 'sine', 5.4);
    const vibDepth = gain(ctx, 18);
    vib.connect(vibDepth);
    vibDepth.connect(this.songA.frequency);
    vibDepth.connect(this.songB.frequency);
    this.songA.connect(this.songF);
    this.songB.connect(this.songF);
    this.songF.connect(this.songG).connect(bed);

    // pipe on the rails: rumble with a bump for every notch passing the bench arm
    this.rollF = filter(ctx, 'bandpass', 140, 1.5);
    this.rollG = gain(ctx);
    const bump = gain(ctx, 0.7);
    this.bumpLfo = osc(ctx, 'sine', 3);
    const bumpDepth = gain(ctx, 0.3);
    this.bumpLfo.connect(bumpDepth).connect(bump.gain);
    loopOf(ctx, noise.brown, rng).src.connect(this.rollF).connect(this.rollG).connect(bump).connect(bed);
    const rattle = gain(ctx, 0.12);
    loopOf(ctx, noise.white, rng).src.connect(filter(ctx, 'bandpass', 1900, 1.2)).connect(rattle).connect(this.rollG);

    // steel table: bright, short-grained roll
    this.marverG = gain(ctx);
    loopOf(ctx, noise.pink, rng).src.connect(filter(ctx, 'bandpass', 2600, 1.4)).connect(this.marverG).connect(bed);

    // Sal's fire: a roaring body that flutters, and a hiss on top
    this.fireF = filter(ctx, 'lowpass', 600, 0.7);
    this.fireG = gain(ctx);
    const flutter = gain(ctx, 0.78);
    const fl1 = osc(ctx, 'sine', 11);
    const fl2 = osc(ctx, 'sine', 17.3);
    const flDepth = gain(ctx, 0.14);
    fl1.connect(flDepth);
    fl2.connect(flDepth);
    flDepth.connect(flutter.gain);
    loopOf(ctx, noise.pink, rng).src.connect(this.fireF).connect(flutter).connect(this.fireG).connect(bed);
    this.hissG = gain(ctx);
    loopOf(ctx, noise.white, rng).src.connect(filter(ctx, 'bandpass', 2800, 0.5)).connect(this.hissG).connect(bed);

    // the fire's crackle: a ready-made loop of ticks
    this.crackG = gain(ctx);
    const crack = ctx.createBufferSource();
    crack.buffer = crackleBuffer(ctx, rng);
    crack.loop = true;
    crack.start(0, rng() * NOISE_SECONDS);
    crack.connect(filter(ctx, 'bandpass', 3000, 0.9)).connect(this.crackG).connect(bed);

    // jaws on hot glass
    this.sizzleG = gain(ctx);
    loopOf(ctx, noise.white, rng).src.connect(filter(ctx, 'bandpass', 3200, 0.7)).connect(filter(ctx, 'lowpass', 6500, 0.5)).connect(this.sizzleG).connect(bed);
  }

  update(f: AudioFrame, at: number): void {
    const t = layerTargets(f);
    const dt = this.lastAt < 0 ? 0 : Math.min(0.25, Math.max(0, at - this.lastAt));
    this.lastAt = at;
    const set = (p: AudioParam, v: number, tc: number) => {
      // a value that did not move needs no new automation event
      if (this.sent.get(p) === v) return;
      this.sent.set(p, v);
      p.setTargetAtTime(v, at, tc);
    };

    set(this.furnaceG.gain, t.furnaceGain, 0.12);
    set(this.furnaceF.frequency, t.furnaceCutoff, 0.15);
    set(this.breathG.gain, t.breathGain, t.breathGain > 0.01 ? 0.04 : 0.09);
    set(this.breathF.frequency, t.breathFreq, 0.06);
    set(this.chestG.gain, t.chestGain, 0.06);
    set(this.songG.gain, t.songGain, 0.08);
    set(this.songA.frequency, t.songFreq, 0.06);
    set(this.songB.frequency, t.songFreq * 1.0073, 0.06);
    set(this.rollG.gain, t.rollGain, 0.04);
    set(this.rollF.frequency, t.rollFreq, 0.08);
    set(this.bumpLfo.frequency, t.bumpRate, 0.1);
    set(this.marverG.gain, t.marverGain, 0.05);
    // the flame arrives fast and dies slower
    set(this.fireG.gain, t.fireGain, t.fireGain > this.fireWas ? 0.05 : 0.22);
    this.fireWas = t.fireGain;
    set(this.fireF.frequency, t.fireCutoff, 0.1);
    set(this.hissG.gain, t.fireHiss, 0.1);
    set(this.sizzleG.gain, t.sizzleGain, 0.04);

    // crackles: the fire's are a loop; the furnace's few ticks are made one by one
    set(this.crackG.gain, t.crackleBed * (0.5 + 0.8 * clamp01(f.salFire)), 0.05);
    this.crackleDebt += (t.crackleRate - 38 * t.crackleBed) * dt;
    let guard = 0;
    while (this.crackleDebt >= 1 && guard++ < 3) {
      this.crackleDebt -= 1;
      const s = this.s;
      s.noiseHit({
        type: 'bandpass',
        freq: 1400 + s.rng() * 3200,
        q: 1.5,
        peak: (0.012 + 0.03 * s.rng()) * (0.5 + 0.8 * clamp01(f.salFire)),
        attack: 0.001,
        decay: 0.006 + 0.02 * s.rng(),
        at: at + s.rng() * 0.03,
        priority: 0,
      });
    }
    if (this.crackleDebt > 3) this.crackleDebt = 0;
  }
}
