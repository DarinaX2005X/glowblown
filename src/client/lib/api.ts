// Typed calls to /api/*. Every call resolves to the success payload or an ApiError; network
// failures and non-JSON answers become ApiError too, so screens handle one shape.

import type {
  ApiError,
  ApiResponse,
  AttemptRequest,
  AttemptResponse,
  ChallengeResponse,
  CommentPreviewResponse,
  CommentResponse,
  CommissionRequest,
  CommissionResponse,
  CommissionsResponse,
  FlairResponse,
  GhostResponse,
  ImageResponse,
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
  leaderboard: (day?: DayKey, scope?: 'post') => {
    const q = [day ? `day=${day}` : '', scope ? `scope=${scope}` : ''].filter(Boolean).join('&');
    return call<LeaderboardResponse>('GET', `/api/leaderboard${q ? `?${q}` : ''}`);
  },
  /** `week` is any day of the wanted week; default is the current one. */
  shelf: (week?: DayKey) => call<ShelfResponse>('GET', `/api/shelf${week ? `?week=${week}` : ''}`),
  replay: (who: 'me' | 'top', day?: DayKey) =>
    call<ReplayResponse>('GET', `/api/replay?who=${who}${day ? `&day=${day}` : ''}`),
  ghost: (who?: 'top' | 'master') => call<GhostResponse>('GET', `/api/ghost${who ? `?who=${who}` : ''}`),
  commission: (req: CommissionRequest) => call<CommissionResponse>('POST', '/api/commission', req),
  commissions: () => call<CommissionsResponse>('GET', '/api/commissions'),
  /** Uploads a card (data URL of a PNG or JPEG); pass the returned mediaUrl as `image` below. */
  image: (image: string) => call<ImageResponse>('POST', '/api/image', { image }),
  challenge: (day: DayKey, image?: string) =>
    call<ChallengeResponse>('POST', '/api/challenge', image ? { day, image } : { day }),
  commentPreview: (day?: DayKey) =>
    call<CommentPreviewResponse>('GET', `/api/comment/preview${day ? `?day=${day}` : ''}`),
  comment: (day: DayKey, image?: string) =>
    call<CommentResponse>('POST', '/api/comment', image ? { day, image } : { day }),
  flair: () => call<FlairResponse>('POST', '/api/flair', {}),
};
