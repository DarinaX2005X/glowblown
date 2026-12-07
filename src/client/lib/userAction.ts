// Actions taken on the player's account (challenge post, score comment, flair) go through here:
// one explicit button, Reddit's own consent check, then the request. Never call these
// endpoints automatically or together with another action (Devvit Rules).

import { canRunAsUser, showToast } from '@devvit/web/client';

export async function withConsent<T>(event: MouseEvent, action: () => Promise<T>): Promise<T | null> {
  const allowed = await canRunAsUser(event).catch(() => false);
  if (!allowed) {
    showToast('Nothing was posted. Allow the app to post for you to use this button.');
    return null;
  }
  return action();
}
