// /internal/* — called by Reddit: scheduler, moderator menu, form, triggers.
// Every path here must match devvit.json (scripts/check.mjs verifies both directions).

import { Hono } from 'hono';
import type { OnPostDeleteRequest, TriggerResponse, UiResponse } from '@devvit/web/shared';
import { addDays, isDayKey, isPlayableDay, todayKey, weekday } from '../../shared/day';
import { pickCommission } from '../core/commissions';
import { cleanupPost, dailyTick, ensureDailyPost, type EnsureResult } from '../core/posts';
import type { Deps } from '../core/ports';

function toUi(result: EnsureResult): UiResponse {
  if (result.status === 'busy') {
    return { showToast: 'The post is being created right now. Refresh in a minute.' };
  }
  const text = result.status === 'created' ? `Posted the order of ${result.day}.` : `The post of ${result.day} already exists.`;
  return result.url
    ? { showToast: { text, appearance: 'success' }, navigateTo: result.url }
    : { showToast: { text, appearance: 'success' } };
}

export function createInternal(deps: Deps): Hono {
  const internal = new Hono();

  // Hourly at :05. The handler is idempotent and works on the UTC day, so a missed run is
  // repaired by the next one and the cron's own timezone does not matter.
  internal.post('/scheduler/daily-post', async (c) => {
    try {
      const result = await dailyTick(deps);
      console.log(`[cron] daily post ${result.day}: ${result.status}`);
    } catch (error) {
      console.error('[cron] daily post failed', error);
    }
    return c.json({ status: 'ok' });
  });

  internal.post('/menu/daily-post', async (c) => {
    try {
      return c.json<UiResponse>(toUi(await ensureDailyPost(deps, todayKey(deps.now()))));
    } catch (error) {
      console.error('[menu] daily post failed', error);
      return c.json<UiResponse>({ showToast: 'Could not create the post. Check the app logs.' });
    }
  });

  internal.post('/menu/date-post', async (c) => {
    const yesterday = addDays(todayKey(deps.now()), -1);
    return c.json<UiResponse>({
      showForm: {
        name: 'datePostForm',
        form: {
          title: 'Post the order of a date',
          description: 'Creates the post of a past day (up to 29 days back) for practice. To remake the post of today, enter the date of today and tick the box.',
          fields: [
            { type: 'string', name: 'day', label: 'Date (YYYY-MM-DD, UTC)', required: true },
            {
              type: 'boolean',
              name: 'replace',
              label: 'Replace the existing post for this date',
              helpText: 'Makes a new post and points the date at it, even if the old one is still up. The old post is left for you to remove.',
              defaultValue: false,
            },
          ],
          acceptLabel: 'Post',
        },
        data: { day: yesterday },
      },
    });
  });

  internal.post('/form/date-post', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { day?: unknown; replace?: unknown } | null;
    const replace = body?.replace === true;
    const day = typeof body?.day === 'string' ? body.day.trim() : '';
    if (!isDayKey(day) || !isPlayableDay(day, todayKey(deps.now()))) {
      return c.json<UiResponse>({ showToast: 'Pick a date from the last 30 days, written as YYYY-MM-DD.' });
    }
    try {
      return c.json<UiResponse>(toUi(await ensureDailyPost(deps, day, { replace })));
    } catch (error) {
      console.error('[form] date post failed', error);
      return c.json<UiResponse>({ showToast: 'Could not create the post. Check the app logs.' });
    }
  });

  internal.post('/menu/pick-commission', async (c) => {
    const today = todayKey(deps.now());
    const nextSunday = addDays(today, (6 - weekday(today) + 7) % 7);
    return c.json<UiResponse>({
      showForm: {
        name: 'pickCommissionForm',
        form: {
          title: 'Serve a community order',
          description:
            'Puts a player\'s order on a Sunday instead of the one the votes chose. Do it before that day\'s post exists.',
          fields: [
            { type: 'string', name: 'day', label: 'Sunday (YYYY-MM-DD, UTC)', required: true },
            { type: 'string', name: 'post', label: 'Link of the community order post', required: true },
          ],
          acceptLabel: 'Serve it',
        },
        data: { day: nextSunday },
      },
    });
  });

  internal.post('/form/pick-commission', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { day?: unknown; post?: unknown } | null;
    const day = typeof body?.day === 'string' ? body.day.trim() : '';
    const post = typeof body?.post === 'string' ? body.post : '';
    if (!isDayKey(day)) return c.json<UiResponse>({ showToast: 'Write the date as YYYY-MM-DD.' });
    try {
      return c.json<UiResponse>({ showToast: await pickCommission(deps, day, post) });
    } catch (error) {
      console.error('[form] pick commission failed', error);
      return c.json<UiResponse>({ showToast: 'Could not set the order. Check the app logs.' });
    }
  });

  // Only the author can delete a post, and that is the app. The menu is for posts with a wrong
  // title or a stale design that a moderator cannot take down any other way.
  internal.post('/menu/delete-post', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { targetId?: unknown } | null;
    const postId = typeof body?.targetId === 'string' ? body.targetId : '';
    if (!postId.startsWith('t3_')) return c.json<UiResponse>({ showToast: 'Only Glowblown posts can be deleted here' });
    try {
      const outcome = await deps.reddit.deleteAppPost(postId);
      if (outcome === 'foreign') return c.json<UiResponse>({ showToast: 'Only Glowblown posts can be deleted here' });
      // Forget the post and, if it was the post of its day, that link: the menus can make a new one.
      // The day's board and attempts stay.
      await cleanupPost(deps, postId);
      return c.json<UiResponse>({ showToast: { text: 'Post deleted', appearance: 'success' } });
    } catch (error) {
      console.error('[menu] delete post failed', error);
      return c.json<UiResponse>({ showToast: 'Could not delete the post. Check the app logs.' });
    }
  });

  const installHandler = async () => {
    try {
      const result = await ensureDailyPost(deps, todayKey(deps.now()));
      console.log(`[install] daily post ${result.day}: ${result.status}`);
    } catch (error) {
      console.error('[install] daily post failed', error);
    }
  };

  internal.post('/triggers/on-app-install', async (c) => {
    await installHandler();
    return c.json<TriggerResponse>({});
  });

  internal.post('/triggers/on-app-upgrade', async (c) => {
    await installHandler();
    return c.json<TriggerResponse>({});
  });

  internal.post('/triggers/on-post-delete', async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<OnPostDeleteRequest> | null;
    if (body?.postId) {
      try {
        await cleanupPost(deps, body.postId);
      } catch (error) {
        console.error('[trigger] cleanup failed', error);
      }
    }
    return c.json<TriggerResponse>({});
  });

  return internal;
}
