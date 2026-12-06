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

export type IconName = keyof typeof icon;
