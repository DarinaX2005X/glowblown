// Quality ladder for WebGL. The renderer reads the tier and turns effects on or off; the
// governor steps down when frames are slow and never steps back up within a session
// (flicker between tiers looks worse than a steady lower tier).
//   high:   full resolution (dpr <= 2), heat haze, refraction, sparks, shadows
//   medium: dpr <= 1.5, no heat haze, simple refraction, fewer sparks
//   low:    dpr 1, no haze, no refraction (fresnel only), no shadows, sparks off

export type Tier = 'high' | 'medium' | 'low';

export const PIXEL_RATIO: Record<Tier, number> = { high: 2, medium: 1.5, low: 1 };

export function initialTier(gl: WebGLRenderingContext | WebGL2RenderingContext | null): Tier {
  if (!gl) return 'low';
  const cores = navigator.hardwareConcurrency || 4;
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const small = Math.min(window.screen.width, window.screen.height) < 500;
  if (cores <= 4 || maxTex < 8192) return 'low';
  if (small || cores <= 6) return 'medium';
  return 'high';
}

/** Feed it frame times; it returns a lower tier when the average stays above budget for ~2 s. */
export function createGovernor(start: Tier, budgetMs = 24) {
  let tier = start;
  let sum = 0;
  let count = 0;
  return {
    get tier() {
      return tier;
    },
    sample(frameMs: number): Tier | null {
      sum += frameMs;
      count++;
      if (sum < 2000) return null;
      const avg = sum / count;
      sum = 0;
      count = 0;
      if (avg <= budgetMs || tier === 'low') return null;
      tier = tier === 'high' ? 'medium' : 'low';
      return tier;
    },
  };
}
