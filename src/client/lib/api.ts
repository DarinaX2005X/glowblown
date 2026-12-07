// Typed calls to /api/*. Every call resolves to the success payload or an ApiError; network
// failures and non-JSON answers become ApiError too, so screens handle one shape.

import type {
  ApiError,
  ApiResponse,
  AttemptRequest,
  AttemptResponse,
  ChallengeResponse,
  CommentResponse,
  FlairResponse,
  InitResponse,
  LeaderboardResponse,
  PreviewResponse,
  ReplayResponse,
  ShelfResponse,
} from '../../shared/api';
import type { DayKey } from '../../shared/day';

const TIMEOUT_MS = 15_000;

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<ApiResponse<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: controller.signal,
    });
    const json = (await res.json()) as ApiResponse<T>;
    return json;
  } catch {
    const error: ApiError = {
      ok: false,
      error: { code: 'server', message: 'No connection to the workshop. Check your network and try again.' },
    };
    return error;
  } finally {
    clearTimeout(timer);
  }
}

export function isError<T>(r: ApiResponse<T>): r is ApiError {
  return typeof r === 'object' && r !== null && 'ok' in r && r.ok === false;
}

export const api = {
  preview: () => call<PreviewResponse>('GET', '/api/preview'),
  init: () => call<InitResponse>('GET', '/api/init'),
  attempt: (req: AttemptRequest) => call<AttemptResponse>('POST', '/api/attempt', req),
  leaderboard: (day?: DayKey) => call<LeaderboardResponse>('GET', `/api/leaderboard${day ? `?day=${day}` : ''}`),
  shelf: () => call<ShelfResponse>('GET', '/api/shelf'),
  replay: (who: 'me' | 'top', day?: DayKey) =>
    call<ReplayResponse>('GET', `/api/replay?who=${who}${day ? `&day=${day}` : ''}`),
  challenge: (day: DayKey) => call<ChallengeResponse>('POST', '/api/challenge', { day }),
  comment: (day: DayKey) => call<CommentResponse>('POST', '/api/comment', { day }),
  flair: () => call<FlairResponse>('POST', '/api/flair', {}),
};
