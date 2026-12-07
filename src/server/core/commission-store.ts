// Community orders ("commissions"): the record, how an order is rebuilt from it, and which
// Sunday's vote it enters. Store access only; creation and ranking live in commissions.ts / weekly.ts.

import { addDays, dayNumber, weekday, type DayKey } from '../../shared/day';
import { SIM_VERSION, type GestureLog, type Order, type QuantProfile, type ReplayResult } from '../../shared/sim';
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
 * The order a commission post plays: the source order (glass, seed, stripes, casing, signs) with the
 * author's piece as the target and the author's own log as the master. `par` is filled by the caller
 * from replay(order, order.master). Swap point for the simulation's own commissionOrder.
 */
export function buildCommissionOrder(
  source: Order,
  log: GestureLog,
  target: QuantProfile,
  author: string,
  day: DayKey
): Order {
  return {
    ...source,
    kind: 'commission',
    theme: 'commission',
    author,
    day,
    dayNumber: dayNumber(day),
    title: source.kind === 'free' ? pieceTitle(target) : source.title,
    target,
    conditions: [],
    par: { score: 0, timeTicks: 0, reheats: 0, matchPm: 0 },
    master: { ...log, day },
  };
}

/**
 * The same order under another day tag (a Sunday). Everything the simulation reads (glass, seed,
 * target, conditions, master) is copied; only the day, which the log tag check needs, changes.
 */
export function retagOrder(order: Order, day: DayKey): Order {
  return {
    ...order,
    day,
    dayNumber: dayNumber(day),
    master: { ...order.master, day },
  };
}
