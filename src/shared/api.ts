// Client <-> server contract for /api/*. One definition; both sides import these types.
// Every response is either { ok: true, ... } or ApiError. Examples live in PLAN.md.

import type { DayKey } from './day';
import type { GestureLog, Order, Outcome, QuantProfile, ReplayResult, ShapeId, GlassId } from './sim/types';

export type ErrorCode =
  | 'bad_request' // malformed input; the client has a bug or an old build
  | 'stale_client' // SIM_VERSION mismatch: reload the post
  | 'not_logged_in' // action needs a Reddit account; client may call showLoginPrompt()
  | 'not_found' // no order/attempt/post for this key
  | 'day_closed' // order older than DAYS_KEPT or in the future
  | 'rate_limited' // too many attempts in a short time; retry after a few seconds
  | 'no_attempt' // challenge/comment before any stored attempt for that day
  | 'not_allowed' // the platform refused a user action (no consent, flair unavailable)
  | 'server'; // unexpected; message is safe to show, details stay in server logs

export type ApiError = { ok: false; error: { code: ErrorCode; message: string } };

/** What a post is, stored in post data at creation and readable by the inline view without a request. */
export type PostData =
  | {
      kind: 'daily';
      v: 1;
      day: DayKey;
      dayNumber: number;
      shape: ShapeId;
      glass: GlassId;
      title: string;
      /** Target silhouette, encodeProfile(). */
      target: string;
    }
  | {
      kind: 'challenge';
      v: 1;
      day: DayKey;
      dayNumber: number;
      shape: ShapeId;
      glass: GlassId;
      title: string;
      target: string;
      from: { username: string };
      /** Challenger's piece, encodeProfile(). */
      piece: string;
      score: number;
      stars: number;
      matchPm: number;
      outcome: Outcome;
    };

/** Small record of a player's best piece of a day. Shelf, leaderboard showcase, challenge. */
export type PieceSummary = {
  day: DayKey;
  dayNumber: number;
  shape: ShapeId;
  title: string;
  outcome: Outcome;
  stars: number;
  score: number;
  matchPm: number;
  wallPm: number;
  timeTicks: number;
  reheats: number;
  profile: QuantProfile;
  /** Epoch ms when it was stored. */
  at: number;
};

export type Me = {
  loggedIn: boolean;
  username: string | null;
  snoovatarUrl: string | null;
  streak: number;
  bestStreak: number;
  /** Days with at least one finished piece, within the kept window. */
  playedDays: number;
  /** Best stored piece for the post's day, if any. */
  best: PieceSummary | null;
  rank: number | null;
};

export type LeaderboardRow = {
  rank: number;
  username: string;
  score: number;
  stars: number;
  matchPm: number;
  outcome: Outcome;
};

export type DayStats = {
  players: number;
  attempts: number;
  intact: number;
  top: LeaderboardRow[];
};

export type ChallengeInfo = {
  postId: string;
  from: string;
  score: number;
  answers: number;
  /** Viewer's best answer to this challenge, if any. */
  mine: number | null;
};

/** GET /api/preview: inline view. Cheap; no order body, no logs. */
export type PreviewResponse = {
  ok: true;
  day: DayKey;
  dayNumber: number;
  isToday: boolean;
  me: Pick<Me, 'loggedIn' | 'username' | 'streak' | 'best'>;
  players: number;
  challenge: ChallengeInfo | null;
};

/** GET /api/init: expanded view. Everything needed to start playing. */
export type InitResponse = {
  ok: true;
  simVersion: number;
  post: { postId: string | null; kind: PostData['kind'] | 'unknown' };
  day: DayKey;
  isToday: boolean;
  order: Order;
  me: Me;
  stats: DayStats;
  challenge: ChallengeInfo | null;
};

/** POST /api/attempt */
export type AttemptRequest = {
  log: GestureLog;
  /** What the client computed locally; used only to detect divergence. */
  client: { score: number; hash: string };
};

export type AttemptResponse = {
  ok: true;
  /** Server-computed and authoritative. */
  result: ReplayResult;
  /** True if this attempt replaced the player's best of the day. */
  improved: boolean;
  stored: boolean;
  rank: number | null;
  players: number;
  /** 0..100, share of players with a lower score. */
  percentile: number | null;
  streak: number;
  /** Server result differs from the client's: the client shows the server's and reports it. */
  diverged: boolean;
};

/** GET /api/leaderboard?day=YYYY-MM-DD */
export type LeaderboardResponse = {
  ok: true;
  day: DayKey;
  top: LeaderboardRow[];
  me: LeaderboardRow | null;
  players: number;
};

/** GET /api/shelf */
export type ShelfResponse = { ok: true; pieces: PieceSummary[] };

/** GET /api/replay?day=YYYY-MM-DD&who=me|top */
export type ReplayResponse = { ok: true; username: string; log: GestureLog; result: ReplayResult };

/** POST /api/challenge { day } -> creates a post from the player's account. */
export type ChallengeRequest = { day: DayKey };
export type ChallengeResponse = { ok: true; postId: string; url: string };

/** POST /api/comment { day } -> score reply under the pinned comment, from the player's account. */
export type CommentRequest = { day: DayKey };
export type CommentResponse = { ok: true; commentId: string; url: string };

/** POST /api/flair -> sets the player's subreddit flair to their glassblower rank. */
export type FlairResponse = { ok: true; text: string };

export type ApiResponse<T> = T | ApiError;
