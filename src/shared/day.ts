// A game day is a UTC calendar date written as YYYY-MM-DD. One day = one order = one daily post.
// The day rolls over at 00:00 UTC for everyone; the daily post appears a few minutes later.

export type DayKey = string;

/** Glowblown #1 is the first public day. Earlier days get numbers <= 0 (development only). */
export const EPOCH_DAY: DayKey = '2026-12-01';

/** How many past days stay playable and stored (Devvit Rules: user data at most ~30 days). */
export const DAYS_KEPT = 30;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function isDayKey(value: unknown): value is DayKey {
  if (typeof value !== 'string') return false;
  const m = DAY_RE.exec(value);
  if (!m) return false;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dayKeyOf(t) === value;
}

export function dayKeyOf(epochMs: number): DayKey {
  const d = new Date(epochMs);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function todayKey(nowMs: number = Date.now()): DayKey {
  return dayKeyOf(nowMs);
}

/** Integer day index since 1970-01-01 (UTC). */
export function dayIndex(day: DayKey): number {
  const m = DAY_RE.exec(day);
  if (!m) throw new Error(`Invalid day key: ${day}`);
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY);
}

export function dayFromIndex(index: number): DayKey {
  return dayKeyOf(index * MS_PER_DAY);
}

export function addDays(day: DayKey, delta: number): DayKey {
  return dayFromIndex(dayIndex(day) + delta);
}

/** Public number shown in titles: "Glowblown #12". */
export function dayNumber(day: DayKey): number {
  return dayIndex(day) - dayIndex(EPOCH_DAY) + 1;
}

/** 0 = Monday ... 6 = Sunday. Difficulty grows towards the weekend. */
export function weekday(day: DayKey): number {
  // 1970-01-01 was a Thursday (index 3 when Monday = 0).
  return (((dayIndex(day) + 3) % 7) + 7) % 7;
}

/** A day is playable if it is today or within the kept window before today. */
export function isPlayableDay(day: DayKey, today: DayKey): boolean {
  const diff = dayIndex(today) - dayIndex(day);
  return diff >= 0 && diff < DAYS_KEPT;
}
