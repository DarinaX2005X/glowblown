// Quality ladder for WebGL. The renderer reads the tier and turns effects on or off; the
// governor steps down when frames are slow and never steps back up within a session
// (flicker between tiers looks worse than a steady lower tier).
// What goes first (DESIGN): particles and the shimmer of hot air, then resolution.
// Glow, sag, refraction and the window highlight stay on every tier: they are what makes it glass.
//   high:   dpr <= 2, bloom 3 levels, heat shimmer, all embers and sparks
//   medium: dpr <= 1.5, bloom 2 levels, heat shimmer, fewer embers and sparks
//   low:    dpr <= 1, bloom 1 level, no shimmer, few sparks, no embers

export type Tier = 'high' | 'medium' | 'low';

export type TierSettings = {
  dpr: number;
  bloomLevels: number;
  shimmer: boolean;
  embers: boolean;
  sparkScale: number;
};

export const TIER_SETTINGS: Record<Tier, TierSettings> = {
  high: { dpr: 2, bloomLevels: 3, shimmer: true, embers: true, sparkScale: 1 },
  medium: { dpr: 1.5, bloomLevels: 2, shimmer: true, embers: true, sparkScale: 0.7 },
  low: { dpr: 1, bloomLevels: 1, shimmer: false, embers: false, sparkScale: 0.45 },
};

export const PIXEL_RATIO: Record<Tier, number> = {
  high: TIER_SETTINGS.high.dpr,
  medium: TIER_SETTINGS.medium.dpr,
  low: TIER_SETTINGS.low.dpr,
};

export function initialTier(gl: WebGLRenderingContext | WebGL2RenderingContext | null): Tier {
  if (!gl) return 'low';
  const cores = navigator.hardwareConcurrency || 4;
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const small = Math.min(window.screen.width, window.screen.height) < 500;
  if (cores <= 4 || maxTex < 8192) return 'low';
  if (small || cores <= 6) return 'medium';
  return 'high';
}

/**
 * Feed it frame times; it returns a lower tier when the average stays above budget for ~1.5 s.
 * Mean, not median: with vsync frames alternate between 16.7 and 33 ms and the median lies.
 * The first half second after start (shader compile, first uploads) is ignored.
 */
export function createGovernor(start: Tier, budgetMs = 19.5) {
  let tier = start;
  let sum = 0;
  let count = 0;
  let warm = 0;
  return {
    get tier() {
      return tier;
    },
    sample(frameMs: number): Tier | null {
      if (warm < 500) {
        warm += frameMs;
        return null;
      }
      sum += frameMs;
      count++;
      if (sum < 1500) return null;
      const avg = sum / count;
      sum = 0;
      count = 0;
      if (avg <= budgetMs || tier === 'low') return null;
      tier = tier === 'high' ? 'medium' : 'low';
      warm = 0;
      return tier;
    },
  };
}
