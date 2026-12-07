// Signs of the day's techniques on the order ticket. Same family as kit/src/ui/icons.ts (24 grid,
// 1.75 stroke, round caps and joins); the kit has only the flame, the rest are drawn here until the
// design lead moves them into the kit.

import type { Technique } from '../input/controls';
import { icon } from './kit';

const wrap = (d: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const MARKS: Record<Technique, () => string> = {
  // a bubble blown on the pipe end, hollow inside
  breath: () => wrap('<path d="M2.5 12h5.5"/><circle cx="14.5" cy="12" r="6.5"/><path d="M11.5 12a3 3 0 0 1 3-3"/>'),
  // the pipe axis with a turn wrapped around it
  spin: () => wrap('<path d="M2.5 12h19"/><path d="M9.5 6.8c-3 .9-3 9.5 0 10.4"/><path d="M14.5 17.2c3-.9 3-9.5 0-10.4"/><path d="M12.6 5.6l1.9 1.2-1.2 1.8"/>'),
  // Sal's fire: the kit's flame
  fire: () => icon.reheat(),
  // jaws closing on a neck
  jacks: () => wrap('<path d="M3 6.5c3.5.4 6 2.6 8.2 4.8"/><path d="M3 17.5c3.5-.4 6-2.6 8.2-4.8"/><path d="M14 9.2c2.2.6 4.5.2 7-1.7M14 14.8c2.2-.6 4.5-.2 7 1.7"/>'),
  // the pipe tipping its end down
  tilt: () => wrap('<path d="M3 5.5l9.5 6"/><circle cx="16" cy="14.5" r="4"/><path d="M20.5 5a8 8 0 0 1 1 5.5"/><path d="M19.6 9.1l1.9 1.4 1.3-1.9"/>'),
  // the piece rolled on the steel table
  marver: () => wrap('<path d="M2.5 19.5h19"/><circle cx="12" cy="13.5" r="5"/><path d="M12 13.5h.01"/>'),
};

export function markSvg(t: Technique): string {
  return MARKS[t]();
}

export const TECHNIQUE_NAME: Record<Technique, string> = {
  breath: 'Blow',
  spin: 'Spin',
  fire: "Sal's fire",
  jacks: 'Jacks',
  tilt: 'Tilt',
  marver: 'Marver',
};
