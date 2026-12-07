// Content of the shop: customers with their notes on the order ticket and their reactions to the
// finished piece. All of it is written by hand; nothing is generated on the fly. Plain data and pure
// functions, no clocks, no randomness, no runtime import of the simulation, so the inline post can
// use it without pulling the physics into its bundle.

import type { Order, ReplayResult } from '../sim/types';

/** The fields of an order that decide which note fits. A full `Order` satisfies it. */
export type OrderFacts = Pick<
  Order,
  'kind' | 'day' | 'theme' | 'shape' | 'glass' | 'stripes' | 'casing' | 'festive' | 'conditions' | 'title' | 'author'
>;

/** The fields of a result that decide the reaction. A full `ReplayResult` satisfies it. */
export type ResultFacts = Pick<ReplayResult, 'outcome' | 'matchPm' | 'conditions' | 'stars' | 'hash'>;

export type CustomerId =
  | 'marit'
  | 'odile'
  | 'bram'
  | 'dov'
  | 'hester'
  | 'tobias'
  | 'pavel'
  | 'verrier'
  | 'pia'
  | 'aldous'
  | 'lund'
  | 'kit'
  | 'jules'
  | 'ferro'
  | 'community';

/** What the player sees as the sender: "Marit Holm, lighthouse keeper". */
export type Customer = { id: CustomerId; name: string; role: string };

/**
 * How a finished piece lands with the customer.
 * great: whole, close to the order, every whim met (three stars).
 * good: whole and close enough (800 to 899 permille), whims met.
 * loose: whole but far from the shape (under 800 permille).
 * missed: whole and close, but a whim of the customer was not met.
 * cracked, shattered: annealing broke it. dropped: it tore off the pipe. burst: the bubble burst.
 * unfinished: nothing came off the pipe.
 */
export type ReactionKind =
  | 'great'
  | 'good'
  | 'loose'
  | 'missed'
  | 'cracked'
  | 'shattered'
  | 'dropped'
  | 'burst'
  | 'unfinished';

export const REACTION_KINDS: readonly ReactionKind[] = [
  'great',
  'good',
  'loose',
  'missed',
  'cracked',
  'shattered',
  'dropped',
  'burst',
  'unfinished',
];

/** Condition kinds of the order, as in `Order.conditions[i].kind`. */
export type WhimKind = Order['conditions'][number]['kind'];

/** One note for the order ticket. `text` may carry {stripes}, {casing}, {author} and {title}. */
export type NoteDef = {
  id: string;
  by: CustomerId;
  text: string;
  /** Which order the note is for. Default: the daily order (a Sunday house order included). */
  use?: 'daily' | 'apprentice' | 'free' | 'commission';
  themes?: readonly Order['theme'][];
  shapes?: readonly Order['shape'][];
  glass?: readonly Order['glass'][];
  /** true: only orders with coloured stripes, false: only orders without. */
  stripes?: boolean;
  /** true: only orders with a coloured casing, false: only without. */
  casing?: boolean;
  /** true: only in ornament week, false: never in it. */
  festive?: boolean;
  /** The note explains these whims; the order must carry all of them. */
  whims?: readonly WhimKind[];
};

/** What the screens get: a note ready to print. */
export type OrderNote = { id: string; customer: Customer; text: string };

export type Reaction = { id: string; kind: ReactionKind; customer: Customer; text: string };
