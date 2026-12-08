// What the game logic needs from the platform. On Reddit these are Devvit's redis/reddit/context
// (adapters/devvit.ts); locally and in tests an in-memory version (adapters/memory.ts).
// The Store signatures are a subset of Devvit's RedisClient, so `redis` fits it directly.

import type { PostData } from '../contract-next';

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

export type UploadedImage = { mediaId: string; mediaUrl: string };

export type RedditPort = {
  /** Daily post from the app account. */
  submitDailyPost(input: {
    title: string;
    postData: PostData;
    textFallback: string;
    shareImageUrl?: string;
  }): Promise<CreatedThing>;
  /**
   * Challenge or commission post from the player's account (runAs USER, userGeneratedContent set).
   * `shareImageUrl` is the preview card shown when the post is shared.
   */
  submitUserPost(input: { title: string; postData: PostData; text: string; shareImageUrl?: string }): Promise<CreatedThing>;
  /** App comment on the post, distinguished and stickied. Returns its id. */
  submitPinnedComment(postId: string, text: string): Promise<string>;
  /** Reply from the player's account (runAs USER); `imageUrl` is an uploaded card shown under the text. */
  submitUserReply(parentId: string, text: string, imageUrl?: string): Promise<CreatedThing>;
  setUserFlair(username: string, text: string): Promise<void>;
  snoovatarUrl(username: string): Promise<string | null>;
  /** Net votes of a post, or null if it is gone, removed or Reddit could not say. */
  postScore(postId: string): Promise<number | null>;
  /** True only when Reddit confirms the post was removed by a moderator or deleted; any doubt gives false. */
  postGone(postId: string): Promise<boolean>;
  /**
   * Deletes a post if the app itself wrote it (post.delete(), or post.remove() when deleting fails).
   * 'foreign' means someone else wrote it, or Reddit could not say: nothing was touched.
   */
  deleteAppPost(postId: string): Promise<'deleted' | 'removed' | 'foreign'>;
  /** Uploads a card (data URL) through media.upload. */
  uploadImage(dataUrl: string): Promise<UploadedImage>;
};

export type Deps = {
  store: Store;
  reddit: RedditPort;
  ctx(): RequestContext;
  now(): number;
};
