// Quality ladder for WebGL, and the governor that keeps the frame inside its budget.
//
// The cost of a frame here is mostly pixels: the room, the glass and every post pass are drawn
// once per pixel of an HDR target. A laptop screen at devicePixelRatio 1.75 is 4 million pixels,
// three times a 1080p monitor, and integrated graphics cannot fill that 60 times a second. So each
// tier has a pixel budget instead of a bare pixel ratio, and the governor scales the resolution
// within it from the measured frame (GPU timer where the browser has one, frame interval always):
// down at once when frames run late, back up slowly, and not again soon after an up-step failed.
// Effects go a tier at a time when the lowest resolution still misses, or at once when the
// script, not the pixels, is what runs late (a slow phone). A tier is never taken back (a steady
// lower tier looks better than flicker between two).
//
// What goes first (DESIGN): particles and the shimmer of hot air, then resolution.
// Glow, sag, refraction and the window highlight stay on every tier: they are what makes it glass.
//   high:   up to 2.3 Mpx at dpr <= 2, bloom 3 levels, heat shimmer, all embers and sparks
//   medium: up to 0.85 Mpx at dpr <= 1.5, bloom 2 levels, heat shimmer, fewer embers and sparks
//   low:    up to 0.45 Mpx at dpr <= 1.25, bloom 1 level, no shimmer, few sparks, no embers
// (a phone of 390×844 CSS px: medium 1.5 = 0.74 Mpx, low 1.15 = 0.44 Mpx)

export type Tier = 'high' | 'medium' | 'low';

export type TierSettings = {
  /** Highest pixel ratio this tier draws at. */
  dpr: number;
  /** Most pixels of the drawing buffer (the canvas is upscaled by the browser past that). */
  maxPixels: number;
  bloomLevels: number;
  shimmer: boolean;
  embers: boolean;
  sparkScale: number;
};

export const TIER_SETTINGS: Record<Tier, TierSettings> = {
  high: { dpr: 2, maxPixels: 2.3e6, bloomLevels: 3, shimmer: true, embers: true, sparkScale: 1 },
  medium: { dpr: 1.5, maxPixels: 0.85e6, bloomLevels: 2, shimmer: true, embers: true, sparkScale: 0.7 },
  low: { dpr: 1.25, maxPixels: 0.45e6, bloomLevels: 1, shimmer: false, embers: false, sparkScale: 0.45 },
};

/** Resolution steps the governor moves between (linear, times the tier's pixel ratio). */
export const SCALE_STEPS = [1, 0.86, 0.74, 0.64, 0.55] as const;
/** Never draw coarser than this many CSS pixels per buffer pixel squared (keeps edges readable). */
const MIN_RATIO = 0.6;

/** Pixel ratio of the drawing buffer for a canvas of w×h CSS px. */
export function pixelRatioFor(tier: Tier, scaleStep: number, w: number, h: number, deviceRatio: number): number {
  const s = TIER_SETTINGS[tier];
  const budget = Math.sqrt(s.maxPixels / Math.max(1, w * h));
  const base = Math.min(deviceRatio || 1, s.dpr, budget);
  const k = SCALE_STEPS[Math.max(0, Math.min(SCALE_STEPS.length - 1, scaleStep))]!;
  return Math.max(Math.min(MIN_RATIO, deviceRatio || 1), base * k);
}

export function initialTier(gl: WebGLRenderingContext | WebGL2RenderingContext | null): Tier {
  if (!gl) return 'low';
  const cores = navigator.hardwareConcurrency || 4;
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const small = Math.min(window.screen.width, window.screen.height) < 500;
  if (cores <= 4 || maxTex < 8192) return 'low';
  if (small || cores <= 6) return 'medium';
  return 'high';
}

export type GovernorChange = { tier: Tier; scale: number };

/** A frame that took longer than this missed a 60 Hz vsync. */
const MISS_MS = 21;
/** GPU time above which the frame is about to start missing vsync (compositor needs some too). */
const GPU_HIGH_MS = 11.5;
/** GPU time the next finer resolution step must be expected to stay under. */
const GPU_AFTER_UP_MS = 8.5;
/** Script time per frame above which the main thread, not the pixels, is what runs late. */
const CPU_HIGH_MS = 11;

/**
 * Feed it every frame: the interval, the GPU time (-1 if unknown) and the script time of the
 * frame. Returns a change of tier or resolution step, or null.
 * - Down: in a 0.5 s window over a quarter of the frames missed vsync, or the GPU time is high.
 *   A single hitch (a GC, a big upload) never costs resolution; hitches over 100 ms are not
 *   counted at all. When the script alone overruns (a slow phone), fewer pixels would not help:
 *   effects go first there.
 * - Up: 4 s in a row on time, with GPU headroom when it is known (6 s blind when not). An up-step
 *   that has to be taken back within 3 s blocks the next one for 20 s, then 40, 80…
 * The first 0.6 s after start or after any change are ignored (uploads, new targets).
 */
export function createGovernor(start: Tier) {
  let tier = start;
  let scale = 0;
  let warm = 0;
  const win: number[] = [];
  let winMs = 0;
  let gpuSum = 0;
  let gpuN = 0;
  let cpuSum = 0;
  let goodMs = 0;
  let goodGpu = 0;
  let goodGpuN = 0;
  let lastUpAt = -1e9;
  let blockUntil = 0;
  let backoff = 20000;
  let clock = 0;

  const changed = (): GovernorChange => {
    warm = 0;
    win.length = 0;
    winMs = 0;
    gpuSum = gpuN = 0;
    cpuSum = 0;
    goodMs = goodGpu = goodGpuN = 0;
    return { tier, scale };
  };

  const cheaperTier = (): GovernorChange | null => {
    if (tier === 'low') return null;
    // fewer effects, and no more pixels than now (the cheaper tier has a smaller budget, so a
    // finer step of it can be the same resolution)
    const had = SCALE_STEPS[scale]! ** 2 * TIER_SETTINGS[tier].maxPixels;
    tier = tier === 'high' ? 'medium' : 'low';
    const max = TIER_SETTINGS[tier].maxPixels;
    scale = SCALE_STEPS.findIndex((k) => k * k * max <= had * 1.01);
    if (scale < 0) scale = SCALE_STEPS.length - 1;
    return changed();
  };

  return {
    get tier() {
      return tier;
    },
    get scale() {
      return scale;
    },
    sample(frameMs: number, gpuMs = -1, cpuMs = 0): GovernorChange | null {
      clock += frameMs;
      if (warm < 600) {
        warm += frameMs;
        return null;
      }
      win.push(frameMs);
      winMs += frameMs;
      cpuSum += cpuMs;
      if (gpuMs >= 0) {
        gpuSum += gpuMs;
        gpuN++;
      }
      if (winMs < 500) return null;
      let sum = 0;
      let n = 0;
      let missed = 0;
      for (const v of win) {
        if (v > 100) continue;
        sum += v;
        n++;
        if (v > MISS_MS) missed++;
      }
      const share = n > 0 ? missed / n : 0;
      const gpu = gpuN >= 4 ? gpuSum / gpuN : -1;
      const cpu = cpuSum / Math.max(1, win.length);
      win.length = 0;
      winMs = 0;
      gpuSum = gpuN = 0;
      cpuSum = 0;

      // late, but neither our GPU work nor our script is anywhere near the budget: the machine
      // is busy with something else, and drawing less would only make it look worse
      const notOurs = gpu >= 0 && gpu < GPU_AFTER_UP_MS * 0.75 && cpu < CPU_HIGH_MS * 0.6;
      if ((share > 0.25 && !notOurs) || gpu > GPU_HIGH_MS) {
        goodMs = goodGpu = goodGpuN = 0;
        if (clock - lastUpAt < 3000) {
          blockUntil = clock + backoff;
          backoff *= 2;
        }
        const cpuBound = cpu > CPU_HIGH_MS && !(gpu > GPU_HIGH_MS);
        if (cpuBound) {
          const c = cheaperTier();
          if (c) return c;
        }
        if (scale < SCALE_STEPS.length - 1) {
          // far behind: two steps at once
          scale = Math.min(SCALE_STEPS.length - 1, scale + (share > 0.6 || gpu > 17 ? 2 : 1));
          return changed();
        }
        return cheaperTier();
      }
      if (share > 0.08) {
        goodMs = goodGpu = goodGpuN = 0;
        return null;
      }
      goodMs += n > 0 ? sum : 0;
      if (gpu >= 0) {
        goodGpu += gpu;
        goodGpuN++;
      }
      if (scale === 0 || clock < blockUntil) return null;
      const known = goodGpuN > 0;
      const needMs = known ? 4000 : 6000;
      if (goodMs < needMs) return null;
      // pixels grow with the square of the step; GPU time follows the pixels
      const grow = (SCALE_STEPS[scale - 1]! / SCALE_STEPS[scale]!) ** 2;
      const roomy = known ? (goodGpu / goodGpuN) * grow < GPU_AFTER_UP_MS : true;
      if (!roomy) {
        goodMs = goodGpu = goodGpuN = 0;
        return null;
      }
      scale--;
      lastUpAt = clock;
      return changed();
    },
  };
}
