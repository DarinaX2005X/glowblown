// Small input checks shared by the routes and the core.

import { isDayKey, type DayKey } from '../../shared/day';
import { Failure } from './errors';
import type { Viewer } from './ports';

export function requireUser(viewer: Viewer): { userId: string; username: string } {
  if (!viewer.userId || !viewer.username) throw new Failure('not_logged_in', 'Log in to Reddit to do this.');
  return { userId: viewer.userId, username: viewer.username };
}

export function dayParam(value: unknown, fallback: DayKey): DayKey {
  if (value === undefined || value === null || value === '') return fallback;
  if (!isDayKey(value)) throw new Failure('bad_request', 'Bad day.');
  return value;
}
