// Local development only: turns the page's query string into the post and viewer that Reddit
// would provide. Used by the client shim and the local API so both see the same post.
//   ?day=YYYY-MM-DD   order day (default today, UTC)
//   ?post=challenge   open as a challenge post instead of the daily post
//   ?user=anon        logged out; ?user=<name> plays as that name

import type { PostData } from './api';
import { isDayKey, todayKey, type DayKey } from './day';
import { challengePostData, dailyPostData } from './postdata';
import { generateOrder } from './sim';

export type LocalScene = {
  day: DayKey;
  postId: string;
  postData: PostData;
  userId: string | null;
  username: string | null;
};

export function localScene(search: string, nowMs: number = Date.now()): LocalScene {
  const q = new URLSearchParams(search);
  const dayParam = q.get('day');
  const day = dayParam && isDayKey(dayParam) ? dayParam : todayKey(nowMs);
  const kind = q.get('post') === 'challenge' ? 'challenge' : 'daily';
  const order = generateOrder(day);
  const postData =
    kind === 'challenge'
      ? challengePostData(order, 'molten_rival', {
          profile: order.target,
          score: order.par.score - 40_000,
          stars: 2,
          matchPm: 870,
          outcome: 'intact',
        })
      : dailyPostData(order);
  const user = q.get('user');
  const username = user === 'anon' ? null : user && /^[A-Za-z0-9_-]{3,20}$/.test(user) ? user : 'local_gaffer';
  return {
    day,
    postId: `t3_local_${kind}_${day.replaceAll('-', '')}`,
    postData,
    userId: username ? `t2_${username.toLowerCase()}` : null,
    username,
  };
}
