// Contract additions of stage 02.5, written against the current shared files so the server and
// its tests compile today. MAIN moves these declarations into src/shared/api.ts (and the post-data
// helpers into src/shared/postdata.ts) in one pass; after that this file only re-exports.
// Names match what they will have in api.ts, so callers do not change.

import type {
  ChallengeInfo,
  DayStats,
  FlairResponse as BaseFlairResponse,
  InitResponse as BaseInitResponse,
  LeaderboardResponse as BaseLeaderboardResponse,
  PieceSummary,
  PostData as BasePostData,
  PreviewResponse as BasePreviewResponse,
} from '../shared/api';
import type { DayKey } from '../shared/day';
import type { GestureLog, GlassId, Outcome, ShapeId, Theme } from '../shared/sim/types';

/** Theme of the weekday, Monday first (critique.md 4.1). Orders carry the authoritative `theme`. */
export type TechniqueId = Extract<Theme, 'breath' | 'fire' | 'jacks' | 'gravity' | 'spin' | 'master' | 'commission'>;

// ---------------------------------------------------------------- post data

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

/** Daily post data; on community Sundays `by` names the author of the order. */
export type DailyPostDataNext = Extract<BasePostData, { kind: 'daily' }> & { by?: string };

export type PostData = BasePostData | CommissionPostData | DailyPostDataNext;

// ---------------------------------------------------------------- responses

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

export type InitResponse = Omit<BaseInitResponse, 'post'> & {
  /** `commission` when the viewer opened a community order's post. */
  post: { postId: string | null; kind: PostData['kind'] | 'unknown' };
  /** Author of today's order when it is a community order (Sunday or a commission post). */
  by: string | null;
  commission: CommissionInfo | null;
  /** Prompt of the pinned Workshop talk comment of this post. */
  talk: { prompt: string };
  /** Monday of the week of the post's day. */
  weekStart: DayKey;
};

export type PreviewResponse = BasePreviewResponse & {
  by: string | null;
  commission: CommissionInfo | null;
};

/** GET /api/leaderboard: 'day' is the daily board, 'post' the board of a commission or challenge post. */
export type LeaderboardResponse = BaseLeaderboardResponse & { scope: 'day' | 'post' };

export type CommissionRequest = {
  /** Day of the piece to commission (best attempt of that day) or of the Free blow. */
  day: DayKey;
  /** Free blow: the recorded log, replayed on the server against that day's glass. Omit to use the stored best attempt. */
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

/** GET /api/ghost: gesture log to race against in this post. */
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

/** POST /api/challenge and /api/comment accept the mediaUrl of an uploaded card. */
export type ChallengeRequest = { day: DayKey; image?: string };
export type CommentRequest = { day: DayKey; image?: string };

/** GET /api/comment/preview?day= : exactly the text /api/comment would post. */
export type CommentPreviewResponse = { ok: true; text: string; prompt: string };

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

export type FlairResponse = BaseFlairResponse & { rank: string; pieces: number };

export type { ChallengeInfo, DayStats };
