// What the workshop is doing before its first frame, for the loading screen (hud/Poster.tsx).
// The stages are the real ones: the order from the server, the three.js modules, the room built
// in memory, the glass shaders compiled and drawn once. Each stage owns a stretch of the gauge;
// inside it the gauge creeps toward the end of the stretch and never passes it on its own.

export type LoadStage = 'order' | 'modules' | 'build' | 'shaders' | 'ready';

export const LOAD_STAGES: ReadonlyArray<{ id: LoadStage; from: number; to: number; label: string }> = [
  { id: 'order', from: 0, to: 0.12, label: 'Reading today’s order' },
  { id: 'modules', from: 0.12, to: 0.55, label: 'Carrying in the 3D workshop' },
  { id: 'build', from: 0.55, to: 0.68, label: 'Building the room' },
  { id: 'shaders', from: 0.68, to: 0.96, label: 'Warming up the glass' },
  { id: 'ready', from: 1, to: 1, label: 'Ready' },
];

let current = 0;
let since = typeof performance !== 'undefined' ? performance.now() : 0;
const subs = new Set<() => void>();

/** Moves the loading gauge to a later stage (an earlier one is ignored). */
export function setLoadStage(id: LoadStage): void {
  const i = LOAD_STAGES.findIndex((s) => s.id === id);
  if (i <= current) return;
  current = i;
  since = performance.now();
  for (const f of subs) f();
}

export function loadStageIndex(): number {
  return current;
}

export function subscribeLoad(f: () => void): () => void {
  subs.add(f);
  return () => subs.delete(f);
}

/** Share of the work done, 0..1, at time `now` (ms). */
export function loadProgress(now: number): number {
  const s = LOAD_STAGES[current]!;
  const k = 1 - Math.exp(-Math.max(0, now - since) / 1600);
  return s.from + (s.to - s.from) * k;
}
