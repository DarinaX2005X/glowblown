// Things posted from the player's own account: a comment under today's pinned comment, a challenge
// post, a community order. Each goes only from its own button on the slip that shows what will be
// posted, after Reddit's consent check (canRunAsUser), and never together with another action.

import type { DayKey } from '../../shared/day';
import { api, isError } from '../lib/api';
import { withConsent } from '../lib/userAction';

export type PostKind = 'comment' | 'challenge' | 'commission';

export type Posted = { ok: true; url: string } | { ok: false; message: string };

/** The card goes up once per piece; comment, challenge and commission then reuse its address. */
const uploaded = new Map<string, string>();

async function upload(card: string | null): Promise<string | undefined> {
  if (!card) return undefined;
  const have = uploaded.get(card);
  if (have) return have;
  const res = await api.image(card);
  if (isError(res)) return undefined; // the post still goes, with the shop's own drawing of the piece
  uploaded.set(card, res.mediaUrl);
  return res.mediaUrl;
}

/**
 * Called from the click on the slip's stub with that click's event (the consent check needs the
 * gesture). Resolves to null when the player did not allow the app to post for them.
 */
export async function postFromAccount(kind: PostKind, event: MouseEvent, day: DayKey, card: string | null): Promise<Posted | null> {
  return withConsent(event, async (): Promise<Posted> => {
    const image = await upload(card);
    const res =
      kind === 'comment' ? await api.comment(day, image) : kind === 'challenge' ? await api.challenge(day, image) : await api.commission({ day, ...(image ? { image } : {}) });
    if (isError(res)) return { ok: false, message: res.error.message };
    return { ok: true, url: res.url };
  });
}
