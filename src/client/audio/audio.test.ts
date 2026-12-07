import { describe, expect, it, vi } from 'vitest';
import { Gate, MuteStore, type GateContext, type MuteStorage } from './gate';
import { MIN_GAP, RateGate, VoiceLimiter, clamp01, layerTargets, makeRng } from './mapping';
import { IDLE_FRAME, type AudioFrame } from './types';

const playing: AudioFrame = { ...IDLE_FRAME, playing: true };

describe('layer levels', () => {
  it('keeps only the furnace bed outside play', () => {
    const t = layerTargets({ ...IDLE_FRAME, blow: 1, spin: 1, strain: 1, marver: 1, pinch: 1, heat: 1 });
    expect(t.furnaceGain).toBeGreaterThan(0);
    expect(t.breathGain).toBe(0);
    expect(t.rollGain).toBe(0);
    expect(t.songGain).toBe(0);
    expect(t.marverGain).toBe(0);
    expect(t.sizzleGain).toBe(0);
  });

  it('is silent where nothing happens and answers each cause', () => {
    const calm = layerTargets(playing);
    expect(calm.breathGain).toBe(0);
    expect(calm.fireGain).toBe(0);
    expect(calm.songGain).toBe(0);
    expect(layerTargets({ ...playing, blow: 1 }).breathGain).toBeGreaterThan(0.1);
    expect(layerTargets({ ...playing, salFire: 1 }).fireGain).toBeGreaterThan(0.2);
    expect(layerTargets({ ...playing, spin: 0.5 }).rollGain).toBeGreaterThan(0);
  });

  it('lets a thin wall sing only near bursting, louder and higher as it strains', () => {
    const at = (strain: number) => layerTargets({ ...playing, blow: 0.5, strain });
    expect(at(0.3).songGain).toBe(0);
    expect(at(0.6).songGain).toBeGreaterThan(0);
    expect(at(0.95).songGain).toBeGreaterThan(at(0.6).songGain);
    expect(at(0.95).songFreq).toBeGreaterThan(at(0.6).songFreq);
  });

  it('gets hotter and louder with the furnace and Sal, and the breath rises in pitch with the bubble', () => {
    expect(layerTargets({ ...playing, heat: 1 }).furnaceGain).toBeGreaterThan(layerTargets(playing).furnaceGain);
    expect(layerTargets({ ...playing, salFire: 1 }).crackleRate).toBeGreaterThan(layerTargets(playing).crackleRate);
    expect(layerTargets({ ...playing, blow: 0.5, growth: 1 }).breathFreq).toBeGreaterThan(layerTargets({ ...playing, blow: 0.5 }).breathFreq);
  });

  it('survives garbage: NaN, infinity and out-of-range values never reach the audio graph', () => {
    const wild: AudioFrame = { playing: true, heat: NaN, blow: Infinity, growth: -5, strain: 9, spin: -Infinity, salFire: NaN, pinch: 2, marver: -1 };
    const t = layerTargets(wild);
    for (const v of Object.values(t)) expect(Number.isFinite(v)).toBe(true);
    expect(clamp01(NaN)).toBe(0);
    expect(clamp01(3)).toBe(1);
  });

  it('keeps each layer under its own ceiling, the loud one being the fire', () => {
    const t = layerTargets({ playing: true, heat: 1, blow: 1, growth: 1, strain: 1, spin: 1, salFire: 1, pinch: 1, marver: 1 });
    const gains = [t.furnaceGain, t.breathGain, t.chestGain, t.songGain, t.rollGain, t.marverGain, t.fireHiss, t.sizzleGain];
    for (const g of gains) expect(g).toBeLessThan(0.25);
    expect(t.fireGain).toBeLessThanOrEqual(0.3);
  });
});

describe('voice limiter', () => {
  it('drops decoration first and lets important sounds go over the cap a little', () => {
    const v = new VoiceLimiter(10, 3);
    let normal = 0;
    for (let i = 0; i < 20; i++) if (v.tryAcquire(1)) normal++;
    expect(normal).toBe(10);
    expect(v.tryAcquire(0)).toBe(false);
    expect(v.tryAcquire(2)).toBe(true);
    expect(v.tryAcquire(2)).toBe(true);
    expect(v.tryAcquire(2)).toBe(true);
    expect(v.tryAcquire(2)).toBe(false);
    expect(v.count).toBe(13);
  });

  it('frees voices and never goes below zero', () => {
    const v = new VoiceLimiter(2);
    expect(v.tryAcquire(1)).toBe(true);
    v.release();
    v.release();
    expect(v.count).toBe(0);
    const decorationCap = new VoiceLimiter(10);
    let n = 0;
    while (decorationCap.tryAcquire(0)) n++;
    expect(n).toBe(7);
  });
});

describe('repeat rate', () => {
  it('lets a sound repeat only after its gap, per kind', () => {
    const r = new RateGate();
    expect(r.pass('flick', 0, MIN_GAP.flick ?? 0)).toBe(true);
    expect(r.pass('flick', 0.03, MIN_GAP.flick ?? 0)).toBe(false);
    expect(r.pass('pinch', 0.03, MIN_GAP.pinch ?? 0)).toBe(true);
    expect(r.pass('flick', 0.1, MIN_GAP.flick ?? 0)).toBe(true);
  });
});

describe('seeded variation', () => {
  it('repeats for one seed and differs between seeds', () => {
    const a = makeRng(5);
    const b = makeRng(5);
    const c = makeRng(6);
    const sa = [a(), a(), a()];
    expect(sa).toEqual([b(), b(), b()]);
    expect(sa).not.toEqual([c(), c(), c()]);
    for (const x of sa) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

function memoryStorage(initial: Record<string, string> = {}): MuteStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('mute', () => {
  it('remembers the choice and tells the listeners once per change', () => {
    const storage = memoryStorage();
    const m = new MuteStore(storage);
    const fn = vi.fn();
    const off = m.subscribe(fn);
    m.set(true);
    m.set(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(new MuteStore(storage).muted).toBe(true);
    off();
    m.set(false);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(new MuteStore(storage).muted).toBe(false);
  });

  it('works when the browser blocks storage', () => {
    const blocked: MuteStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const m = new MuteStore(blocked);
    expect(m.muted).toBe(false);
    m.set(true);
    expect(m.muted).toBe(true);
  });
});

type Spy = { calls: Array<[number, number, number]> };

function fakeContext(state: string): GateContext & Spy & { setState(s: string): void; suspended: number; resumed: number; timers: Array<() => void> } {
  const c = {
    state,
    currentTime: 1,
    calls: [] as Array<[number, number, number]>,
    suspended: 0,
    resumed: 0,
    timers: [] as Array<() => void>,
    setState(s: string) {
      c.state = s;
    },
    resume() {
      c.resumed++;
      c.state = 'running';
      return Promise.resolve();
    },
    suspend() {
      c.suspended++;
      c.state = 'suspended';
      return Promise.resolve();
    },
  };
  return c;
}

describe('gate: mute and hidden tab', () => {
  function setup(opts: { muted?: boolean; hidden?: boolean } = {}) {
    const ctx = fakeContext('running');
    const gain = { setTargetAtTime: vi.fn() };
    const mute = new MuteStore(null);
    if (opts.muted) mute.set(true);
    const gate = new Gate(ctx, gain, mute, (fn) => ctx.timers.push(fn), opts.hidden ?? false);
    return { ctx, gain, mute, gate };
  }

  it('opens the master when audible', () => {
    const { gain, gate } = setup();
    gate.apply();
    expect(gate.audible).toBe(true);
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 1, expect.any(Number));
  });

  it('closes the master and then suspends the context when muted', () => {
    const { ctx, gain, mute, gate } = setup();
    gate.apply();
    mute.set(true);
    gate.apply();
    expect(gate.audible).toBe(false);
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 1, expect.any(Number));
    expect(ctx.suspended).toBe(0);
    ctx.timers.forEach((t) => t());
    expect(ctx.suspended).toBe(1);
  });

  it('goes silent when the tab is hidden and comes back when it is shown', async () => {
    const { ctx, gain, gate } = setup();
    gate.apply();
    gate.setHidden(true);
    expect(gate.audible).toBe(false);
    ctx.timers.forEach((t) => t());
    expect(ctx.state).toBe('suspended');
    gate.setHidden(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.resumed).toBe(1);
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 1, expect.any(Number));
  });

  it('does not suspend if the tab came back before the fade ended', () => {
    const { ctx, gate } = setup();
    gate.apply();
    gate.setHidden(true);
    gate.setHidden(false);
    ctx.timers.forEach((t) => t());
    expect(ctx.suspended).toBe(0);
  });

  it('stays silent after the tab is shown if the player muted meanwhile', () => {
    const { gain, mute, gate } = setup();
    gate.apply();
    mute.set(true);
    gate.setHidden(true);
    gate.setHidden(false);
    expect(gate.audible).toBe(false);
    expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 1, expect.any(Number));
  });
});
