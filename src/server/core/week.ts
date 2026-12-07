// The week shelf: seven places, one per day, filled with the player's best piece of that day.

import type { PieceSummary } from '../../shared/api';
import { addDays, dayNumber, isDayKey, isPlayableDay, todayKey, weekday, type DayKey } from '../../shared/day';
import type { WeekShelf, WeekSlot } from '../contract-next';
import { Failure } from './errors';
import { piecesOfDays, shelf } from './game';
import type { Deps } from './ports';
import { techniqueOfDay } from './text';

/** Monday of the week that holds `day`. */
export function weekStartOf(day: DayKey): DayKey {
  return addDays(day, -weekday(day));
}

export function weekParam(value: unknown, fallback: DayKey): DayKey {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string' || !isDayKey(value)) throw new Failure('bad_request', 'Bad week.');
  return value;
}

export async function weekShelf(deps: Deps, userId: string, anyDayOfWeek: DayKey): Promise<WeekShelf> {
  const today = todayKey(deps.now());
  const start = weekStartOf(anyDayOfWeek);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const pieces = await piecesOfDays(deps, userId, days);
  const slots: WeekSlot[] = days.map((day, i) => {
    const isFuture = day > today;
    return {
      day,
      weekday: i,
      dayNumber: dayNumber(day),
      technique: techniqueOfDay(day),
      isToday: day === today,
      isFuture,
      closed: !isFuture && !isPlayableDay(day, today),
      piece: pieces[i] ?? null,
    };
  });
  const filled = slots.filter((s) => s.piece).length;
  return {
    weekStart: start,
    slots,
    filled,
    complete: filled === 7,
    whole: slots.filter((s) => s.piece?.outcome === 'intact').length,
  };
}

export async function shelfOf(deps: Deps, userId: string, anyDayOfWeek: DayKey): Promise<{ pieces: PieceSummary[]; week: WeekShelf }> {
  const [pieces, week] = await Promise.all([shelf(deps, userId), weekShelf(deps, userId, anyDayOfWeek)]);
  return { pieces, week };
}
