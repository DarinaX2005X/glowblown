// "Commission it": a player's finished piece becomes an order posted to the subreddit. The order is
// solvable by construction because the author's own gesture log is its master: it replays to an
// intact piece whose silhouette is the target. The best commission of the week becomes Sunday's order
// (orders.ts); this file creates them, lists the week's contest and removes them with their post.

import { isDayKey, todayKey, weekday, type DayKey } from '../../shared/day';
import {
  decodeLog,
  freeBlowOrder,
  GestureLogError,
  replay,
  SIM_VERSION,
  type GestureLog,
} from '../../shared/sim';
import type {
  CommissionInfo,
  CommissionListItem,
  CommissionRequest,
  CommissionResponse,
  CommissionsResponse,
} from '../contract-next';
import {
  buildCommissionOrder,
  commissionId,
  loadCommission,
  sundayFor,
  type StoredCommission,
} from './commission-store';
import { Failure } from './errors';
import { checkPlayable, throttle } from './game';
import { requireUser } from './guards';
import { expiry, K, TTL_SEC } from './keys';
import { ownedImage, silhouetteCard } from './media';
import { dropOrder, getOrder } from './orders';
import { LOCK_STALE_MS, tryPin } from './pin';
import { commissionPostData } from './postdata';
import type { CreatedThing, Deps, Viewer } from './ports';
import { commissionBody, commissionTitle, talkPrompt } from './text';
import { rankWeek } from './weekly';

function decodeSourceLog(raw: unknown, day: DayKey): GestureLog {
  let log: GestureLog;
  try {
    log = decodeLog(raw);
  } catch (e) {
    if (e instanceof GestureLogError) throw new Failure('bad_request', `Piece rejected: ${e.message}.`);
    throw e;
  }
  if (log.v !== SIM_VERSION) throw new Failure('stale_client', 'The game was updated. Reload the post to keep playing.');
  if (log.day !== day) throw new Failure('bad_request', 'This piece belongs to another day.');
  return log;
}

/** The log to commission: the Free blow the client sent, or the player's stored best of that day. */
async function sourceLog(deps: Deps, userId: string, day: DayKey, sent: unknown): Promise<GestureLog> {
  if (sent !== undefined && sent !== null) return decodeSourceLog(sent, day);
  const raw = await deps.store.get(K.log(day, userId));
  if (!raw) throw new Failure('no_attempt', 'Finish a piece first, or blow freely and commission that.');
  return decodeSourceLog(JSON.parse(raw), day);
}

async function writeRecord(deps: Deps, rec: StoredCommission): Promise<void> {
  await deps.store.set(K.comm(rec.cid), JSON.stringify(rec), { expiration: expiry(deps.now()) });
}

async function dropRecord(deps: Deps, rec: StoredCommission): Promise<void> {
  await deps.store.del(K.comm(rec.cid));
  await deps.store.hDel(K.commissioned(rec.userId), [rec.srcDay]);
  await deps.store.zRem(K.commWeek(rec.sunday), [rec.cid]);
}

export async function createCommission(deps: Deps, viewer: Viewer, body: unknown): Promise<CommissionResponse> {
  const { userId, username } = requireUser(viewer);
  const req = (body ?? {}) as Partial<CommissionRequest>;
  const day = req.day;
  if (!isDayKey(day)) throw new Failure('bad_request', 'Say which day the piece was blown on.');
  checkPlayable(deps, day);
  const { store } = deps;
  const now = deps.now();
  const cid = commissionId(day, userId);
  const mapping = K.commissioned(userId);

  // One commission per piece. The mapping is the lock against a double tap ("pending <ms>") until
  // the post exists, and then names the commission.
  if ((await store.hSetNX(mapping, day, `pending ${now}`)) !== 1) {
    const current = (await store.hGet(mapping, day)) ?? '';
    if (current.startsWith('pending')) {
      if (now - Number(current.slice(8)) < LOCK_STALE_MS) {
        throw new Failure('rate_limited', 'This order is being posted. Try again in a moment.');
      }
    } else {
      const existing = await loadCommission(store, current);
      if (existing?.postId && existing.url) {
        return { ok: true, cid: existing.cid, postId: existing.postId, url: existing.url, title: commissionTitle(existing.order, username), created: false };
      }
    }
    // A lock of a request that died, or a record that expired: take the piece over.
    await store.hSet(mapping, { [day]: `pending ${now}` });
  }
  await store.expire(mapping, TTL_SEC);

  let rec: StoredCommission | null = null;
  try {
    // The cheap checks come first so that a mistake does not use up the player's pause.
    const free = req.log !== undefined && req.log !== null;
    const log = await sourceLog(deps, userId, day, req.log);
    await throttle(deps, 'commission', viewer, 5000, 'Easy on the bench. Try again in a few seconds.');
    // A Free blow is played against the day's free-blow order, a stored attempt against the day's order.
    const srcOrder = free ? freeBlowOrder(day) : await getOrder(deps, day);
    const postDay = todayKey(now);
    // The simulation proves the piece: it must replay to a whole piece of a sane size.
    const order = buildCommissionOrder(srcOrder, log, username, postDay);
    const masterResult = replay(order, order.master);
    if (masterResult.outcome !== 'intact') throw new Failure('server', 'The order could not be proven. Try again.');

    rec = {
      cid,
      userId,
      by: username,
      srcDay: day,
      createdAt: now,
      postId: null,
      url: null,
      sunday: sundayFor(postDay),
      order,
      masterResult,
    };
    await writeRecord(deps, rec);

    const image = (await ownedImage(deps, viewer, req.image)) ?? (await silhouetteCard(deps, order.target, order.glass));
    let post: CreatedThing;
    try {
      post = await deps.reddit.submitUserPost({
        title: commissionTitle(order, username),
        postData: commissionPostData(order, cid, username, masterResult),
        text: commissionBody(order, username, order.target),
        ...(image ? { shareImageUrl: image } : {}),
      });
    } catch (error) {
      console.error('[commission] submit failed', error);
      throw new Failure('not_allowed', 'Reddit did not let the app post for you. Nothing was posted.');
    }
    rec.postId = post.id;
    rec.url = post.url;
    await writeRecord(deps, rec);
    await store.hSet(mapping, { [day]: cid });
    await store.hSet(K.post(post.id), { kind: 'commission', day: postDay, cid, from: userId });
    await store.expire(K.post(post.id), TTL_SEC);
    await store.zAdd(K.commWeek(rec.sunday), { member: cid, score: now });
    await store.expire(K.commWeek(rec.sunday), TTL_SEC);
    await tryPin(deps, post.id, talkPrompt(postDay, username, 'commission'));
    return { ok: true, cid, postId: post.id, url: post.url, title: commissionTitle(order, username), created: true };
  } catch (error) {
    // Nothing was posted: free the piece so the player can try again. Once the post exists the
    // commission stays, whatever went wrong after it.
    if (!rec) await store.hDel(mapping, [day]);
    else if (!rec.postId) await dropRecord(deps, rec);
    throw error;
  }
}

/** What a client needs to show about a commission post or a community Sunday. */
export async function commissionInfo(deps: Deps, rec: StoredCommission, viewer: Viewer): Promise<CommissionInfo> {
  const { store } = deps;
  const postId = rec.postId;
  if (!postId) return { cid: rec.cid, postId: null, by: rec.by, srcDay: rec.srcDay, players: 0, mine: null };
  const [answered, own, mine] = await Promise.all([
    store.zCard(K.answers(postId)),
    store.zScore(K.answers(postId), rec.userId),
    viewer.userId ? store.zScore(K.answers(postId), viewer.userId) : Promise.resolve(undefined),
  ]);
  return {
    cid: rec.cid,
    postId,
    by: rec.by,
    srcDay: rec.srcDay,
    players: Math.max(0, answered - (own === undefined ? 0 : 1)),
    mine: mine ?? null,
  };
}

/** The week's contest: commissions that compete for the coming Sunday, leader first. */
export async function listCommissions(deps: Deps, viewer: Viewer): Promise<CommissionsResponse> {
  const sunday = sundayFor(todayKey(deps.now()));
  const ranked = await rankWeek(deps, sunday);
  const items: CommissionListItem[] = ranked.map((r, i) => ({
    cid: r.rec.cid,
    by: r.rec.by,
    title: r.rec.order.title,
    shape: r.rec.order.shape,
    postId: r.rec.postId as string,
    url: r.rec.url ?? '',
    players: r.players,
    votes: r.votes,
    points: r.points,
    leading: i === 0,
    mine: viewer.userId === r.rec.userId,
  }));
  return { ok: true, sunday, items };
}

function postIdOf(ref: string): string | null {
  const text = ref.trim();
  const direct = /^t3_[a-z0-9]+$/i.exec(text);
  if (direct) return text.toLowerCase();
  const fromUrl = /\/comments\/([a-z0-9]+)/i.exec(text);
  return fromUrl?.[1] ? `t3_${fromUrl[1].toLowerCase()}` : null;
}

/**
 * Moderator choice: put a given commission on a Sunday instead of the vote's winner. Only before
 * that day's post exists, because the post carries the order.
 */
export async function pickCommission(deps: Deps, day: DayKey, postRef: string): Promise<string> {
  if (weekday(day) !== 6) return 'Community orders are served on Sundays. Pick a Sunday.';
  if (day < todayKey(deps.now())) return 'That Sunday is already over.';
  const postId = postIdOf(postRef);
  if (!postId) return 'Paste the link of a community order post.';
  const meta = await deps.store.hGetAll(K.post(postId));
  const rec = meta.kind === 'commission' && meta.cid ? await loadCommission(deps.store, meta.cid) : null;
  if (!rec) return 'That post is not a community order of this subreddit.';
  const daily = await deps.store.hGetAll(K.daily(day));
  if (daily.postId) return `The post of ${day} already exists. Delete it first, then pick again.`;
  await deps.store.set(K.pick(day), rec.cid, { expiration: expiry(deps.now()) });
  await dropOrder(deps, day);
  return `${day} will serve the order of u/${rec.by}.`;
}

/** Records scoped to a commission, removed when its post is deleted. */
export async function cleanupCommission(deps: Deps, cid: string): Promise<void> {
  const rec = await loadCommission(deps.store, cid);
  if (rec) await dropRecord(deps, rec);
  else await deps.store.del(K.comm(cid));
}
