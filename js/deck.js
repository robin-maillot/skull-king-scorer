/* Card model, deck construction, and legal-move rules for Skull King.
 *
 * DOM-free and state-free: importable from a page, a Web Worker, or Node.
 *
 * A card is a plain object so it survives structuredClone (worker messages)
 * and JSON (localStorage) without any rehydration step:
 *   number  { k: 'num', suit, rank, id }
 *   special { k: 'escape'|'pirate'|'mermaid'|'skullking'|'tigress', id }
 */

import { makeRng, shuffle } from './rng.js';

export const COLOUR_SUITS = ['green', 'yellow', 'purple'];
export const SUITS = [...COLOUR_SUITS, 'black'];
export const MAX_RANK = 14;

/* How many of each special the deck holds. */
const SPECIAL_COUNTS = {
  escape: 5, pirate: 5, mermaid: 2, skullking: 1, tigress: 1
};

/* Optional extras. None of them can ever win a trick; each changes how the
 * trick resolves. See js/trick.js. */
const SEA_CREATURE_COUNTS = { kraken: 1, whale: 1, shrimp: 1 };

export const SEA_CREATURE_KINDS = Object.keys(SEA_CREATURE_COUNTS);

function countsFor(seaCreatures) {
  return seaCreatures
    ? { ...SPECIAL_COUNTS, ...SEA_CREATURE_COUNTS }
    : SPECIAL_COUNTS;
}

export function deckSize({ seaCreatures = false } = {}) {
  return SUITS.length * MAX_RANK
    + Object.values(countsFor(seaCreatures)).reduce((a, b) => a + b, 0);
}

/* Build one card. Ids are canonical, so card('pirate') always has the same id;
 * buildDeck suffixes duplicates to keep every card in a deck distinct. */
export function card(k, suit, rank) {
  if (k === 'num') return { k, suit, rank, id: `${suit}-${rank}` };
  return { k, id: k };
}

export function buildDeck({ seaCreatures = false } = {}) {
  const deck = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= MAX_RANK; rank++) deck.push(card('num', suit, rank));
  }
  for (const [k, n] of Object.entries(countsFor(seaCreatures))) {
    for (let i = 1; i <= n; i++) {
      deck.push(n === 1 ? card(k) : { ...card(k), id: `${k}-${i}` });
    }
  }
  return deck;
}

export function isNumber(c) { return c.k === 'num'; }
export function isSpecial(c) { return c.k !== 'num'; }

/* The Tigress is declared Pirate or Escape as it is played; everything else
 * simply is what it is. */
export function effectiveKind(c, tigressAs) {
  if (c.k !== 'tigress') return c.k;
  return tigressAs === 'escape' ? 'escape' : 'pirate';
}

/* The lead suit is set by the first *number* card in the trick. Escapes and
 * specials set nothing, so a Pirate or Skull King lead leaves the trick
 * suitless and every hand fully legal. */
export function leadSuitOf(trick) {
  for (const played of trick) {
    const c = played.card || played;
    if (isNumber(c)) return c.suit;
  }
  return null;
}

/* Cards from `hand` that may legally be played into `trick`.
 * `trick` is the cards played so far in order, either bare cards or
 * { card, ... } entries as the engine records them. */
export function legalMoves(hand, trick) {
  const lead = leadSuitOf(trick);
  if (!lead) return hand.slice();
  const canFollow = hand.some((c) => isNumber(c) && c.suit === lead);
  if (!canFollow) return hand.slice();
  return hand.filter((c) => isSpecial(c) || c.suit === lead);
}

const SPECIAL_LABELS = {
  escape: 'Escape', pirate: 'Pirate', mermaid: 'Mermaid',
  skullking: 'Skull King', tigress: 'Tigress',
  kraken: 'Kraken', whale: 'White Whale', shrimp: 'Tiny Shrimp'
};

export function cardLabel(c) {
  return isNumber(c) ? String(c.rank) : SPECIAL_LABELS[c.k];
}

/* ---------- hand sorting ---------- */

/* Display order bands, weakest to strongest: escapes, the three colour suits,
 * black trump, then the specials. Winners collect on the right and junk on the
 * left, with same-suit runs together -- which is what you need when working out
 * whether you can follow suit. */
const COLOUR_ORDER = { green: 0, yellow: 1, purple: 2 };
const SPECIAL_ORDER = { tigress: 0, mermaid: 1, pirate: 2, skullking: 3 };
const SEA_CREATURE_ORDER = { kraken: 0, whale: 1, shrimp: 2 };

/* Bands, left to right: escapes, sea creatures, the three colour suits, black
 * trump, then the winning specials. Everything that cannot take a trick
 * gathers on the left, where the junk lives. */
function bandOf(c) {
  if (c.k === 'escape') return 0;
  if (SEA_CREATURE_ORDER[c.k] !== undefined) return 1;
  if (isNumber(c)) return c.suit === 'black' ? 6 : 2 + COLOUR_ORDER[c.suit];
  return 7;
}

function withinBand(a, b) {
  if (isNumber(a) && isNumber(b)) return a.rank - b.rank;
  if (SEA_CREATURE_ORDER[a.k] !== undefined && SEA_CREATURE_ORDER[b.k] !== undefined) {
    return SEA_CREATURE_ORDER[a.k] - SEA_CREATURE_ORDER[b.k];
  }
  if (isSpecial(a) && isSpecial(b)) {
    return (SPECIAL_ORDER[a.k] || 0) - (SPECIAL_ORDER[b.k] || 0);
  }
  return 0;
}

/* Sort a hand for display. Returns a new array; the input is untouched.
 *
 * This is a view concern only. Engine hands stay in dealt order, because
 * legalMoves(...)[0] is the runner's illegal-action fallback and part of what
 * makes a seeded match replay identically. */
export function sortHand(hand) {
  return hand.slice().sort((a, b) => bandOf(a) - bandOf(b) || withinBand(a, b));
}

/* ---------- weighted dealing (high seas) ---------- */

/* How much more likely each creature is to be dealt, hottest first. The last
 * one keeps its ordinary chance, which dealWithWeights leaves untouched. */
export const HIGH_SEAS_WEIGHTS = [2, 1.5, 1];

/* Which creature runs hot this round. Derived from (seed, round) so a match
 * replays identically and "Rematch (same deal)" keeps its meaning. */
export function roundWeights(seed, round) {
  const rng = makeRng(seed * 7919 + round * 104729);
  const kinds = shuffle(SEA_CREATURE_KINDS, rng);
  const weights = {};
  HIGH_SEAS_WEIGHTS.forEach((w, i) => { weights[kinds[i]] = w; });
  return weights;
}

/* Shuffle, then bend the odds that specific cards land in the dealt portion.
 *
 * A uniform shuffle gives every card the same chance p = dealtCount / deck.length
 * of being dealt. A card with weight w should instead appear with probability
 * w * p. It is already in with probability p, so pulling it in from the
 * remaining (1 - p) of cases with probability (t - p) / (1 - p) makes the total
 * come out at exactly t:
 *
 *     p + (1 - p) * (t - p) / (1 - p)  =  t
 *
 * Cards swapped out are never other weighted cards, so pulling one in cannot
 * quietly evict another and break its guarantee.
 *
 * Returns the whole deck reordered; the caller deals from the front as usual.
 */
export function dealWithWeights(deck, dealtCount, weights, rng) {
  const out = shuffle(deck, rng);
  const kinds = Object.keys(weights || {});
  if (!kinds.length || dealtCount <= 0 || dealtCount >= out.length) return out;

  const p = dealtCount / out.length;
  const weighted = new Set(kinds);

  /* Heaviest first, so the scarcest swap-out room goes to the biggest boost. */
  for (const kind of kinds.slice().sort((a, b) => weights[b] - weights[a])) {
    const target = Math.min(1, weights[kind] * p);
    if (target <= p) continue;                     /* weight 1: leave it alone */

    const at = out.findIndex((c) => c.k === kind);
    if (at === -1) continue;                       /* not in this deck */
    if (at < dealtCount) continue;                 /* already dealt */

    const chance = (target - p) / (1 - p);
    if (rng() >= chance) continue;

    /* Swap with a dealt card that is not itself weighted. */
    const room = [];
    for (let i = 0; i < dealtCount; i++) if (!weighted.has(out[i].k)) room.push(i);
    if (!room.length) continue;
    const pick = room[Math.floor(rng() * room.length)];
    [out[pick], out[at]] = [out[at], out[pick]];
  }

  return out;
}
