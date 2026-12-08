// Orders of the server: the order of a day (generated, or on a community Sunday the week's winning
// commission) and the order a post plays.

import { dayNumber, todayKey, weekday, type DayKey } from '../../shared/day';
import { generateOrder, SIM_VERSION, type Order } from '../../shared/sim';
import { retagOrder } from './commission-store';
import { expiry, K } from './keys';
import type { Deps } from './ports';
import { sundayCommission } from './weekly';

export type OrderAuthor = { username: string; cid: string };
export type DayOrder = { order: Order; by: OrderAuthor | null };

type StoredOrder = { order: Order; by?: OrderAuthor };

function parseStored(raw: string | undefined): StoredOrder | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as StoredOrder;
    return s?.order?.v === SIM_VERSION ? s : null;
  } catch {
    return null;
  }
}

/**
 * The order of `day`, computed once and cached. Sunday takes the best community order of the week
 * (commission records that still have a live post); with none, the generator makes it. A Sunday
 * that has not started yet is not cached: the vote is still open until the day begins.
 */
export async function getDayOrder(deps: Deps, day: DayKey): Promise<DayOrder> {
  const cached = parseStored(await deps.store.get(K.order(day)));
  // The order number follows the current numbering even for orders cached before it changed.
  if (cached) return { order: { ...cached.order, dayNumber: dayNumber(day) }, by: cached.by ?? null };

  let order: Order | null = null;
  let by: OrderAuthor | null = null;
  if (weekday(day) === 6) {
    const rec = await sundayCommission(deps, day);
    if (rec) {
      try {
        order = retagOrder(rec.order, day);
        by = { username: rec.by, cid: rec.cid };
      } catch (error) {
        // A commission the simulation no longer accepts must not take the whole day down.
        console.error(`[orders] community order ${rec.cid} cannot be served on ${day}`, error);
      }
    }
  }
  order ??= generateOrder(day);

  const open = weekday(day) === 6 && day > todayKey(deps.now());
  if (!open) {
    const stored: StoredOrder = by ? { order, by } : { order };
    await deps.store.set(K.order(day), JSON.stringify(stored), { expiration: expiry(deps.now()) });
  }
  return { order, by };
}

export async function getOrder(deps: Deps, day: DayKey): Promise<Order> {
  return (await getDayOrder(deps, day)).order;
}

/** Forget the cached order of a day (a moderator changed the pick before the post was made). */
export async function dropOrder(deps: Deps, day: DayKey): Promise<void> {
  await deps.store.del(K.order(day));
}
