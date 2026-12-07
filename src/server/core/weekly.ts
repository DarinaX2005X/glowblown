// The weekly vote: community orders compete for Sunday by upvotes of their post and by how many
// other players answered them.

import type { DayKey } from '../../shared/day';
import { loadCommission, loadCommissions, type StoredCommission } from './commission-store';
import { K } from './keys';
import type { Deps } from './ports';

/** Newest commissions considered per week; keeps the Reddit calls of one vote bounded. */
const CANDIDATES = 30;

export type RankedCommission = {
  rec: StoredCommission;
  /** Net upvotes without the author's own; null if Reddit could not say. */
  votes: number | null;
  /** Distinct players other than the author who answered. */
  players: number;
  points: number;
};

/** Upvotes count once, an answer counts double: playing it says more than a tap. */
export function points(votes: number, players: number): number {
  return Math.max(0, votes) + 2 * players;
}

/** Live commissions of the week ranked best first. Posts Reddit no longer knows are left out. */
export async function rankWeek(deps: Deps, sunday: DayKey): Promise<RankedCommission[]> {
  const { store, reddit } = deps;
  const members = await store.zRange(K.commWeek(sunday), 0, CANDIDATES - 1, { by: 'rank', reverse: true });
  const recs = await loadCommissions(
    store,
    members.map((m) => m.member)
  );
  const ranked = await Promise.all(
    recs
      .filter((rec) => rec.postId)
      .map(async (rec): Promise<RankedCommission | null> => {
        const postId = rec.postId as string;
        const [score, answered, own] = await Promise.all([
          reddit.postScore(postId).catch(() => null),
          store.zCard(K.answers(postId)),
          store.zScore(K.answers(postId), rec.userId),
        ]);
        if (score === null) return null;
        const players = Math.max(0, answered - (own === undefined ? 0 : 1));
        const votes = Math.max(0, score - 1);
        return { rec, votes, players, points: points(votes, players) };
      })
  );
  return ranked
    .filter((r): r is RankedCommission => r !== null)
    .sort((a, b) => b.points - a.points || a.rec.createdAt - b.rec.createdAt);
}

/**
 * The commission that becomes the order of `sunday`: the moderator's pick if there is one,
 * else the leader of the vote, else null (the generator makes the day).
 */
export async function sundayCommission(deps: Deps, sunday: DayKey): Promise<StoredCommission | null> {
  const forced = await deps.store.get(K.pick(sunday));
  if (forced) {
    const rec = await loadCommission(deps.store, forced);
    if (rec) return rec;
  }
  const [leader] = await rankWeek(deps, sunday);
  return leader?.rec ?? null;
}
