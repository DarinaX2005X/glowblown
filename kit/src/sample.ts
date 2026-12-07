// Sample day for the kit and the mock-ups. One source: every surface reads from here,
// so the order, scores and names agree across screens. Illustrative data only.

import { FORMS, type FormKey, type GlassKey } from './object/profiles';
import type { Day } from './ui/workshop';

export const today = {
  number: 3,
  weekday: 'Monday',
  date: 'December 7',
  form: 'longneck' as FormKey,
  glass: 'clear' as GlassKey,
  condition: 'Two reheats or fewer',
  master: { fit: 0.97, time: '1:04', reheats: 1 },
};

/** Today's order as the workshop's sheets take it. */
export const day: Day = {
  name: 'Long-neck flask',
  number: today.number,
  order: FORMS[today.form](),
  glass: { name: 'Clear', line: 'Soft and forgiving' },
  conditions: [today.condition],
  techniques: [{ t: 'breath' }, { t: 'spin' }, { t: 'jacks', isNew: true }],
};

export const me = {
  name: 'kiln_and_kettle',
  initials: 'KK',
  streak: 12,
  best: { fit: 0.91, time: '1:22', reheats: 2, percentile: 78, rank: 9, survived: true },
  // this week, Monday first; null = missed, 'today' = still to blow
  week: [
    { day: 'M', state: 'today' },
    { day: 'T', state: 'future' },
    { day: 'W', state: 'future' },
    { day: 'T', state: 'future' },
    { day: 'F', state: 'future' },
    { day: 'S', state: 'future' },
    { day: 'S', state: 'future' },
  ] as Array<{ day: string; state: 'done' | 'missed' | 'today' | 'future'; form?: FormKey; glass?: GlassKey; fit?: number }>,
  lastWeek: [
    { day: 'M', state: 'done', form: 'flask', glass: 'clear', fit: 0.88 },
    { day: 'T', state: 'done', form: 'bowl', glass: 'sea', fit: 0.93 },
    { day: 'W', state: 'missed' },
    { day: 'T', state: 'done', form: 'cylinder', glass: 'amber', fit: 0.9 },
    { day: 'F', state: 'done', form: 'gourd', glass: 'cobalt', fit: 0.84 },
    { day: 'S', state: 'done', form: 'plate', glass: 'smoke', fit: 0.79 },
    { day: 'S', state: 'done', form: 'tumbler', glass: 'ruby', fit: 0.95 },
  ] as Array<{ day: string; state: 'done' | 'missed' | 'today' | 'future'; form?: FormKey; glass?: GlassKey; fit?: number }>,
};

export const board = [
  { rank: 1, name: 'marver_marta', fit: 0.982, time: '0:58', tint: '#7fd8b8' },
  { rank: 2, name: 'punty_python', fit: 0.975, time: '1:11', tint: '#f2a646' },
  { rank: 3, name: 'oldgaffer1987', fit: 0.968, time: '0:49', tint: '#6f93ff' },
  { rank: 4, name: 'jacks_and_jills', fit: 0.951, time: '1:30', tint: '#ff5d78' },
  { rank: 5, name: 'thinwall', fit: 0.944, time: '1:02', tint: '#aeb4bf' },
  { rank: 6, name: 'soda_lime_sam', fit: 0.937, time: '1:40', tint: '#cdeee2' },
  { rank: 7, name: 'bubble_trouble_', fit: 0.926, time: '1:18', tint: '#f2a646' },
  { rank: 8, name: 'gather_round', fit: 0.918, time: '1:51', tint: '#7fd8b8' },
  { rank: 9, name: 'kiln_and_kettle', fit: 0.91, time: '1:22', tint: '#ff943a', you: true },
  { rank: 10, name: 'annealed_anna', fit: 0.897, time: '2:05', tint: '#6f93ff' },
];
export const playersToday = 214;

export const challenge = {
  from: 'marver_marta',
  fit: 0.982,
  time: '0:58',
  reheats: 1,
  replies: 37,
};
