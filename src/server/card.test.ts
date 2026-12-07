import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { generateOrder } from '../shared/sim';
import { CARD_HEIGHT, CARD_WIDTH, renderCard, toPngDataUrl } from './core/card';
import { decodeCard } from './core/media';
import { dailyPost, T0, world } from './test-world';

/** Pixels of an RGB PNG written by encodePng (filter 0 on every row). */
function pixels(png: Uint8Array): Uint8Array {
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let at = 8;
  const idat: Uint8Array[] = [];
  while (at < png.length) {
    const len = dv.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (type === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rowLen = CARD_WIDTH * 3 + 1;
  const out = new Uint8Array(CARD_WIDTH * CARD_HEIGHT * 3);
  for (let y = 0; y < CARD_HEIGHT; y++) out.set(raw.subarray(y * rowLen + 1, (y + 1) * rowLen), y * CARD_WIDTH * 3);
  return out;
}

describe('silhouette card', () => {
  it('is a valid PNG of the share-card size that the upload checks accept', () => {
    const order = generateOrder('2026-12-12');
    const png = renderCard(order.target, order.glass);
    const card = decodeCard(toPngDataUrl(png));
    expect(card).toMatchObject({ mime: 'image/png', width: CARD_WIDTH, height: CARD_HEIGHT });
    expect(png.length).toBeLessThan(200_000);
  });

  it('draws the glass: the axis differs from the field, and the picture follows the profile', () => {
    const a = generateOrder('2026-12-12');
    const b = generateOrder('2026-12-09');
    const pa = pixels(renderCard(a.target, a.glass));
    const pb = pixels(renderCard(b.target, b.glass));
    const at = (p: Uint8Array, x: number, y: number) => [p[(y * CARD_WIDTH + x) * 3], p[(y * CARD_WIDTH + x) * 3 + 1], p[(y * CARD_WIDTH + x) * 3 + 2]];
    const axis = Math.round(CARD_HEIGHT * 0.54);
    // The pipe sits on the axis at the left edge, bright steel against the dark field above it.
    expect((at(pa, 10, axis)[0] as number) - (at(pa, 10, 20)[0] as number)).toBeGreaterThan(60);
    // A real picture, not a flat one.
    const distinct = new Set<number>();
    for (let i = 0; i < pa.length; i += 3 * 97) distinct.add(((pa[i] as number) << 16) | ((pa[i + 1] as number) << 8) | (pa[i + 2] as number));
    expect(distinct.size).toBeGreaterThan(200);
    // Same profile, same bytes; another day's profile, another picture.
    expect(renderCard(a.target, a.glass)).toEqual(renderCard(a.target, a.glass));
    expect(Buffer.from(pa).equals(Buffer.from(pb))).toBe(false);
  });

  it('is attached to daily posts, and survives Reddit refusing the upload', async () => {
    const w = world();
    const post = await dailyPost(w);
    expect(post.shareImageUrl).toMatch(/^https:\/\/i\.redd\.it\//);
    const upload = w.reddit.uploads.find((u) => u.mediaUrl === post.shareImageUrl);
    expect(decodeCard(upload?.dataUrl)).toMatchObject({ width: CARD_WIDTH, height: CARD_HEIGHT });
    // Reddit refusing the upload does not stop the post: it just has no preview card.
    w.setNow(T0 + 86_400_000);
    w.reddit.failNext.upload = true;
    const next = await dailyPost(w);
    expect(next.shareImageUrl).toBeNull();
  });
});
