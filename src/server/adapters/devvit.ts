// The real platform: Devvit's redis, reddit and per-request context.
// Only src/server/index.ts imports this file, so local development never loads @devvit/web/server.

import { context, reddit, redis } from '@devvit/web/server';
import { isT1, isT3 } from '@devvit/web/shared';
import { parsePostData } from '../../shared/postdata';
import type { Deps, RedditPort, RequestContext } from '../core/ports';

/** Background while the iframe loads; post height comes from devvit.json ("tall"). */
const POST_STYLES = { backgroundColor: '#0E0B0AFF', backgroundColorDark: '#0E0B0AFF' };

function assertPostId(id: string): `t3_${string}` {
  if (!isT3(id)) throw new Error(`Expected a post id, got ${id}`);
  return id;
}

const redditPort: RedditPort = {
  async submitDailyPost({ title, postData, textFallback }) {
    const post = await reddit.submitCustomPost({
      title,
      entry: 'default',
      postData,
      textFallback: { text: textFallback },
      styles: POST_STYLES,
    });
    return { id: post.id, url: post.url };
  },

  async submitChallengePost({ title, postData, text }) {
    const post = await reddit.submitCustomPost({
      title,
      entry: 'default',
      postData,
      runAs: 'USER',
      userGeneratedContent: { text },
      styles: POST_STYLES,
    });
    return { id: post.id, url: post.url };
  },

  async submitPinnedComment(postId, text) {
    const comment = await reddit.submitComment({ id: assertPostId(postId), text, runAs: 'APP' });
    await comment.distinguish(true);
    return comment.id;
  },

  async submitUserReply(parentId, text) {
    if (!isT1(parentId)) throw new Error(`Expected a comment id, got ${parentId}`);
    const comment = await reddit.submitComment({ id: parentId, text, runAs: 'USER' });
    return { id: comment.id, url: comment.url };
  },

  async setUserFlair(username, text) {
    await reddit.setUserFlair({ subredditName: context.subredditName, username, text });
  },

  async snoovatarUrl(username) {
    return (await reddit.getSnoovatarUrl(username)) ?? null;
  },
};

function requestContext(): RequestContext {
  return {
    postId: context.postId ?? null,
    subredditName: context.subredditName ?? null,
    postData: parsePostData(context.postData),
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
