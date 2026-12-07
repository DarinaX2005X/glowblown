// Strict decoding of untrusted input (gesture logs from the client, profiles from post data)
// and compact encodings for transport.

import { isDayKey } from '../day';
import {
  FIELD_RANGE,
  FIELDS,
  GestureLogError,
  MAX_EVENTS,
  MAX_TICKS,
  PROFILE_SAMPLES,
  type Field,
  type GestureLog,
  type QuantProfile,
} from './types';

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/** Validates a gesture log received over the network. Throws GestureLogError with a short reason. */
export function decodeLog(raw: unknown): GestureLog {
  if (!raw || typeof raw !== 'object') throw new GestureLogError('log must be an object');
  const obj = raw as Record<string, unknown>;
  if (!isInt(obj.v)) throw new GestureLogError('missing version');
  if (!isDayKey(obj.day)) throw new GestureLogError('bad day');
  if (!isInt(obj.endTick) || obj.endTick < 0 || obj.endTick > MAX_TICKS) {
    throw new GestureLogError('bad endTick');
  }
  const ev = obj.ev;
  if (!Array.isArray(ev) || ev.length % 3 !== 0) throw new GestureLogError('ev must be flat triples');
  if (ev.length > MAX_EVENTS * 3) throw new GestureLogError('too many events');
  let last = 0;
  for (let i = 0; i < ev.length; i += 3) {
    const tick: unknown = ev[i];
    const field: unknown = ev[i + 1];
    const value: unknown = ev[i + 2];
    if (!isInt(tick) || tick < last || tick > obj.endTick) throw new GestureLogError('bad tick');
    if (!isInt(field) || field < 0 || field >= FIELDS.length) throw new GestureLogError('bad field');
    const [lo, hi] = FIELD_RANGE[FIELDS[field] as Field];
    if (!isInt(value) || value < lo || value > hi) throw new GestureLogError('bad value');
    last = tick;
  }
  return { v: obj.v, day: obj.day, ev: ev.slice() as number[], endTick: obj.endTick };
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function base64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const PROFILE_BYTES = 1 + PROFILE_SAMPLES * 2;

/** Length byte, then 64 radii, then 64 wall thicknesses, base64: 172 characters. Used in post data. */
export function encodeProfile(p: QuantProfile): string {
  const bytes = new Uint8Array(PROFILE_BYTES);
  bytes[0] = p.len;
  for (let i = 0; i < PROFILE_SAMPLES; i++) {
    bytes[1 + i] = p.r[i] ?? 0;
    bytes[1 + PROFILE_SAMPLES + i] = p.h[i] ?? 0;
  }
  return bytesToBase64(bytes);
}

export function decodeProfile(b64: unknown): QuantProfile | null {
  if (typeof b64 !== 'string' || b64.length > 200) return null;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(b64);
  } catch {
    return null;
  }
  if (bytes.length !== PROFILE_BYTES) return null;
  return {
    len: bytes[0]!,
    r: Array.from(bytes.subarray(1, 1 + PROFILE_SAMPLES)),
    h: Array.from(bytes.subarray(1 + PROFILE_SAMPLES)),
  };
}

/** Checks a profile that arrived as JSON (stored orders, API bodies). */
export function isQuantProfile(p: unknown): p is QuantProfile {
  if (!p || typeof p !== 'object') return false;
  const q = p as Record<string, unknown>;
  const bytes = (a: unknown) =>
    Array.isArray(a) && a.length === PROFILE_SAMPLES && a.every((v) => isInt(v) && v >= 0 && v <= 255);
  return isInt(q.len) && q.len >= 0 && q.len <= 255 && bytes(q.r) && bytes(q.h);
}

export function quantize(value: number, max: number): number {
  const q = Math.round((value / max) * 255);
  return q < 0 ? 0 : q > 255 ? 255 : q;
}

/** Rounds and clamps a live input to the integer the log will carry. The sim only ever sees this. */
export function quantizeField(field: Field, value: number): number {
  const [lo, hi] = FIELD_RANGE[field];
  if (field === 'jacks' && value < 0) return -1;
  if (hi === 1) return value > 0 ? 1 : 0;
  const q = Math.round(value);
  return q < lo ? lo : q > hi ? hi : q;
}
