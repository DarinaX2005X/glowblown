// One icon family: 24 grid, 1.75 stroke, round caps and joins, drawn with the
// same line as the work-order drawing. Shapes come from the hot shop where one exists.

const wrap = (d: string, label?: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${d}</svg>`;

export const icon = {
  soundOn: (l?: string) => wrap('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>', l),
  soundOff: (l?: string) => wrap('<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>', l),
  close: (l?: string) => wrap('<path d="M6 6l12 12M18 6L6 18"/>', l),
  back: (l?: string) => wrap('<path d="M14.5 5.5L8 12l6.5 6.5"/>', l),
  // a speech bubble for comments
  comment: (l?: string) => wrap('<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z"/>', l),
  // two pieces side by side: the challenge
  challenge: (l?: string) => wrap('<path d="M7 4v3c-2.2.8-3.5 2.7-3.5 5.2C3.5 15.5 5 19 7 19s3.5-3.5 3.5-6.8C10.5 9.7 9.2 7.8 7 7"/><path d="M17 4v3c2.2.8 3.5 2.7 3.5 5.2 0 3.3-1.5 6.8-3.5 6.8s-3.5-3.5-3.5-6.8c0-2.5 1.3-4.4 3.5-5.2"/>', l),
  // a shelf with three pieces
  shelf: (l?: string) => wrap('<path d="M3 19h18"/><path d="M6 18.5c-1.4 0-2-1.4-2-3.2 0-1.6 1-2.6 2-3V10m0 8.5c1.4 0 2-1.4 2-3.2 0-1.6-1-2.6-2-3"/><path d="M12 18.5c-1.6 0-2.2-2.5-2.2-5.5S10.6 6 12 6s2.2 4 2.2 7-.6 5.5-2.2 5.5z"/><path d="M16.5 18.5h3l.5-6h-4z"/>', l),
  // ranked rows
  board: (l?: string) => wrap('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 5l1.2-1v4M3.6 11.2c.3-.8 2-.9 2 .3 0 .9-2 1.6-2 2.5h2.2M3.7 16.4c.6-.6 2-.5 2 .4 0 .6-.6.9-1.1.9.6 0 1.2.3 1.2 1 0 1-1.6 1.2-2.2.4"/>', l),
  check: (l?: string) => wrap('<path d="M5 12.5l4.2 4.2L19 7"/>', l),
  clock: (l?: string) => wrap('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', l),
  // the furnace mouth: an arched opening
  furnace: (l?: string) => wrap('<path d="M4 20V10a8 8 0 0 1 16 0v10"/><path d="M8.5 20v-6a3.5 3.5 0 0 1 7 0v6"/><path d="M2.5 20h19"/>', l),
  // reheat count: a small flame lick
  reheat: (l?: string) => wrap('<path d="M12 20c-3.3 0-5.5-2.2-5.5-5.2 0-3.6 3.4-5.3 4.2-9.3 2.6 1.7 6.8 5 6.8 9.3 0 3-2.2 5.2-5.5 5.2z"/><path d="M12 20c-1.4 0-2.3-1-2.3-2.3 0-1.6 1.4-2.4 2.3-3.9.9 1.5 2.3 2.3 2.3 3.9 0 1.3-.9 2.3-2.3 2.3z"/>', l),
  // calipers: the measure of fit
  fit: (l?: string) => wrap('<path d="M5 3.5v17M5 4h12v3.5H5M5 13h6"/><path d="M11 13v-2.5h3"/>', l),
  share: (l?: string) => wrap('<path d="M12 15V4M8 7.5L12 4l4 3.5"/><path d="M6 11H5v9h14v-9h-1"/>', l),
  play: (l?: string) => wrap('<path d="M8 5.5v13l10-6.5z"/>', l),
  again: (l?: string) => wrap('<path d="M5 12a7 7 0 1 0 2.1-5"/><path d="M5 4.5V9h4.5"/>', l),
};

/** Signs of the day's techniques, printed on the work order. Same family as the icons. */
export const technique = {
  // a bubble blown on the pipe end, hollow inside
  breath: () => wrap('<path d="M2.5 12h5.5"/><circle cx="14.5" cy="12" r="6.5"/><path d="M11.5 12a3 3 0 0 1 3-3"/>'),
  // the pipe axis with a turn wrapped around it
  spin: () => wrap('<path d="M2.5 12h19"/><path d="M9.5 6.8c-3 .9-3 9.5 0 10.4"/><path d="M14.5 17.2c3-.9 3-9.5 0-10.4"/><path d="M12.6 5.6l1.9 1.2-1.2 1.8"/>'),
  // Sal's fire
  fire: () => icon.reheat(),
  // jaws closing on a neck
  jacks: () => wrap('<path d="M3 6.5c3.5.4 6 2.6 8.2 4.8"/><path d="M3 17.5c3.5-.4 6-2.6 8.2-4.8"/><path d="M14 9.2c2.2.6 4.5.2 7-1.7M14 14.8c2.2-.6 4.5-.2 7 1.7"/>'),
  // the pipe tipping its end down
  tilt: () => wrap('<path d="M3 5.5l9.5 6"/><circle cx="16" cy="14.5" r="4"/><path d="M20.5 5a8 8 0 0 1 1 5.5"/><path d="M19.6 9.1l1.9 1.4 1.3-1.9"/>'),
  // the piece rolled on the steel table
  marver: () => wrap('<path d="M2.5 19.5h19"/><circle cx="12" cy="13.5" r="5"/><path d="M12 13.5h.01"/>'),
};
export type TechniqueKey = keyof typeof technique;
export const TECHNIQUE_NAME: Record<TechniqueKey, string> = {
  breath: 'Blow',
  spin: 'Spin',
  fire: "Sal's fire",
  jacks: 'Jacks',
  tilt: 'Tilt',
  marver: 'Marver',
};

/** The shop's mark (the drop on its pipe in half section), inline so it takes the ink colour. */
export const shopMark = () =>
  '<svg viewBox="0 0 64 64" aria-hidden="true" fill="currentColor"><path d="M27 0H37V24H27Z"/><path d="M32 22A20 20 0 0 0 32 62Z"/><path d="M32 22A20 20 0 0 1 32 62V52A10 10 0 0 0 32 32Z"/></svg>';

/** Marks made by hand with the marker: a tick, a cross, a loose ring around a sign. Fixed paths. */
export const hand = {
  tick: () => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12.8c1.5 1.2 2.9 3 4.4 5.4C11 12.2 15.1 7.2 21.5 3"/></svg>',
  cross: () => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M6 6.2c3.6 4 8 8.4 12.4 12.2M18.2 5.6C14.2 9.6 10 14 5.8 18.6"/></svg>',
  ring: () => '<svg class="ring" viewBox="0 0 36 34" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M24.5 4.2C16 1.6 4.2 5.2 3 15.4c-1 8.4 7.6 14.6 16 14.2 8.2-.4 14.6-6.4 13.8-14C32 8.4 26 4.4 18.6 4.8"/></svg>',
  underline: () => '<svg viewBox="0 0 120 10" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M2 6.5C30 3.6 70 3 118 5.2"/></svg>',
};

export type IconName = keyof typeof icon;
