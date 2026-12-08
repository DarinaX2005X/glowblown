// The real platform: Devvit's redis, reddit, media and per-request context.
// Only src/server/index.ts imports this file, so local development never loads @devvit/web/server.

import { context, media, reddit, redis } from '@devvit/web/server';
import { isT1, isT3 } from '@devvit/web/shared';
import { parsePostDataNext } from '../core/postdata';
import type { Deps, RedditPort, RequestContext } from '../core/ports';

/** Background while the iframe loads; post height comes from devvit.json ("tall"). */
const POST_STYLES = { backgroundColor: '#0E0B0AFF', backgroundColorDark: '#0E0B0AFF' };

function assertPostId(id: string): `t3_${string}` {
  if (!isT3(id)) throw new Error(`Expected a post id, got ${id}`);
  return id;
}

/** Reddit rich text (RTJSON): the score line as paragraphs, the uploaded card under it. */
function richReply(text: string, imageUrl: string) {
  const paragraphs = text.split('\n').filter((line) => line.length > 0);
  return {
    document: [
      ...paragraphs.map((line) => ({ e: 'par', c: [{ e: 'text', t: line }] })),
      { e: 'img', mediaUrl: imageUrl, c: 'My piece, blown in Glowblown' },
    ],
  };
}

const redditPort: RedditPort = {
  async submitDailyPost({ title, postData, textFallback, shareImageUrl }) {
    const post = await reddit.submitCustomPost({
      title,
      entry: 'default',
      postData,
      textFallback: { text: textFallback },
      styles: shareImageUrl ? { ...POST_STYLES, shareImageUrl } : POST_STYLES,
    });
    return { id: post.id, url: post.url };
  },

  async submitUserPost({ title, postData, text, shareImageUrl }) {
    const post = await reddit.submitCustomPost({
      title,
      entry: 'default',
      postData,
      runAs: 'USER',
      userGeneratedContent: { text },
      styles: shareImageUrl ? { ...POST_STYLES, shareImageUrl } : POST_STYLES,
    });
    return { id: post.id, url: post.url };
  },

  async submitPinnedComment(postId, text) {
    const comment = await reddit.submitComment({ id: assertPostId(postId), text, runAs: 'APP' });
    await comment.distinguish(true);
    return comment.id;
  },

  async submitUserReply(parentId, text, imageUrl) {
    if (!isT1(parentId)) throw new Error(`Expected a comment id, got ${parentId}`);
    const comment = imageUrl
      ? await reddit.submitComment({ id: parentId, richtext: richReply(text, imageUrl), runAs: 'USER' })
      : await reddit.submitComment({ id: parentId, text, runAs: 'USER' });
    return { id: comment.id, url: comment.url };
  },

  async setUserFlair(username, text) {
    await reddit.setUserFlair({ subredditName: context.subredditName, username, text });
  },

  async snoovatarUrl(username) {
    return (await reddit.getSnoovatarUrl(username)) ?? null;
  },

  async postScore(postId) {
    try {
      const post = await reddit.getPostById(assertPostId(postId));
      return post.removed ? null : post.score;
    } catch {
      return null;
    }
  },

  async postGone(postId) {
    try {
      const post = await reddit.getPostById(assertPostId(postId));
      return post.removed || post.isRemoved() || post.removedByCategory === 'moderator' || post.removedByCategory === 'deleted';
    } catch {
      return false;
    }
  },

  async deleteAppPost(postId) {
    const post = await reddit.getPostById(assertPostId(postId));
    const app = await reddit.getAppUser();
    if (!app || post.authorName !== app.username) return 'foreign';
    try {
      await post.delete();
      return 'deleted';
    } catch (error) {
      console.error('[menu] delete failed, removing instead', error);
      await post.remove();
      return 'removed';
    }
  },

  async uploadImage(dataUrl) {
    const asset = await media.upload({ url: dataUrl, type: 'image' });
    return { mediaId: asset.mediaId, mediaUrl: asset.mediaUrl };
  },
};

function requestContext(): RequestContext {
  return {
    postId: context.postId ?? null,
    subredditName: context.subredditName ?? null,
    postData: parsePostDataNext(context.postData),
    async viewer() {
      const userId = context.userId ?? null;
      if (!userId) return { userId: null, username: null };
      const username = context.username ?? (await reddit.getCurrentUsername()) ?? null;
      return { userId, username };
    },
  };
}

export const devvitDeps: Deps = {
  store: redis,
  reddit: redditPort,
  ctx: requestContext,
  now: () => Date.now(),
};
