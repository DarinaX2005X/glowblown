// What the game logic needs from the platform. On Reddit these are Devvit's redis/reddit/context
// (adapters/devvit.ts); locally and in tests an in-memory version (adapters/memory.ts).
// The Store signatures are a subset of Devvit's RedisClient, so `redis` fits it directly.

import type { PostData } from '../../shared/api';

export type ZMember = { member: string; score: number };

export type Store = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, options?: { expiration?: Date }): Promise<string>;
  del(...keys: string[]): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  mGet(keys: string[]): Promise<(string | null)[]>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, fieldValues: { [field: string]: string }): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hDel(key: string, fields: string[]): Promise<number>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  zAdd(key: string, ...members: ZMember[]): Promise<number>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options: { by: 'rank'; reverse?: boolean }
  ): Promise<ZMember[]>;
  zRem(key: string, members: string[]): Promise<number>;
};

export type Viewer = { userId: string | null; username: string | null };

export type RequestContext = {
  postId: string | null;
  subredditName: string | null;
  postData: PostData | null;
  viewer(): Promise<Viewer>;
};

export type CreatedThing = { id: string; url: string };

export type RedditPort = {
  /** Daily post from the app account. */
  submitDailyPost(input: { title: string; postData: PostData; textFallback: string }): Promise<CreatedThing>;
  /** Challenge post from the player's account (runAs USER, userGeneratedContent set). */
  submitChallengePost(input: { title: string; postData: PostData; text: string }): Promise<CreatedThing>;
  /** App comment on the post, distinguished and stickied. Returns its id. */
  submitPinnedComment(postId: string, text: string): Promise<string>;
  /** Reply from the player's account (runAs USER). */
  submitUserReply(parentId: string, text: string): Promise<CreatedThing>;
  setUserFlair(username: string, text: string): Promise<void>;
  snoovatarUrl(username: string): Promise<string | null>;
};

export type Deps = {
  store: Store;
  reddit: RedditPort;
  ctx(): RequestContext;
  now(): number;
};
