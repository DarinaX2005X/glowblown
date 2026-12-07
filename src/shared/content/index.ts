// Public surface of the shop's content: the customer's note on the order ticket and their reaction
// to the finished piece. Pure data and functions, safe in the inline bundle (no sim runtime import).

export type {
  Customer,
  CustomerId,
  NoteDef,
  OrderFacts,
  OrderNote,
  Reaction,
  ReactionKind,
  ResultFacts,
  WhimKind,
} from './types';
export { REACTION_KINDS } from './types';
export { CUSTOMERS, COMMUNITY_LINES, customerById, linesOf } from './customers';
export { NOTES } from './notes';
export { candidateNotes, hash32, noteFor, reactionFor, reactionKind } from './select';
