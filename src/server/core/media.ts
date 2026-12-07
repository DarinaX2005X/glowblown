// Piece cards: the client draws the card of a piece on a canvas and sends it here; the server checks
// that it really is a small image and uploads it with media.upload. The only image the app will later
// attach to a post or comment for that player is the one it uploaded for them.

import type { GlassId, QuantProfile } from '../../shared/sim';
import { renderCard, toPngDataUrl } from './card';
import { Failure } from './errors';
import { expiry, K } from './keys';
import { throttle } from './game';
import type { Deps, UploadedImage, Viewer } from './ports';

/** Largest card accepted, in bytes of the decoded image. */
export const MAX_IMAGE_BYTES = 600_000;
const MIN_SIDE = 64;
const MAX_SIDE = 2400;
const UPLOAD_GAP_MS = 4000;

type Decoded = { mime: 'image/png' | 'image/jpeg'; bytes: Uint8Array; width: number; height: number };

function toBytes(base64: string): Uint8Array | null {
  try {
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function pngSize(b: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 33 || sig.some((v, i) => b[i] !== v)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // IHDR must come first: length 13, type "IHDR".
  if (dv.getUint32(8) !== 13 || dv.getUint32(12) !== 0x49484452) return null;
  return { width: dv.getUint32(16), height: dv.getUint32(20) };
}

function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1] ?? 0;
    const len = ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0);
    // Start-of-frame markers carry the size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: ((b[i + 5] ?? 0) << 8) | (b[i + 6] ?? 0), width: ((b[i + 7] ?? 0) << 8) | (b[i + 8] ?? 0) };
    }
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

/** Accepts a data URL or bare base64 of a PNG or JPEG card. Anything else is a bad request. */
export function decodeCard(input: unknown): Decoded {
  if (typeof input !== 'string' || input.length === 0) throw new Failure('bad_request', 'No image was sent.');
  const m = /^data:(image\/[a-z]+);base64,/.exec(input);
  const base64 = m ? input.slice(m[0].length) : input;
  if (base64.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8) throw new Failure('bad_request', 'The picture is too large.');
  const bytes = toBytes(base64);
  if (!bytes || bytes.length === 0) throw new Failure('bad_request', 'The picture could not be read.');
  if (bytes.length > MAX_IMAGE_BYTES) throw new Failure('bad_request', 'The picture is too large.');
  const png = pngSize(bytes);
  const jpeg = png ? null : jpegSize(bytes);
  const size = png ?? jpeg;
  if (!size) throw new Failure('bad_request', 'Only PNG or JPEG cards are accepted.');
  if (size.width < MIN_SIDE || size.height < MIN_SIDE || size.width > MAX_SIDE || size.height > MAX_SIDE) {
    throw new Failure('bad_request', 'The picture has the wrong size.');
  }
  return { mime: png ? 'image/png' : 'image/jpeg', bytes, ...size };
}

export function toDataUrl(card: Decoded): string {
  let bin = '';
  for (const b of card.bytes) bin += String.fromCharCode(b);
  return `data:${card.mime};base64,${btoa(bin)}`;
}

export async function uploadCard(deps: Deps, viewer: Viewer, image: unknown): Promise<UploadedImage> {
  if (!viewer.userId) throw new Failure('not_logged_in', 'Log in to Reddit to share a card.');
  const card = decodeCard(image);
  await throttle(deps, 'image', viewer, UPLOAD_GAP_MS, 'One card at a time. Try again in a few seconds.');
  let asset: UploadedImage;
  try {
    asset = await deps.reddit.uploadImage(toDataUrl(card));
  } catch (error) {
    console.error('[image] upload failed', error);
    throw new Failure('not_allowed', 'Reddit did not take the picture. Nothing was posted.');
  }
  await deps.store.set(K.image(viewer.userId), asset.mediaUrl, { expiration: expiry(deps.now(), 3600) });
  return asset;
}

/**
 * The server's own card of an order's silhouette, uploaded as the share image of a post whose player
 * did not bring a card. Best effort: a post without a preview image beats no post.
 */
export async function silhouetteCard(deps: Deps, profile: QuantProfile, glass: GlassId): Promise<string | undefined> {
  try {
    const asset = await deps.reddit.uploadImage(toPngDataUrl(renderCard(profile, glass)));
    return asset.mediaUrl;
  } catch (error) {
    console.warn('[card] share image skipped', error);
    return undefined;
  }
}

/**
 * The mediaUrl a request may attach: only the card this player uploaded through /api/image.
 * Undefined input means no image; any other value is refused so the app never posts a link a client invented.
 */
export async function ownedImage(deps: Deps, viewer: Viewer, url: unknown): Promise<string | undefined> {
  if (url === undefined || url === null || url === '') return undefined;
  if (typeof url !== 'string' || !viewer.userId) throw new Failure('bad_request', 'Unknown picture.');
  const mine = await deps.store.get(K.image(viewer.userId));
  if (mine !== url) throw new Failure('bad_request', 'That picture expired. Share the card again.');
  return url;
}
