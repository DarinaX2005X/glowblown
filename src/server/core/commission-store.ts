// Community orders ("commissions"): the record, how an order is rebuilt from it, and which
// Sunday's vote it enters. Store access only; creation and ranking live in commissions.ts / weekly.ts.

import { addDays, weekday, type DayKey } from '../../shared/day';
import { commissionOrder, GestureLogError, SIM_VERSION, type GestureLog, type Order, type ReplayResult } from '../../shared/sim';
import { Failure } from './errors';
import { K } from './keys';
import type { Store } from './ports';
import { pieceTitle } from './text';

/**
 * A piece a player turned into an order. The author's own gesture log is the proof that the
 * order can be filled: it replays to an intact piece whose silhouette is the target.
 */
export type StoredCommission = {
  cid: string;
  userId: string;
  /** Reddit username of the author, shown as "Order by u/…". */
  by: string;
  /** Day of the order the author blew it on (glass and seed come from there). */
  srcDay: DayKey;
  createdAt: number;
  /** The commission post, set once Reddit accepted it. */
  postId: string | null;
  url: string | null;
  /** The Sunday whose vote this commission enters. */
  sunday: DayKey;
  /** The order of the commission post. Its day is the creation day; master is the author's log. */
  order: Order;
  /** replay(order, order.master): the author's run against his own silhouette (the ghost). */
  masterResult: ReplayResult;
};

/** One commission per player per source day. */
export function commissionId(srcDay: DayKey, userId: string): string {
  return `${srcDay}.${userId}`;
}

/** The Sunday that will feature a commission made on `day`; a Sunday's own commissions wait for the next one. */
export function sundayFor(day: DayKey): DayKey {
  const wd = weekday(day);
  return wd === 6 ? addDays(day, 7) : addDays(day, 6 - wd);
}

export async function loadCommission(store: Store, cid: string): Promise<StoredCommission | null> {
  const raw = await store.get(K.comm(cid));
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw) as StoredCommission;
    return rec.order?.v === SIM_VERSION ? rec : null;
  } catch {
    return null;
  }
}

export async function loadCommissions(store: Store, cids: string[]): Promise<StoredCommission[]> {
  if (cids.length === 0) return [];
  const raw = await store.mGet(cids.map((c) => K.comm(c)));
  const out: StoredCommission[] = [];
  for (const s of raw) {
    if (!s) continue;
    try {
      const rec = JSON.parse(s) as StoredCommission;
      if (rec.order?.v === SIM_VERSION) out.push(rec);
    } catch {
      // A damaged record is skipped; it expires with its TTL.
    }
  }
  return out;
}

/**
 * The order a commission post plays, made by the simulation (it replays the author's log on the
 * source order and refuses a piece that did not come out whole). A Free blow gets a name from its
 * proportions instead of the simulation's generic one.
 */
export function buildCommissionOrder(source: Order, log: GestureLog, author: string, day: DayKey): Order {
  try {
    const order = commissionOrder(source, log, day, author);
    if (source.kind === 'free') order.title = pieceTitle(order.target);
    return order;
  } catch (error) {
    if (error instanceof GestureLogError) {
      throw new Failure('bad_request', 'Only a whole piece of a decent size can become an order.');
    }
    throw error;
  }
}

/**
 * The same order under another day (a Sunday): the simulation re-dates it from the author's own
 * log, so the day-dependent labels (festive week, signs) are right for the new day.
 */
export function retagOrder(order: Order, day: DayKey): Order {
  return commissionOrder(order, order.master, day, order.author ?? 'a player');
}
