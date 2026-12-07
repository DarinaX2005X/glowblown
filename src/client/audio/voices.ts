// The recipe of every one-shot sound. Each is built from the same few parts (noise through a
// filter, tones, glass bells) and varies in pitch, level and timing on every call, so the tenth
// swipe does not sound like the first. Levels are for the buses of engine.ts; the limiter there
// is the last word.

import { clamp01 } from './mapping';
import type { Synth } from './synth';
import type { AudioEvent } from './types';

const rand = (s: Synth, lo: number, hi: number) => lo + s.rng() * (hi - lo);

export function playEvent(s: Synth, e: AudioEvent, at: number): void {
  switch (e.kind) {
    case 'flick': {
      // A swipe turns the pipe on the bench rails: a dry click as it starts, a short rattle of
      // the rails, a soft wooden tock. A harder swipe is louder, brighter and rattles longer.
      const p = clamp01(e.power ?? 0.6);
      const k = s.softer(0.25);
      s.noiseHit({ type: 'bandpass', freq: 2300 * s.vary(0.12), q: 1.6, peak: (0.08 + 0.1 * p) * k, attack: 0.001, decay: 0.012, at });
      s.noiseHit({ type: 'bandpass', freq: 750 * s.vary(0.1), endFreq: 260, q: 0.9, peak: (0.08 + 0.14 * p) * k, attack: 0.012, decay: 0.12 + 0.2 * p, at: at + 0.004, noise: 'brown' });
      s.tone({ freq: 205 * s.vary(0.1), type: 'triangle', peak: 0.15 * k, attack: 0.002, decay: 0.05, at: at + 0.002, glideTo: 150 });
      break;
    }
    case 'ignite': {
      // Sal draws breath (a rising hush), then the flame leaves with a soft thump.
      const p = clamp01(e.power ?? 0.7);
      s.noiseHit({ type: 'lowpass', freq: 220, endFreq: 1100, q: 0.7, peak: 0.12 * p, attack: 0.16, decay: 0.06, at, noise: 'pink' });
      s.tone({ freq: 96 * s.vary(0.06), peak: 0.28 * p, attack: 0.01, decay: 0.3, at: at + 0.2, glideTo: 48, priority: 2 });
      s.noiseHit({ type: 'lowpass', freq: 900, endFreq: 350, peak: 0.2 * p, attack: 0.02, decay: 0.45, at: at + 0.2, noise: 'pink', priority: 2 });
      break;
    }
    case 'fireEnd': {
      s.noiseHit({ type: 'lowpass', freq: 700, endFreq: 200, q: 0.6, peak: 0.12, attack: 0.01, decay: 0.4, at, noise: 'pink' });
      break;
    }
    case 'pinch': {
      // Steel jaws meet hot glass: a tink and a short sizzle.
      const k = s.softer(0.2);
      s.noiseHit({ type: 'bandpass', freq: 3000 * s.vary(0.1), endFreq: 1900, q: 0.9, peak: 0.1 * k, attack: 0.004, decay: 0.26, at });
      s.bell(1900 * s.vary(0.06), at, 0.035 * k, 0.12, [[1, 1, 1], [2.76, 0.35, 0.5]]);
      s.tone({ freq: 140 * s.vary(0.08), peak: 0.08 * k, decay: 0.09, at, glideTo: 90 });
      break;
    }
    case 'marver': {
      // The glass lands on the steel table: a dull thud and a puff of steam.
      const k = s.softer(0.2);
      s.tone({ freq: 150 * s.vary(0.08), peak: 0.13 * k, attack: 0.004, decay: 0.14, at, glideTo: 95 });
      s.noiseHit({ type: 'highpass', freq: 4200, q: 0.7, peak: 0.07 * k, attack: 0.01, decay: 0.4, at });
      break;
    }
    case 'done': {
      // The piece comes off the pipe: a sharp knock of the break, then the rustle of Sal's mitts.
      const k = s.softer(0.15);
      s.noiseHit({ type: 'bandpass', freq: 3000 * s.vary(0.08), q: 2, peak: 0.12 * k, attack: 0.001, decay: 0.03, at });
      s.tone({ freq: 270 * s.vary(0.06), type: 'triangle', peak: 0.17 * k, attack: 0.003, decay: 0.12, at: at + 0.01, glideTo: 170 });
      s.bell(2100 * s.vary(0.05), at + 0.01, 0.04 * k, 0.4);
      s.noiseHit({ type: 'bandpass', freq: 1300, endFreq: 700, q: 0.8, peak: 0.07, attack: 0.05, decay: 0.3, at: at + 0.16, noise: 'pink' });
      break;
    }
    case 'quench': {
      // The glass goes cold: a long hiss that falls in pitch, then small ticks of cooling.
      const size = clamp01(e.size ?? 0.6);
      s.noiseHit({ type: 'bandpass', freq: 4600, endFreq: 1900, q: 0.7, peak: 0.065 + 0.04 * size, attack: 0.05, decay: 1.2 + 0.8 * size, at, priority: 2 });
      s.noiseHit({ type: 'lowpass', freq: 500, endFreq: 160, q: 0.6, peak: 0.1, attack: 0.03, decay: 0.7, at, noise: 'pink' });
      const ticks = 6 + Math.floor(5 * size);
      for (let i = 0; i < ticks; i++) {
        const when = at + 0.25 + i * (0.22 + 0.1 * s.rng()) * (1 + i * 0.12);
        const f = rand(s, 2900, 5600);
        s.ping(f, when, 0.02 + 0.02 * s.rng(), 0.22);
      }
      break;
    }
    case 'ring': {
      // A whole piece rings. Better made, longer and cleaner.
      const q = clamp01(e.quality ?? 0.7);
      const f = rand(s, 880, 1320);
      s.bell(f, at, 0.05 + 0.026 * q, 1.5 + 2.2 * q);
      // the near-twin partial every real bowl has, a slow beat
      s.tone({ freq: f * 1.004, peak: 0.02 + 0.013 * q, attack: 0.003, decay: 1.2 + 2 * q, at });
      s.noiseHit({ type: 'bandpass', freq: 3200, q: 2, peak: 0.03, attack: 0.001, decay: 0.02, at });
      break;
    }
    case 'place': {
      // The piece is set on the sill: a soft tock of glass on wood and a faint ring.
      s.tone({ freq: 430 * s.vary(0.06), type: 'triangle', peak: 0.12, attack: 0.002, decay: 0.07, at, glideTo: 300 });
      s.noiseHit({ type: 'bandpass', freq: 900, q: 1.2, peak: 0.08, attack: 0.002, decay: 0.06, at, noise: 'pink' });
      s.bell(rand(s, 1500, 1800), at + 0.005, 0.03, 0.7);
      break;
    }
    case 'crack': {
      // A crack runs along the wall: ticks that speed up and a thin glassy note at the end.
      const size = clamp01(e.size ?? 0.5);
      const n = 4 + Math.floor(6 * size);
      let when = at;
      for (let i = 0; i < n; i++) {
        s.noiseHit({ type: 'bandpass', freq: rand(s, 4200, 6800), q: 2, peak: 0.1 * s.softer(0.4), attack: 0.001, decay: rand(s, 0.02, 0.06), at: when, priority: 2 });
        when += rand(s, 0.018, 0.06) * (1 - 0.4 * (i / n));
      }
      s.bell(rand(s, 2000, 2600), when, 0.04 + 0.03 * size, 0.7);
      break;
    }
    case 'burst': {
      // The bubble pops: a sharp pop, a low thump and a spray of small shards.
      const size = clamp01(e.size ?? 0.6);
      s.noiseHit({ type: 'lowpass', freq: 2200, endFreq: 500, q: 0.6, peak: 0.21, attack: 0.002, decay: 0.28, at, priority: 2 });
      s.tone({ freq: 170, peak: 0.22, attack: 0.003, decay: 0.32, at, glideTo: 45, priority: 2 });
      s.noiseHit({ type: 'bandpass', freq: 3000, q: 1, peak: 0.08, attack: 0.002, decay: 0.12, at });
      const shards = 8 + Math.floor(8 * size);
      for (let i = 0; i < shards; i++) {
        s.ping(rand(s, 2600, 5200), at + 0.04 + s.rng() * s.rng() * 0.7, 0.018 + 0.03 * s.rng(), 0.18);
      }
      break;
    }
    case 'shatter': {
      s.noiseHit({ type: 'highpass', freq: 2600, q: 0.6, peak: 0.16, attack: 0.002, decay: 0.55, at, priority: 2 });
      s.noiseHit({ type: 'lowpass', freq: 1400, endFreq: 300, peak: 0.22, attack: 0.002, decay: 0.3, at, priority: 2 });
      s.tone({ freq: 110, peak: 0.24, attack: 0.003, decay: 0.28, at, glideTo: 50, priority: 2 });
      for (let i = 0; i < 18; i++) {
        s.ping(rand(s, 2300, 5800), at + 0.02 + s.rng() * s.rng() * 1.0, 0.016 + 0.035 * s.rng(), 0.2);
      }
      break;
    }
    case 'drop': {
      // The drop leaves the pipe and lands: a wet plap, a heavy spread, a hiss on the steel.
      s.tone({ freq: 150, peak: 0.24, attack: 0.004, decay: 0.2, at, glideTo: 62, priority: 2 });
      s.noiseHit({ type: 'lowpass', freq: 420, endFreq: 150, peak: 0.22, attack: 0.03, decay: 0.55, at: at + 0.01, noise: 'brown', priority: 2 });
      // the part a phone speaker can play: the wet slap and the heavy spread
      s.noiseHit({ type: 'bandpass', freq: 900 * s.vary(0.1), endFreq: 380, q: 0.8, peak: 0.2, attack: 0.006, decay: 0.3, at, noise: 'pink', priority: 2 });
      s.tone({ freq: 480 * s.vary(0.08), type: 'triangle', peak: 0.07, attack: 0.004, decay: 0.12, at, glideTo: 220, priority: 2 });
      s.noiseHit({ type: 'bandpass', freq: 3300, endFreq: 2200, q: 0.8, peak: 0.08, attack: 0.03, decay: 0.7, at: at + 0.05 });
      break;
    }
    case 'targetLit': {
      // A wall segment of the ghost catches up: a very small cold tick, higher as the form fills.
      const fill = clamp01(e.fill ?? 0.5);
      s.tone({ freq: (1150 + 700 * fill) * s.vary(0.03), peak: 0.018, attack: 0.002, decay: 0.12, at, priority: 0 });
      break;
    }
    case 'tick': {
      s.noiseHit({ type: 'bandpass', freq: 2000, q: 1.5, peak: 0.04, attack: 0.001, decay: 0.014, at, priority: 0 });
      s.tone({ freq: 330 * s.vary(0.04), type: 'triangle', peak: 0.04, attack: 0.002, decay: 0.04, at, priority: 0 });
      break;
    }
  }
}
