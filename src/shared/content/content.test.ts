import { describe, expect, it } from 'vitest';
import { addDays } from '../day';
import { apprenticeOrder, freeBlowOrder, generateOrder, isFestive, replay, type Condition, type Order } from '../sim';
import type { ReplayResult } from '../sim/types';
import {
  candidateNotes,
  COMMUNITY_LINES,
  CUSTOMERS,
  customerById,
  linesOf,
  noteFor,
  NOTES,
  reactionFor,
  reactionKind,
  REACTION_KINDS,
  type OrderFacts,
} from './index';
import { FREE_WHOLE_LINES } from './customers';
import { hash32 } from './select';

const FIRST_DAY = '2026-12-08';
const DAYS = 60;

/** Everything that must never reach a player's screen (copy rules of the project). */
const BANNED: [RegExp, string][] = [
  [/[—–!]/, 'dash or exclamation mark'],
  [/ - /, 'dash as punctuation'],
  [/\p{Extended_Pictographic}/u, 'emoji'],
  [/\b(magic|seamless|effortless|revolutionary|superpower)\b/i, 'hype word'],
  [/glory hole/i, 'forbidden term'],
  [/\bnot (just|only|merely|simply)\b/i, 'contrast formula'],
  [/\{|\}/, 'unfilled token'],
  [/ {2}/, 'double space'],
];

function allLines(): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const c of CUSTOMERS) {
    for (const k of REACTION_KINDS) for (const t of linesOf(c.id)[k]) out.push({ where: `${c.id}.${k}`, text: t });
  }
  for (const k of REACTION_KINDS) for (const t of COMMUNITY_LINES[k]) out.push({ where: `community.${k}`, text: t });
  for (const t of FREE_WHOLE_LINES) out.push({ where: 'free', text: t });
  return out;
}

function plain(text: string): string {
  return text.replace(/\{(stripes|casing|author|title)\}/g, 'x');
}

function days(n = DAYS): string[] {
  return Array.from({ length: n }, (_v, i) => addDays(FIRST_DAY, i));
}

const orders = new Map<string, Order>();
function orderOf(day: string): Order {
  let o = orders.get(day);
  if (!o) {
    o = generateOrder(day);
    orders.set(day, o);
  }
  return o;
}

describe('the bank of notes and lines', () => {
  it('has at least thirty daily notes with unique ids and known customers', () => {
    const ids = new Set(NOTES.map((n) => n.id));
    expect(ids.size).toBe(NOTES.length);
    expect(NOTES.filter((n) => (n.use ?? 'daily') === 'daily').length).toBeGreaterThanOrEqual(30);
    const known = new Set<string>([...CUSTOMERS.map((c) => c.id), 'community']);
    for (const n of NOTES) expect(known.has(n.by), n.id).toBe(true);
  });

  it('keeps every text short, plain and inside the copy rules', () => {
    for (const n of NOTES) {
      const t = plain(n.text);
      expect(t.length, n.id).toBeLessThanOrEqual(190);
      expect(/^[A-Zu]/.test(t), `${n.id} starts with a capital`).toBe(true);
      expect(/[.?]$/.test(t), `${n.id} ends a sentence`).toBe(true);
      for (const [re, what] of BANNED) {
        if (what === 'unfilled token') continue;
        expect(re.test(t), `${n.id}: ${what}`).toBe(false);
      }
    }
    for (const l of allLines()) {
      const t = plain(l.text);
      expect(t.length, l.where).toBeLessThanOrEqual(150);
      expect(/[.?]$/.test(t), `${l.where} ends a sentence`).toBe(true);
      for (const [re, what] of BANNED) {
        if (what === 'unfilled token') continue;
        expect(re.test(t), `${l.where}: ${what}`).toBe(false);
      }
    }
  });

  it('gives every customer a line for every kind of outcome', () => {
    for (const c of CUSTOMERS) {
      for (const k of REACTION_KINDS) expect(linesOf(c.id)[k].length, `${c.id}.${k}`).toBeGreaterThan(0);
    }
    for (const k of REACTION_KINDS) expect(COMMUNITY_LINES[k].length, `community.${k}`).toBeGreaterThan(0);
  });

  it('only uses a token where the filter guarantees its data', () => {
    for (const n of NOTES) {
      if (n.text.includes('{stripes}')) expect(n.stripes, n.id).toBe(true);
      if (n.text.includes('{casing}')) expect(n.casing, n.id).toBe(true);
      if (n.text.includes('{author}')) expect(n.use, n.id).toBe('commission');
    }
  });
});

describe('the note for an order', () => {
  it('exists for every day of the first two months and is the same on every call', () => {
    for (const day of days()) {
      const o = orderOf(day);
      const a = noteFor(o);
      const b = noteFor(o);
      expect(a, day).toEqual(b);
      expect(a.text.length, day).toBeGreaterThan(20);
      expect(/\{|\}/.test(a.text), day).toBe(false);
    }
  });

  it('talks about the order it sits on: ornament week notes in ornament week and nowhere else', () => {
    for (const day of days()) {
      const o = orderOf(day);
      const def = NOTES.find((n) => n.id === noteFor(o).id)!;
      expect(isFestive(day), day).toBe(o.festive);
      if (def.festive !== undefined) expect(def.festive, `${day} ${def.id}`).toBe(o.festive);
      if (def.shapes) expect(def.shapes, `${day} ${def.id}`).toContain(o.shape);
      if (def.glass) expect(def.glass, `${day} ${def.id}`).toContain(o.glass);
    }
  });

  it('explains the whim of the customer whenever a note for that whim exists', () => {
    let withWhims = 0;
    let explained = 0;
    for (const day of days()) {
      const o = orderOf(day);
      if (o.conditions.length === 0) continue;
      withWhims++;
      const def = NOTES.find((n) => n.id === noteFor(o).id)!;
      const kinds = new Set(o.conditions.map((c) => c.kind));
      if ((def.whims ?? []).some((w) => kinds.has(w))) explained++;
    }
    expect(withWhims).toBeGreaterThan(15);
    expect(explained / withWhims).toBeGreaterThan(0.9);
  });

  it('rarely falls back to the generic notes and does not repeat a customer on neighbouring days', () => {
    let generic = 0;
    let sameCustomer = 0;
    let prev = '';
    for (const day of days()) {
      const n = noteFor(orderOf(day));
      if (n.id.startsWith('ferro-day')) generic++;
      if (n.customer.id === prev) sameCustomer++;
      prev = n.customer.id;
    }
    expect(generic).toBe(0);
    expect(sameCustomer).toBeLessThanOrEqual(5); // 3 of 59 at the time of writing; a new note may move it
  });

  it('has several notes for every shape the generator makes, in both ornament modes where the shape exists', () => {
    const shapes = ['sphere', 'flask', 'longneck', 'teardrop', 'gourd', 'lantern', 'bell', 'plate'] as const;
    // a bell is only ever made with twisting stripes, so its plain order carries them
    const plainOrder = (shape: OrderFacts['shape'], festive: boolean): OrderFacts => {
      const bell = shape === 'bell';
      return {
        ...orderOf(FIRST_DAY),
        shape,
        glass: 'clear',
        stripes: bell ? { count: 3, color: 'amber' } : null,
        casing: null,
        conditions: bell ? [{ kind: 'minTwist', turns: 3 }] : [],
        festive,
        kind: 'daily',
      };
    };
    for (const shape of shapes) {
      expect(candidateNotes(plainOrder(shape, false)).filter((c) => c.fit >= 2).length, shape).toBeGreaterThanOrEqual(2);
    }
    for (const shape of ['ornament', 'icicle', 'gourd', 'flask', 'bell', 'longneck'] as const) {
      expect(candidateNotes(plainOrder(shape, true)).filter((c) => c.fit >= 2).length, `festive ${shape}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('names the stripes of the order by their real count and colour', () => {
    const base = orderOf('2026-12-12');
    const o: OrderFacts = {
      ...base,
      shape: 'longneck',
      festive: false,
      stripes: { count: 3, color: 'cobalt' },
      conditions: [],
    };
    const texts = candidateNotes(o)
      .filter((c) => c.note.text.includes('{stripes}'))
      .map((c) => c.note.id);
    expect(texts.length).toBeGreaterThan(0);
    const n = noteFor({ ...o, day: '2026-12-26' });
    if (n.text.includes('stripes')) expect(n.text).toContain('three cobalt stripes');
  });

  it('serves each of the six whims, so every condition on a ticket can be explained', () => {
    const conds: Condition[] = [
      { kind: 'maxReheats', n: 1 },
      { kind: 'maxTime', ticks: 1200 },
      { kind: 'maxWall', mm10: 30 },
      { kind: 'minTwist', turns: 3 },
      { kind: 'maxBreaths', n: 1 },
      { kind: 'minStrike', pm: 600 },
    ];
    const shapeFor: Record<string, OrderFacts['shape'][]> = {
      maxReheats: ['lantern', 'flask', 'ornament', 'longneck', 'gourd', 'sphere'],
      maxTime: ['sphere', 'teardrop', 'ornament', 'longneck', 'icicle'],
      maxWall: ['sphere', 'plate', 'ornament'],
      minTwist: ['bell', 'longneck'],
      maxBreaths: ['sphere', 'ornament'],
      minStrike: ['lantern'],
    };
    for (const c of conds) {
      for (const shape of shapeFor[c.kind]!) {
        const festive = shape === 'ornament' || shape === 'icicle';
        const o: OrderFacts = {
          ...orderOf(FIRST_DAY),
          shape,
          glass: c.kind === 'minStrike' ? 'ruby' : 'clear',
          stripes: c.kind === 'minTwist' ? { count: 3, color: 'amber' } : null,
          casing: null,
          festive,
          conditions: [c],
        };
        const def = NOTES.find((n) => n.id === noteFor(o).id)!;
        expect(def.whims ?? [], `${c.kind} on ${shape}`).toContain(c.kind);
      }
    }
  });

  it('does not talk about a count of breaths other than one', () => {
    const o: OrderFacts = { ...orderOf(FIRST_DAY), shape: 'sphere', festive: false, conditions: [{ kind: 'maxBreaths', n: 3 }] };
    const def = NOTES.find((n) => n.id === noteFor(o).id)!;
    expect(def.whims ?? []).not.toContain('maxBreaths');
  });

  it('gives the first piece, free blowing and a community order their own voices', () => {
    for (const day of ['2026-12-08', '2026-12-10', '2026-12-20']) {
      const a = noteFor(apprenticeOrder(day));
      expect(a.customer.id).toBe('ferro');
      expect(a.id.startsWith('ferro-app')).toBe(true);
      const f = noteFor(freeBlowOrder(day));
      expect(f.id.startsWith('ferro-free')).toBe(true);
    }
    expect(noteFor(apprenticeOrder('2026-12-10')).id).toBe('ferro-app-3');
    const commission = { ...orderOf('2026-12-13'), kind: 'commission' as const, author: 'molten_rival', title: 'Double gourd' };
    const n = noteFor(commission);
    expect(n.customer).toEqual({ id: 'community', name: 'u/molten_rival', role: 'order from the community' });
    expect(n.text).toContain('u/molten_rival');
  });

  it('puts the shop on a Sunday without a community order', () => {
    const sunday = days().filter((d) => orderOf(d).theme === 'commission');
    expect(sunday.length).toBeGreaterThan(5);
    const byFerro = sunday.filter((d) => noteFor(orderOf(d)).customer.id === 'ferro');
    expect(byFerro.length).toBeGreaterThanOrEqual(sunday.length - 3);
    // when the shop has no note for the whim of the day, the regular who has one speaks instead
    for (const d of sunday) {
      const n = noteFor(orderOf(d));
      const def = NOTES.find((x) => x.id === n.id)!;
      const kinds = orderOf(d).conditions.map((c) => c.kind);
      if (n.customer.id !== 'ferro') expect(def.whims ?? [], d).not.toEqual([]);
      expect(kinds.length === 0 || (def.whims ?? []).some((w) => kinds.includes(w)) || n.customer.id === 'ferro', d).toBe(true);
    }
  });
});

describe('the reaction to a result', () => {
  const base: ReplayResult = {
    v: 1,
    outcome: 'intact',
    matchPm: 950,
    wallPm: 800,
    timeTicks: 1800,
    reheats: 1,
    conditions: [],
    stars: 3,
    score: 1,
    profile: { len: 0, r: [], h: [] },
    hash: 'c4fa7d48',
  };
  const order = orderOf('2026-12-09');

  it('maps every outcome to a kind', () => {
    const k = (r: Partial<ReplayResult>) => reactionKind(order, { ...base, ...r });
    expect(k({})).toBe('great');
    expect(k({ matchPm: 850, stars: 2 })).toBe('good');
    expect(k({ matchPm: 700, stars: 1 })).toBe('loose');
    expect(k({ conditions: [false], stars: 2 })).toBe('missed');
    expect(k({ outcome: 'cracked', stars: 0 })).toBe('cracked');
    expect(k({ outcome: 'shattered', stars: 0 })).toBe('shattered');
    expect(k({ outcome: 'dropped', stars: 0, matchPm: 0 })).toBe('dropped');
    expect(k({ outcome: 'burst', stars: 0, matchPm: 0 })).toBe('burst');
    expect(k({ outcome: 'unfinished', stars: 0, matchPm: 0 })).toBe('unfinished');
  });

  it('answers in the voice of the customer on the ticket, and the same way for the same piece', () => {
    const note = noteFor(order);
    for (const kind of REACTION_KINDS) {
      const r: Partial<ReplayResult> =
        kind === 'great' ? {} : kind === 'good' ? { matchPm: 850, stars: 2 } : kind === 'loose' ? { matchPm: 600, stars: 1 }
        : kind === 'missed' ? { conditions: [false], stars: 2 } : { outcome: kind, stars: 0, matchPm: 0 };
      const a = reactionFor({ ...order, conditions: kind === 'missed' ? [{ kind: 'maxReheats', n: 1 }] : [] }, { ...base, ...r });
      const b = reactionFor({ ...order, conditions: kind === 'missed' ? [{ kind: 'maxReheats', n: 1 }] : [] }, { ...base, ...r });
      expect(a).toEqual(b);
      expect(a.kind).toBe(kind);
      expect(a.customer.id).toBe(note.customer.id);
      expect(a.text.length).toBeGreaterThan(10);
    }
  });

  it('names the missed whim after the customer has spoken', () => {
    const o: Order = { ...order, conditions: [{ kind: 'maxReheats', n: 1 }, { kind: 'maxTime', ticks: 1200 }] };
    const r = reactionFor(o, { ...base, conditions: [true, false], stars: 2 });
    expect(r.kind).toBe('missed');
    expect(r.text).toContain('longer than the ticket allowed');
    expect(r.text).not.toContain('fire more often');
  });

  it('offers a second line for the failures a player meets most, picked by the result', () => {
    const o = orderOf('2026-12-12');
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      seen.add(reactionFor(o, { ...base, outcome: 'cracked', stars: 0, hash: hash32(`h${i}`).toString(16) }).text);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('writes the reaction for a community order with the author in it', () => {
    const o = { ...orderOf('2026-12-13'), kind: 'commission' as const, author: 'molten_rival', conditions: [] };
    for (const outcome of ['cracked', 'burst', 'dropped', 'shattered', 'unfinished'] as const) {
      const r = reactionFor(o, { ...base, outcome, stars: 0, matchPm: 0 });
      expect(r.customer.name).toBe('u/molten_rival');
      expect(r.text).toContain('u/molten_rival');
      expect(/\{|\}/.test(r.text)).toBe(false);
    }
  });

  it('thanks a whole free-blown piece without comparing it with a shape', () => {
    const free = freeBlowOrder('2026-12-12');
    const r = reactionFor(free, { ...base, matchPm: 0, stars: 1, conditions: [] });
    expect(r.kind).toBe('great');
    expect(FREE_WHOLE_LINES).toContain(r.text);
  });

  it('reads the real par run of the master as a great piece', () => {
    for (const day of days(14)) {
      const o = orderOf(day);
      const res = replay(o, o.master);
      expect(reactionKind(o, res), day).toBe('great');
      expect(reactionFor(o, res).customer.id).toBe(noteFor(o).customer.id);
    }
  });

  it('keeps every customer on file with a name and a role', () => {
    for (const c of CUSTOMERS) {
      expect(customerById(c.id)).toEqual(c);
      expect(c.name.length).toBeGreaterThan(3);
      expect(c.role.length).toBeGreaterThan(3);
    }
  });
});
