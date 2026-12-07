// Workshop sound. Everything is synthesised with Web Audio (no files, no network), so it also
// works in the Reddit webview where only our own origin is reachable.
//
//   import { workshopAudio } from '../../audio';
//   workshopAudio.armOnGesture();                      // once, at start-up: the first tap unlocks
//   workshopAudio.frame({ playing: true, heat, blow, ... });   // every rendered frame
//   workshopAudio.play({ kind: 'flick', power });      // when something happens
//   workshopAudio.sal('delighted');                    // Sal's voice
//   workshopAudio.toggleMute();                        // the mute button
//
// Rules held here: no sound before a user gesture; the context is suspended while the tab is
// hidden or muted; a limiter and a soft clipper keep the output under full scale; one kind of
// sound cannot repeat faster than a person can hear it as separate; the voice count is capped.

import { Gate, MuteStore, type MuteStorage } from './gate';
import { Layers } from './layers';
import { MIN_GAP, RateGate, VoiceLimiter, clamp01, makeRng, type Rng } from './mapping';
import { playSal } from './sal';
import { NoiseTable, Synth } from './synth';
import type { AudioEvent, AudioFrame, SalMood, WorkshopAudio } from './types';
import { playEvent } from './voices';

export type { AudioEvent, AudioFrame, SalMood, WorkshopAudio } from './types';
export { IDLE_FRAME } from './types';

export type WorkshopAudioOptions = {
  /**
   * Use this context instead of creating one on the first gesture (an OfflineAudioContext in
   * tests and when rendering sound for a recording). Starts at once; no gate, no visibility.
   */
  context?: BaseAudioContext;
  storage?: MuteStorage | null;
  seed?: number;
  /**
   * Cap of sources sounding at once (default 40). An offline render schedules everything before
   * any sound ends, so a recording raises it.
   */
  maxVoices?: number;
  /** Listens to `visibilitychange` here. Default: the page's own document. */
  doc?: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> | null;
};

const FRAME_INTERVAL = 0.04;
/** Samples of noise made per slice while the page is idle (about a millisecond on a phone). */
const NOISE_SLICE = 6000;
/** Sal murmurs by himself now and then while the player plays. */
const IDLE_MURMUR_GAP: readonly [number, number] = [9, 16];

function defaultStorage(): MuteStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

type AudioContextCtor = typeof AudioContext;

function contextCtor(): AudioContextCtor | null {
  const w = globalThis as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** Timed variants for rendering into an OfflineAudioContext (tests, recordings). */
export type TimedAudio = WorkshopAudio & {
  frame(f: AudioFrame, at?: number): void;
  play(e: AudioEvent, at?: number): void;
  sal(mood: SalMood, intensity?: number, at?: number): void;
};

export function createWorkshopAudio(options: WorkshopAudioOptions = {}): TimedAudio {
  const rng: Rng = makeRng(options.seed ?? Math.floor(Math.random() * 2 ** 31));
  const mute = new MuteStore(options.context ? null : (options.storage ?? defaultStorage()));
  const doc = options.doc === undefined ? (typeof document === 'undefined' ? null : document) : options.doc;
  const rates = new RateGate();
  const voices = new VoiceLimiter(options.maxVoices ?? 40);

  let ctx: BaseAudioContext | null = null;
  let master: GainNode | null = null;
  let ambient: GainNode | null = null;
  let synth: Synth | null = null;
  let layers: Layers | null = null;
  let gate: Gate | null = null;
  let lastFrame = -1;
  let lastPlaying = false;
  let nextMurmur = 0;
  let disposed = false;
  let table: NoiseTable | null = null;
  let tableTimer: ReturnType<typeof setTimeout> | null = null;
  let building = false;
  let pending: AudioContext | null = null;
  let opened = false;
  let wanted = false;
  let onBuilt: (() => void) | null = null;

  const now = (): number => (ctx ? ctx.currentTime + 0.005 : 0);
  const live = (): boolean => ctx !== null && synth !== null && !disposed && (options.context ? true : gate !== null && gate.audible && ctx.state === 'running');

  function softClipCurve(): Float32Array<ArrayBuffer> {
    const n = 1024;
    const c = new Float32Array(n);
    const k = 1.15;
    const norm = Math.tanh(k);
    for (let i = 0; i < n; i++) c[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * k) / norm;
    return c;
  }

  function build(c: BaseAudioContext): void {
    ctx = c;
    // buses -> mix -> master (mute / hidden) -> tone -> limiter -> soft clip -> out
    const mix = c.createGain();
    mix.gain.value = 1.4;
    ambient = c.createGain();
    ambient.connect(mix);
    const fx = c.createGain();
    fx.connect(mix);
    master = c.createGain();
    master.gain.value = options.context ? 1 : 0;
    mix.connect(master);
    // the ear is spared: a little less of the very top, nothing under the rumble of a phone speaker
    const shelf = c.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 6500;
    shelf.gain.value = -4;
    const low = c.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 38;
    low.Q.value = 0.5;
    const top = c.createBiquadFilter();
    top.type = 'lowpass';
    top.frequency.value = 15000;
    top.Q.value = 0.5;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 4;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    const clip = c.createWaveShaper();
    clip.curve = softClipCurve();
    clip.oversample = '2x';
    master.connect(low).connect(shelf).connect(top).connect(limiter).connect(clip).connect(c.destination);

    synth = new Synth(c, fx, rng, voices, table ?? undefined);
    table = null;
    layers = new Layers(synth, ambient, synth.noise);
    nextMurmur = c.currentTime + 6;
  }

  /** Makes the noise in small slices, one per timer tick, so no frame and no touch pays for it. */
  function fillTable(then?: () => void): void {
    if (!table) table = new NoiseTable(rng);
    if (then) onBuilt = then;
    if (tableTimer !== null) return;
    const tick = () => {
      tableTimer = null;
      if (disposed || !table) return;
      if (!table.step(NOISE_SLICE)) {
        tableTimer = setTimeout(tick, 4);
        return;
      }
      const fn = onBuilt;
      onBuilt = null;
      fn?.();
    };
    tableTimer = setTimeout(tick, 0);
  }

  function makeContext(): AudioContext | null {
    if (pending) return pending;
    const Ctor = contextCtor();
    if (!Ctor) return null;
    try {
      pending = new Ctor({ latencyHint: 'interactive' });
    } catch {
      pending = null;
    }
    return pending;
  }

  /** Builds the graph on the waiting context once the noise is ready. */
  function buildPending(): void {
    if (disposed || ctx || !pending) return;
    build(pending);
  }

  /** What only a gesture can do: start the context with a silent sound, open the gate. */
  function open(c: AudioContext): void {
    if (opened || !master) return;
    opened = true;
    // iOS only opens audio after a sound has actually been started inside the gesture
    const silent = c.createBufferSource();
    silent.buffer = c.createBuffer(1, 1, c.sampleRate);
    silent.connect(c.destination);
    silent.start(0);
    gate = new Gate(c, master.gain, mute, undefined, doc?.hidden ?? false);
    mute.subscribe(() => gate?.apply());
    doc?.addEventListener('visibilitychange', onVisibility);
    gate.apply();
  }

  function unlock(): void {
    if (disposed) return;
    if (options.context) {
      if (!ctx) build(options.context);
      return;
    }
    wanted = true;
    const c = makeContext();
    if (!c) return;
    // resume() belongs to the gesture and is cheap; everything heavy is done by timers
    if (c.state !== 'running') void c.resume().catch(() => undefined);
    if (ctx) {
      if (opened) gate?.apply();
      else open(c);
      return;
    }
    if (!building) {
      building = true;
      fillTable(() => {
        buildPending();
        if (wanted && pending) open(pending);
      });
    }
  }

  /**
   * Called when the page is idle after start-up: the context, the noise and the graph are ready
   * before the first touch, so the touch itself only has to resume the context.
   */
  function prepare(): void {
    if (options.context || ctx || building || disposed) return;
    if (!makeContext()) return;
    building = true;
    fillTable(() => {
      buildPending();
      // a touch that came while this ran
      if (wanted && pending) open(pending);
    });
  }

  function onVisibility(): void {
    gate?.setHidden(doc?.hidden ?? false);
  }

  function armOnGesture(target: EventTarget = window): () => void {
    const events = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    const off = () => events.forEach((e) => target.removeEventListener(e, handler, true));
    const handler = () => {
      unlock();
      // iOS and some webviews need more than one gesture; stop once the context really runs
      if (ctx && ctx.state === 'running') off();
    };
    events.forEach((e) => target.addEventListener(e, handler, { capture: true, passive: true }));
    setTimeout(prepare, 1500);
    return off;
  }

  function frame(f: AudioFrame, at?: number): void {
    if (!live() || !layers || !ctx) return;
    const t = at ?? now();
    if (lastFrame >= 0 && t - lastFrame < FRAME_INTERVAL && f.playing === lastPlaying) return;
    lastFrame = t;
    lastPlaying = f.playing;
    layers.update(f, t);
    // Sal is alive between the big moments
    if (f.playing && t >= nextMurmur) {
      if (clamp01(f.blow) < 0.2 && clamp01(f.salFire) < 0.2 && clamp01(f.strain) < 0.5) {
        sal('idle', 0.5, t);
      }
      nextMurmur = t + IDLE_MURMUR_GAP[0] + rng() * (IDLE_MURMUR_GAP[1] - IDLE_MURMUR_GAP[0]);
    }
  }

  function duck(at: number, depth: number, hold: number): void {
    if (!ambient) return;
    ambient.gain.cancelScheduledValues(at);
    ambient.gain.setTargetAtTime(1 - depth, at, 0.015);
    ambient.gain.setTargetAtTime(1, at + hold, 0.25);
  }

  function play(e: AudioEvent, at?: number): void {
    if (!live() || !synth) return;
    const t = at ?? now();
    const gap = MIN_GAP[e.kind];
    if (gap !== undefined && !rates.pass(e.kind, t, gap)) return;
    playEvent(synth, e, t);
    if (e.kind === 'burst' || e.kind === 'shatter' || e.kind === 'drop' || e.kind === 'crack') duck(t, 0.55, 0.35);
  }

  function sal(mood: SalMood, intensity = 0.7, at?: number): void {
    if (!live() || !synth) return;
    const t = at ?? now();
    if (!rates.pass('sal', t, 0.35)) return;
    playSal(synth, mood, intensity, t);
  }

  return {
    unlock,
    armOnGesture,
    get running() {
      return ctx !== null && ctx.state === 'running';
    },
    // `at` is for rendering into an OfflineAudioContext, where the clock only moves while rendering
    frame,
    play,
    sal,
    get muted() {
      return mute.muted;
    },
    setMuted: (m) => mute.set(m),
    toggleMute: () => {
      mute.set(!mute.muted);
      // a small tick tells the player the sound is back, once the context runs again
      if (!mute.muted) setTimeout(() => play({ kind: 'tick' }), 150);
      return mute.muted;
    },
    subscribeMuted: mute.subscribe,
    dispose() {
      disposed = true;
      if (tableTimer !== null) clearTimeout(tableTimer);
      doc?.removeEventListener('visibilitychange', onVisibility);
      if (!options.context) void pending?.close().catch(() => undefined);
      pending = null;
      ctx = null;
    },
  };
}

/** The one instance of the game. Creates no audio until the first gesture. */
export const workshopAudio: WorkshopAudio = createWorkshopAudio();
