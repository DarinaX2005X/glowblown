// Sal's small voice: soft chirps and trills of a lizard, made of a buzzy oscillator through a
// vowel-like filter with a breath of noise. Never words, never loud; the fire has its own roar.

import { clamp01 } from './mapping';
import type { Synth } from './synth';
import type { SalMood } from './types';

type Note = {
  /** Start pitch, Hz. */
  f: number;
  /** End pitch, Hz. */
  to: number;
  /** Start offset from the sound's beginning, seconds. */
  t: number;
  dur: number;
  /** Relative loudness. */
  amp?: number;
};

/** One note of the voice. */
function note(s: Synth, at: number, n: Note, level: number, vowel: number, wobble: number): void {
  const ctx = s.ctx;
  const start = at + n.t;
  const amp = level * (n.amp ?? 1);
  const attack = Math.min(0.012, n.dur * 0.25);
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(n.f, start);
  osc.frequency.exponentialRampToValueAtTime(n.to, start + n.dur);
  // vibrato
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 9 + s.rng() * 4;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = n.f * wobble;
  lfo.connect(lfoGain).connect(osc.frequency);
  // vowel: a bandpass that follows the pitch, so a rising chirp also "opens"
  const formant = ctx.createBiquadFilter();
  formant.type = 'bandpass';
  formant.Q.value = 2.2;
  formant.frequency.setValueAtTime(Math.min(4200, n.f * vowel), start);
  formant.frequency.exponentialRampToValueAtTime(Math.min(4200, n.to * vowel), start + n.dur);
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 4800;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(Math.max(amp, 0.0002), start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + n.dur + 0.02);
  osc.connect(formant).connect(soften).connect(g).connect(s.out);
  const end = start + n.dur + 0.06;
  osc.start(start);
  lfo.start(start);
  osc.stop(end);
  lfo.stop(end);
  osc.onended = () => g.disconnect();
  // a little breath on top of the note
  s.noiseHit({ type: 'bandpass', freq: Math.min(4000, n.to * 1.8), q: 1.2, peak: amp * 0.35, attack, decay: n.dur * 0.8, at: start, priority: 0 });
}

export function playSal(s: Synth, mood: SalMood, intensity: number, at: number): void {
  const i = 0.4 + 0.6 * clamp01(intensity);
  const v = s.vary(0.07); // each voice a little higher or lower
  const level = 0.12 * i;
  const play = (notes: Note[], vowel = 2.1, wobble = 0.012) => {
    for (const n of notes) note(s, at, { ...n, f: n.f * v, to: n.to * v }, level, vowel, wobble);
  };
  switch (mood) {
    case 'idle':
      // a tiny murmur, mostly breath
      play([{ f: 380, to: 430, t: 0, dur: 0.11, amp: 0.55 }, { f: 430, to: 360, t: 0.14, dur: 0.14, amp: 0.45 }], 1.6);
      break;
    case 'watch':
      // curious: a questioning rise, two notes
      play([{ f: 520, to: 640, t: 0, dur: 0.09 }, { f: 620, to: 900, t: 0.12, dur: 0.17 }]);
      break;
    case 'ack':
      // a nod: "mm-hm"
      play([{ f: 470, to: 500, t: 0, dur: 0.09, amp: 0.8 }, { f: 540, to: 610, t: 0.12, dur: 0.1, amp: 0.9 }], 1.9);
      break;
    case 'delighted':
      // a happy trill: five quick notes climbing
      play(
        [0, 1, 2, 3, 4].map((k) => ({ f: 700 + 90 * k, to: 880 + 110 * k, t: k * 0.085, dur: 0.075, amp: 0.8 + 0.05 * k })),
        2.4,
        0.02,
      );
      break;
    case 'worried':
      // a thin, falling whine with a shake
      play([{ f: 680, to: 430, t: 0, dur: 0.55, amp: 0.8 }], 2, 0.03);
      break;
    case 'startled':
      // a sharp squeak and a short echo of it
      play([{ f: 1500, to: 2300, t: 0, dur: 0.07, amp: 1.1 }, { f: 1300, to: 1700, t: 0.1, dur: 0.06, amp: 0.55 }], 1.7);
      break;
    case 'sad':
      // low and slow, sinking
      play([{ f: 390, to: 250, t: 0, dur: 0.75, amp: 0.65 }], 1.7, 0.02);
      break;
  }
}
