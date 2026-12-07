// A share card drawn on the server: the order's silhouette in glass on the workshop's dark field, as a
// PNG. Used as the preview image of posts when the player's own card (drawn by the client canvas)
// is not there. Pure code over bytes: no fonts, no canvas, same picture for the same profile.

import { deflateSync } from 'node:zlib';
import { GLASS_INFO, PROFILE_MAX_LENGTH, PROFILE_MAX_RADIUS, PROFILE_MAX_WALL, type ColorKey, type GlassId, type QuantProfile } from '../../shared/sim';

export const CARD_WIDTH = 640;
export const CARD_HEIGHT = 336;

/** Glass colours of the kit (DESIGN.md "Цвета стекла заказа"), plus opal. */
const GLASS_RGB: Record<ColorKey, [number, number, number]> = {
  clear: [0xcd, 0xee, 0xe2],
  sea: [0x7f, 0xd8, 0xb8],
  cobalt: [0x6f, 0x93, 0xff],
  amber: [0xf2, 0xa6, 0x46],
  ruby: [0xff, 0x5d, 0x78],
  smoke: [0xae, 0xb4, 0xbf],
  opal: [0xe9, 0xe3, 0xf3],
};

const FIELD: [number, number, number] = [0x16, 0x10, 0x0e];
const FIELD_DEEP: [number, number, number] = [0x0e, 0x0a, 0x09];
const STEEL: [number, number, number] = [0x8b, 0x90, 0x98];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Encodes 8-bit RGB rows as a PNG. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const rows = new Uint8Array((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    rows[y * (width * 3 + 1)] = 0; // filter: none
    rows.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  const parts = [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Linear lookup of a per-sample array at a fractional index. */
function at(values: number[], index: number): number {
  const i = Math.max(0, Math.min(values.length - 1, index));
  const lo = Math.floor(i);
  const hi = Math.min(values.length - 1, lo + 1);
  return mix(values[lo] ?? 0, values[hi] ?? 0, i - lo);
}

/**
 * The piece lying along the pipe: the pipe comes in from the left, the glass grows to the right.
 * Cold glass seen through its own wall: the body is nearly clear, the wall and rim carry the colour,
 * one window highlight runs along the top, a warm glow from the furnace sits behind it.
 */
export function renderCard(profile: QuantProfile, glass: GlassId): Uint8Array {
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const px = new Uint8Array(W * H * 3);
  const tint = GLASS_RGB[GLASS_INFO[glass].color];
  const lengthCm = Math.max(4, (profile.len / 255) * PROFILE_MAX_LENGTH);
  const maxR = Math.max(1.5, (Math.max(...profile.r, 1) / 255) * PROFILE_MAX_RADIUS);
  const axisY = H * 0.54;
  const left = W * 0.2;
  const scale = Math.min((W * 0.7) / lengthCm, (H * 0.6) / (2 * maxR));
  const samples = profile.r.length - 1;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // Field: dark, a cool light high left, the furnace low right.
      const cool = Math.exp(-(((x - W * 0.15) / (W * 0.45)) ** 2 + ((y - H * 0.05) / (H * 0.6)) ** 2));
      const warm = Math.exp(-(((x - W * 0.95) / (W * 0.4)) ** 2 + ((y - H * 1.0) / (H * 0.55)) ** 2));
      const depth = y / H;
      let r = mix(FIELD[0], FIELD_DEEP[0], depth) + cool * 18 + warm * 120;
      let g = mix(FIELD[1], FIELD_DEEP[1], depth) + cool * 26 + warm * 52;
      let b = mix(FIELD[2], FIELD_DEEP[2], depth) + cool * 44 + warm * 14;

      // The pipe: a steel rod from the left edge to the piece.
      const dyPx = y - axisY;
      const pipeR = 1 * scale;
      if (x < left + 2 && Math.abs(dyPx) < pipeR) {
        const n = Math.sqrt(Math.max(0, 1 - (dyPx / pipeR) ** 2));
        const light = 0.45 + 0.55 * n;
        r = STEEL[0] * light;
        g = STEEL[1] * light;
        b = STEEL[2] * light;
      }

      // The glass.
      const z = (x - left) / scale;
      if (z >= 0 && z <= lengthCm) {
        const k = (z / lengthCm) * samples;
        const radius = (at(profile.r, k) / 255) * PROFILE_MAX_RADIUS;
        const wall = Math.max(0.12, (at(profile.h, k) / 255) * PROFILE_MAX_WALL);
        const d = Math.abs(dyPx) / scale;
        if (radius > 0.05) {
          const cover = clamp01((radius - d) * scale + 0.5);
          if (cover > 0) {
            const rel = clamp01(d / radius);
            const n = Math.sqrt(1 - rel * rel);
            // Wall band: opaque tint; the hollow inside is nearly clear with a faint tint.
            const inWall = d > radius - wall ? 1 : 0;
            const fresnel = (1 - n) ** 2;
            let alpha = inWall ? 0.55 + 0.4 * fresnel : 0.1 + 0.5 * fresnel;
            // Window highlight along the top of the body and a warm second light low on the right.
            const above = dyPx < 0 ? 1 : 0;
            const hl = Math.exp(-(((d / radius - 0.55) / 0.09) ** 2)) * above;
            const hot = Math.exp(-(((d / radius - 0.62) / 0.12) ** 2)) * (1 - above) * 0.45;
            alpha = clamp01(alpha + hl * 0.5);
            const lr = tint[0] * (0.55 + 0.45 * n) + hl * 90 + hot * 255;
            const lg = tint[1] * (0.55 + 0.45 * n) + hl * 90 + hot * 130;
            const lb = tint[2] * (0.55 + 0.45 * n) + hl * 90 + hot * 48;
            alpha *= cover;
            r = mix(r, lr, alpha);
            g = mix(g, lg, alpha);
            b = mix(b, lb, alpha);
          }
        }
      }
      const o = (y * W + x) * 3;
      px[o] = r < 0 ? 0 : r > 255 ? 255 : r;
      px[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      px[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }
  return encodePng(W, H, px);
}

export function toPngDataUrl(png: Uint8Array): string {
  let bin = '';
  for (const byte of png) bin += String.fromCharCode(byte);
  return `data:image/png;base64,${btoa(bin)}`;
}
