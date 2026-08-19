/* Card model, deck construction, and legal-move rules for Skull King.
 *
 * DOM-free and state-free: importable from a page, a Web Worker, or Node.
 *
 * A card is a plain object so it survives structuredClone (worker messages)
 * and JSON (localStorage) without any rehydration step:
 *   number  { k: 'num', suit, rank, id }
 *   special { k: 'escape'|'pirate'|'mermaid'|'skullking'|'tigress', id }
 */

export const COLOUR_SUITS = ['green', 'yellow', 'purple'];
export const SUITS = [...COLOUR_SUITS, 'black'];
export const MAX_RANK = 14;

/* How many of each special the deck holds. */
const SPECIAL_COUNTS = {
  escape: 5, pirate: 5, mermaid: 2, skullking: 1, tigress: 1
};

export const DECK_SIZE =
  SUITS.length * MAX_RANK +
  Object.values(SPECIAL_COUNTS).reduce((a, b) => a + b, 0);

/* Build one card. Ids are canonical, so card('pirate') always has the same id;
 * buildDeck suffixes duplicates to keep every card in a deck distinct. */
export function card(k, suit, rank) {
  if (k === 'num') return { k, suit, rank, id: `${suit}-${rank}` };
  return { k, id: k };
}

export function buildDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= MAX_RANK; rank++) deck.push(card('num', suit, rank));
  }
  for (const [k, n] of Object.entries(SPECIAL_COUNTS)) {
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
  skullking: 'Skull King', tigress: 'Tigress'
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

function bandOf(c) {
  if (c.k === 'escape') return 0;
  if (isNumber(c)) return c.suit === 'black' ? 4 : 1 + COLOUR_ORDER[c.suit];
  return 5;
}

function withinBand(a, b) {
  if (isNumber(a) && isNumber(b)) return a.rank - b.rank;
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
