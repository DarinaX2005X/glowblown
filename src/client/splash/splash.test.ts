import { describe, expect, it } from 'vitest';
import { NOTES } from '../../shared/content';
import { dailyPostData, parsePostData, postDataSize, POST_DATA_MAX_BYTES, readExtras } from '../../shared/postdata';
import { generateOrder } from '../../shared/sim';
import { layout, type PieceSize } from './layout';
import { beat, PERIOD } from './timeline';

const SIZES: Array<[number, number]> = [
  [288, 320],
  [320, 320],
  [360, 512],
  [390, 512],
  [512, 320],
  [512, 512],
  [640, 320],
  [640, 512],
  [740, 512],
  [880, 320],
  [880, 512],
];

const PIECES: PieceSize[] = [
  { len: 7.6, r: 3.3 }, // the gather
  { len: 17, r: 7 }, // a round flask
  { len: 24, r: 6.4 }, // a long neck
  { len: 3.2, r: 12.5 }, // a spun plate
];

const inside = (r: { x: number; y: number; w: number; h: number }, w: number, h: number) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 0.5 && r.y + r.h <= h + 0.5;

describe('feed post data', () => {
  it('carries the longest note of the shop within 2 KB, and the feed reads it back', () => {
    const order = generateOrder('2026-12-12');
    const longest = NOTES.reduce((a, n) => (n.text.length > a.length ? n.text : a), '');
    const data = dailyPostData(order, 'a_twenty_char_name__', { by: 'marit', text: `${longest} ${longest}` });
    expect(postDataSize(data)).toBeLessThanOrEqual(POST_DATA_MAX_BYTES);
    const back = readExtras(parsePostData(JSON.parse(JSON.stringify(data))));
    expect(back.note?.by).toBe('marit');
    expect(back.techniques).toEqual(order.techniques.slice(0, 6));
    expect(back.theme).toBe(order.theme);
  });

  it('ignores malformed extras of an old or tampered post', () => {
    const order = generateOrder('2026-12-10');
    const data = { ...dailyPostData(order), note: { by: 3, text: [] }, techniques: ['breath', 'rocket'], stripes: { count: 99, color: 'neon' } };
    const back = readExtras(parsePostData(data));
    expect(back.note).toBeUndefined();
    expect(back.techniques).toEqual(['breath']);
    expect(back.stripes).toBeUndefined();
  });
});

describe('feed post layout', () => {
  for (const mode of ['shop', 'sill'] as const) {
    it(`${mode}: the backdrop covers the post and the papers stay inside it at every feed size`, () => {
      for (const [w, h] of SIZES) {
        for (const p of PIECES) {
          const L = layout(w, h, mode, p);
          expect(L.bg.ox).toBeLessThanOrEqual(0.01);
          expect(L.bg.oy).toBeLessThanOrEqual(0.01);
          expect(L.bg.ox + L.bg.imgW * L.bg.scale).toBeGreaterThanOrEqual(w - 0.01);
          expect(L.bg.oy + L.bg.imgH * L.bg.scale).toBeGreaterThanOrEqual(h - 0.01);
          expect(inside(L.sheet, w, h)).toBe(true);
          expect(L.sheet.h).toBeGreaterThanOrEqual(110);
          if (L.note) expect(inside(L.note, w, h)).toBe(true);
          expect(L.piece.ka).toBeGreaterThan(0);
        }
      }
    });
  }

  it('shop: the piece keeps clear of the order paper', () => {
    for (const [w, h] of SIZES) {
      for (const p of PIECES) {
        const L = layout(w, h, 'shop', p);
        const bottom = L.piece.mouth.y + p.len * L.piece.ka * L.piece.axis.y + p.r * L.piece.kr;
        const overlapsX = L.sheet.x + L.sheet.w > L.piece.mouth.x + p.r * L.piece.kr * 0.3;
        // `bottom` takes the widest radius at the far end, a little more than the piece reaches
        if (overlapsX) expect(bottom, `${w}x${h} ${JSON.stringify(p)} ${JSON.stringify(L.sheet)} ${JSON.stringify(L.piece)}`).toBeLessThanOrEqual(L.sheet.y + 14);
      }
    }
  });
});

describe('Sal in the feed post', () => {
  it('stands whole in the frame and shows over the order on every full-height post', () => {
    for (const [w, h] of SIZES.filter(([, hh]) => hh === 512)) {
      for (const p of PIECES) {
        const L = layout(w, h, 'shop', p);
        const sal = L.sal!;
        // his body fills the crop inside a margin of about an eighth on each side
        const top = sal.y + sal.h * 0.12;
        const bottom = sal.y + sal.h * 0.88;
        expect(sal.x + sal.w * 0.12, `${w}x${h}`).toBeGreaterThanOrEqual(0);
        expect(sal.x + sal.w * 0.88, `${w}x${h}`).toBeLessThanOrEqual(w);
        expect(top).toBeGreaterThanOrEqual(0);
        // over a paper across the foot he shows at least a quarter of the post high
        const shown = L.across ? Math.min(bottom, L.sheet.y) - top : bottom - top;
        expect(shown, `${w}x${h} ${JSON.stringify(sal)} ${JSON.stringify(L.sheet)}`).toBeGreaterThanOrEqual(h * 0.25);
      }
    }
  });
});

describe('the loop', () => {
  it('starts from a hot drop, ends as cold glass, and wraps without a jump', () => {
    const start = beat('order', 0.9);
    expect(start.k).toBe(0);
    expect(start.temp).toBeGreaterThan(900);
    const cold = beat('order', 8);
    expect(cold.k).toBe(1);
    expect(cold.temp).toBeLessThan(100);
    expect(beat('order', PERIOD.order - 0.01).alpha).toBeLessThan(0.05);
    expect(beat('order', 0.01).alpha).toBeLessThan(0.05);
    expect(beat("challenge", 0.9).temp).toBeGreaterThan(800);
    expect(beat('challenge', 5).temp).toBeLessThan(100);
  });
});
