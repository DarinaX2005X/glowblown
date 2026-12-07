// Client <-> server contract for /api/*. One definition; both sides import these types.
// Every response is either { ok: true, ... } or ApiError. Examples live in PLAN.md.

import type { DayKey } from './day';
import type { DailyExtras } from './postdata';
import type {
  GestureLog,
  GlassId,
  Order,
  Outcome,
  QuantProfile,
  ReplayResult,
  ShapeId,
  Theme,
} from './sim/types';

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

/** Theme of the weekday, Monday first (critique.md 4.1). Orders carry the authoritative `theme`. */
export type TechniqueId = Extract<Theme, 'breath' | 'fire' | 'jacks' | 'gravity' | 'spin' | 'master' | 'commission'>;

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
      /** On a community Sunday: the player whose order this is ("Order by u/…"). */
      by?: string;
    } & DailyExtras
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
    }
  | CommissionPostData;

/** A community order posted by a player ("Commission it"). The order itself lives in Redis (comm:{cid}). */
export type CommissionPostData = {
  kind: 'commission';
  v: 1;
  /** Day tag of the commission's order (its creation day); logs played here carry this day. */
  day: DayKey;
  dayNumber: number;
  shape: ShapeId;
  glass: GlassId;
  title: string;
  /** The author's piece = the silhouette to blow, encodeProfile(). */
  target: string;
  cid: string;
  from: { username: string };
  /** Author's own score, time and match for the order. */
  score: number;
  timeTicks: number;
  matchPm: number;
};

/** Small record of a player's best piece of a day. Shelf, leaderboard showcase, challenge. */
export type PieceSummary = {
  day: DayKey;
  dayNumber: number;
  shape: ShapeId;
  /** Glass of the order; pieces stored before this field existed lack it. */
  glass?: GlassId;
  title: string;
  /** The order's silhouette; absent on older pieces. */
  target?: QuantProfile;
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
  /** Best stored piece for the post's day (on a commission post: the best answer), if any. */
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
  /** Silhouette of the piece, for the board's mini glass. */
  profile?: QuantProfile;
  timeTicks?: number;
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

export type CommissionInfo = {
  cid: string;
  /** Post of the commission; null on a Sunday order whose source post was removed. */
  postId: string | null;
  by: string;
  /** Day the author blew the piece on. */
  srcDay: DayKey;
  /** Distinct players who answered the commission post (author excluded). */
  players: number;
  /** Viewer's best score on it, if any. */
  mine: number | null;
};

/** GET /api/preview: inline view. Cheap; no order body, no logs. */
export type PreviewResponse = {
  ok: true;
  day: DayKey;
  dayNumber: number;
  isToday: boolean;
  me: Pick<Me, 'loggedIn' | 'username' | 'streak' | 'best' | 'rank'>;
  players: number;
  challenge: ChallengeInfo | null;
  /** Author of the order when it is a community one (commission post or community Sunday). */
  by: string | null;
  commission: CommissionInfo | null;
};

/** GET /api/init: expanded view. Everything needed to start playing. */
export type InitResponse = {
  ok: true;
  simVersion: number;
  /** `commission`: the viewer opened a community order's post; order is the author's, isToday is false. */
  post: { postId: string | null; kind: PostData['kind'] | 'unknown' };
  day: DayKey;
  isToday: boolean;
  order: Order;
  me: Me;
  stats: DayStats;
  challenge: ChallengeInfo | null;
  by: string | null;
  commission: CommissionInfo | null;
  /** Prompt of the pinned Workshop talk comment of this post. */
  talk: { prompt: string };
  /** Monday of the week of the post's day. */
  weekStart: DayKey;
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

/** GET /api/leaderboard?day=YYYY-MM-DD[&scope=post]: 'post' is the board of a commission or challenge post. */
export type LeaderboardResponse = {
  ok: true;
  scope: 'day' | 'post';
  day: DayKey;
  top: LeaderboardRow[];
  me: LeaderboardRow | null;
  players: number;
};

export type WeekSlot = {
  day: DayKey;
  /** 0 = Monday. */
  weekday: number;
  dayNumber: number;
  technique: TechniqueId;
  isToday: boolean;
  isFuture: boolean;
  /** Playable window ended; the slot can no longer be filled. */
  closed: boolean;
  piece: PieceSummary | null;
};
export type WeekShelf = {
  /** Monday of the week. */
  weekStart: DayKey;
  slots: WeekSlot[];
  /** Slots holding a piece. */
  filled: number;
  /** Seven pieces: the window lights up. */
  complete: boolean;
  /** Pieces that survived annealing. */
  whole: number;
};

/** GET /api/shelf?week=YYYY-MM-DD (any day of the week; default this week). */
export type ShelfResponse = { ok: true; pieces: PieceSummary[]; week: WeekShelf };

/** GET /api/replay?day=YYYY-MM-DD&who=me|top */
export type ReplayResponse = { ok: true; username: string; log: GestureLog; result: ReplayResult };

/** GET /api/ghost?who=top|master: gesture log to race against in this post. */
export type GhostResponse = {
  ok: true;
  /** rival: challenger of a challenge post; author: commission author; top: first place of the day; master: the reference. */
  kind: 'rival' | 'author' | 'top' | 'master';
  username: string;
  log: GestureLog;
  score: number;
  matchPm: number;
  timeTicks: number;
  reheats: number;
  outcome: Outcome;
  stars: number | null;
};

/** POST /api/image { image: data URL or base64 of a PNG/JPEG card } -> uploaded through media.upload. */
export type ImageRequest = { image: string };
export type ImageResponse = { ok: true; mediaUrl: string; mediaId: string };

/** POST /api/challenge { day, image? } -> creates a post from the player's account. */
export type ChallengeRequest = { day: DayKey; image?: string };
export type ChallengeResponse = { ok: true; postId: string; url: string };

/** POST /api/comment { day, image? } -> score reply under the pinned comment, from the player's account. */
export type CommentRequest = { day: DayKey; image?: string };
export type CommentResponse = { ok: true; commentId: string; url: string };

/** GET /api/comment/preview?day= : exactly the text /api/comment would post. */
export type CommentPreviewResponse = { ok: true; text: string; prompt: string };

/** POST /api/commission: a finished piece (or a Free blow) becomes an order posted to the subreddit. */
export type CommissionRequest = {
  /** Day of the piece to commission (best attempt of that day) or of the Free blow. */
  day: DayKey;
  /** Free blow: the recorded log, replayed on the server against freeBlowOrder(day). Omit to use the stored best attempt. */
  log?: GestureLog;
  /** mediaUrl returned by POST /api/image, used as the post's share image. */
  image?: string;
};
export type CommissionResponse = {
  ok: true;
  cid: string;
  postId: string;
  url: string;
  title: string;
  /** False when the player had already commissioned that piece; the same post is returned. */
  created: boolean;
};

export type CommissionListItem = {
  cid: string;
  by: string;
  title: string;
  shape: ShapeId;
  postId: string;
  url: string;
  /** Distinct players who answered it. */
  players: number;
  /** Net upvotes of the post (own vote excluded), null if Reddit could not say. */
  votes: number | null;
  points: number;
  /** Leads the week: becomes the Sunday order. */
  leading: boolean;
  mine: boolean;
};
/** GET /api/commissions: community orders of the week competing for Sunday. */
export type CommissionsResponse = {
  ok: true;
  /** The Sunday that will feature the leader. */
  sunday: DayKey;
  items: CommissionListItem[];
};

/** POST /api/flair -> sets the player's subreddit flair to their glassblower rank. */
export type FlairResponse = { ok: true; text: string; rank: string; pieces: number };

export type ApiResponse<T> = T | ApiError;
