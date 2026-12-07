// Choosing the note for an order and the reaction to a result. Deterministic: the same order gives
// the same note on every client and on the server, and the same result gives the same line. The
// order decides what is true (shape, glass, stripes, whims), the day only breaks ties.

import type { ColorKey, Stripes } from '../sim/types';
import { communityCustomer, customerById, FREE_WHOLE_LINES, linesOf } from './customers';
import { NOTES } from './notes';
import type {
  NoteDef,
  OrderFacts,
  OrderNote,
  Reaction,
  ReactionKind,
  ResultFacts,
  WhimKind,
} from './types';

/** 32-bit FNV-1a, integers only (the same on every engine). */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const COLOR_WORD: Record<ColorKey, string> = {
  clear: 'clear',
  sea: 'sea green',
  cobalt: 'cobalt',
  amber: 'amber',
  ruby: 'ruby red',
  smoke: 'smoke grey',
  opal: 'opal',
};

const COUNT_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

function stripesPhrase(s: Stripes): string {
  const n = COUNT_WORD[s.count] ?? String(s.count);
  return `${n} ${COLOR_WORD[s.color]} ${s.count === 1 ? 'stripe' : 'stripes'}`;
}

/** Fills {stripes}, {casing}, {author} and {title}; a token without data is left out of the choice earlier. */
function fill(text: string, o: OrderFacts): string {
  return text.replace(/\{(\w+)\}/g, (_all, name: string) => {
    switch (name) {
      case 'stripes':
        return o.stripes ? stripesPhrase(o.stripes) : 'stripes';
      case 'casing':
        return o.casing ? COLOR_WORD[o.casing.color] : 'colour';
      case 'author':
        return o.author ?? 'someone';
      case 'title':
        return o.title;
      default:
        return '';
    }
  });
}

type Pool = NonNullable<NoteDef['use']>;

function poolOf(o: OrderFacts): Pool {
  if (o.kind === 'apprentice') return 'apprentice';
  if (o.kind === 'free') return 'free';
  if (o.kind === 'commission' && o.author) return 'commission';
  return 'daily';
}

/** A whim a note can talk about: maxBreaths is only ever "one breath" in the notes. */
function hasWhim(o: OrderFacts, kind: WhimKind): boolean {
  return o.conditions.some((c) => c.kind === kind && (c.kind !== 'maxBreaths' || c.n === 1));
}

/** How well a note fits the order; -1 when it must not be shown. */
function fitOf(n: NoteDef, o: OrderFacts, pool: Pool): number {
  if ((n.use ?? 'daily') !== pool) return -1;
  let s = 0;
  if (n.themes) {
    if (!n.themes.includes(o.theme)) return -1;
    s += 3;
  }
  if (n.shapes) {
    if (!n.shapes.includes(o.shape)) return -1;
    s += 2;
  }
  if (n.glass) {
    if (!n.glass.includes(o.glass)) return -1;
    s += 1;
  }
  if (n.stripes !== undefined) {
    if (n.stripes !== (o.stripes !== null)) return -1;
    s += 1;
  }
  if (n.casing !== undefined) {
    if (n.casing !== (o.casing !== null)) return -1;
    s += 1;
  }
  if (n.festive !== undefined) {
    if (n.festive !== o.festive) return -1;
    s += 1;
  }
  for (const w of n.whims ?? []) {
    if (!hasWhim(o, w)) return -1;
    s += 5;
  }
  if (n.text.includes('{stripes}') && !o.stripes) return -1;
  if (n.text.includes('{casing}') && !o.casing) return -1;
  if (n.text.includes('{author}') && !o.author) return -1;
  return s;
}

/** The notes that may be shown for this order, best fit first (for tests and tools). */
export function candidateNotes(o: OrderFacts): { note: NoteDef; fit: number }[] {
  const pool = poolOf(o);
  const out: { note: NoteDef; fit: number }[] = [];
  for (const note of NOTES) {
    const fit = fitOf(note, o, pool);
    if (fit >= 0) out.push({ note, fit });
  }
  return out.sort((a, b) => b.fit - a.fit || (a.note.id < b.note.id ? -1 : 1));
}

/**
 * The note for the ticket: a customer says why the piece is wanted and, if the order has a whim,
 * why it matters to them. Among the notes that fit best the day picks one.
 */
export function noteFor(o: OrderFacts): OrderNote {
  const cands = candidateNotes(o);
  const best = cands[0];
  if (!best) throw new Error(`No note for order ${o.day} (${o.kind}, ${o.shape})`);
  let near = cands.filter((c) => c.fit >= best.fit - 1);
  // The day picks a customer first, evenly among those who have something true to say about this
  // order, and then one of that customer's notes. Picking the note directly would favour whoever
  // wrote the most notes. Sunday's house order is the shop's own, so the gaffer speaks if he can.
  const who = [...new Set(near.map((c) => c.note.by))].sort();
  const ferroSunday = o.theme === 'commission' && who.includes('ferro');
  const by = ferroSunday ? 'ferro' : who[hash32(`${o.day}|${o.kind}|who`) % who.length]!;
  near = near.filter((c) => c.note.by === by);
  const pick = near[hash32(`${o.day}|${o.kind}|${o.shape}`) % near.length]!.note;
  const customer = pick.by === 'community' ? communityCustomer(o.author) : customerById(pick.by);
  return { id: pick.id, customer, text: fill(pick.text, o) };
}

// ---------------------------------------------------------------------------------------------
// Reactions
// ---------------------------------------------------------------------------------------------

/** What to add when a whim was missed: said by the shop, so it fits every customer's voice. */
const MISS_CLAUSE: Record<WhimKind, string> = {
  maxReheats: 'It went to the fire more often than the ticket allowed.',
  maxTime: 'It also took longer than the ticket allowed.',
  maxWall: 'The walls came out thicker than the ticket asked for.',
  minTwist: 'The stripes did not turn as often as the ticket asked.',
  maxBreaths: 'More than one breath went into it.',
  minStrike: 'The red did not come all the way.',
};

/** Below this match (permille) a whole piece still reads as the wrong shape (the generator's own limit). */
const LOOSE_BELOW = 800;

export function reactionKind(o: Pick<OrderFacts, 'kind'>, r: Pick<ResultFacts, 'outcome' | 'matchPm' | 'conditions' | 'stars'>): ReactionKind {
  switch (r.outcome) {
    case 'cracked':
    case 'shattered':
    case 'dropped':
    case 'burst':
    case 'unfinished':
      return r.outcome;
    case 'intact':
      if (o.kind === 'free') return 'great';
      if (r.matchPm < LOOSE_BELOW) return 'loose';
      if (r.conditions.some((c) => !c)) return 'missed';
      return r.stars >= 3 ? 'great' : 'good';
  }
}

/**
 * The customer's reaction to a finished piece. The customer is the one whose note is on the ticket.
 * The result's hash picks between variants, so blowing the same piece again reads the same line.
 */
export function reactionFor(o: OrderFacts, r: ResultFacts): Reaction {
  const note = noteFor(o);
  const kind = reactionKind(o, r);
  const lines = o.kind === 'free' && kind === 'great' ? FREE_WHOLE_LINES : linesOf(note.customer.id)[kind];
  const variant = hash32(r.hash) % lines.length;
  let text = fill(lines[variant]!, o);
  if (kind === 'missed') {
    const failed = r.conditions.findIndex((c) => !c);
    const cond = failed >= 0 ? o.conditions[failed] : undefined;
    if (cond) text = `${text} ${MISS_CLAUSE[cond.kind]}`;
  }
  return { id: `${note.customer.id}:${kind}:${variant}`, kind, customer: note.customer, text };
}
