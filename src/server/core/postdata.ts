// Post data helpers of the server; the definitions live in src/shared/postdata.ts.

import type { Order } from '../../shared/sim/types';
import type { PostData } from '../../shared/api';
import { dailyPostData, parsePostData } from '../../shared/postdata';

export { POST_DATA_MAX_BYTES, commissionPostData, postDataSize } from '../../shared/postdata';

export function dailyPostDataFor(order: Order, by: string | null): PostData {
  return dailyPostData(order, by);
}

/** Accepts well-formed post data of a known kind (daily, challenge, commission); anything else is null. */
export const parsePostDataNext = parsePostData;
