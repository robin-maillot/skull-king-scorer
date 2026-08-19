/* Trick resolution and capture bonuses for Skull King.
 *
 * DOM-free and state-free: importable from a page, a Web Worker, or Node.
 */

import { effectiveKind, isNumber, leadSuitOf } from './deck.js';

/* Capture bonus values. */
const BONUS_COLOUR_14 = 10;
const BONUS_BLACK_14 = 20;
const BONUS_MERMAID_TAKES_SKULLKING = 40;
const BONUS_SKULLKING_TAKES_PIRATE = 30;
const BONUS_PIRATE_TAKES_MERMAID = 20;

/* Resolve one completed trick.
 *
 * plays: [{ seat, card, tigressAs? }] in the order they were played.
 * Returns { winner, winnerIndex, bonus } where `winner` is the seat and
 * `bonus` is the capture bonus owed to that seat.
 */
export function resolveTrick(plays) {
  const entries = plays.map((p) => ({
    seat: p.seat,
    card: p.card,
    kind: effectiveKind(p.card, p.tigressAs)
  }));

  const winnerIndex = findWinnerIndex(entries);
  return {
    winner: entries[winnerIndex].seat,
    winnerIndex,
    bonus: captureBonus(entries, winnerIndex)
  };
}

function findWinnerIndex(entries) {
  const firstOf = (kind) => entries.findIndex((e) => e.kind === kind);
  const has = (kind) => firstOf(kind) !== -1;

  /* Specials outrank every number card. The cycle is
   * skull king > pirate > mermaid > skull king, broken by the rule that a
   * mermaid always takes the skull king -- which also settles the
   * three-way trick in the mermaid's favour. */
  if (has('mermaid') && has('skullking')) return firstOf('mermaid');
  if (has('pirate') && has('mermaid')) return firstOf('pirate');
  if (has('skullking')) return firstOf('skullking');
  if (has('pirate')) return firstOf('pirate');
  if (has('mermaid')) return firstOf('mermaid');

  /* Number cards: black is permanent trump, otherwise the lead suit rules. */
  const numbers = entries.filter((e) => isNumber(e.card));
  if (numbers.length) {
    const blacks = numbers.filter((e) => e.card.suit === 'black');
    const contenders = blacks.length
      ? blacks
      : numbers.filter((e) => e.card.suit === leadSuitOf(entries));
    let best = contenders[0];
    for (const e of contenders) if (e.card.rank > best.card.rank) best = e;
    return entries.indexOf(best);
  }

  /* Nothing but escapes: the first one played takes it. */
  return 0;
}

function captureBonus(entries, winnerIndex) {
  let bonus = 0;

  /* Every 14 in the trick pays the winner, including one they played. */
  for (const e of entries) {
    if (isNumber(e.card) && e.card.rank === 14) {
      bonus += e.card.suit === 'black' ? BONUS_BLACK_14 : BONUS_COLOUR_14;
    }
  }

  const count = (kind) => entries.filter((e) => e.kind === kind).length;
  switch (entries[winnerIndex].kind) {
    case 'mermaid':
      if (count('skullking')) bonus += BONUS_MERMAID_TAKES_SKULLKING;
      break;
    case 'skullking':
      bonus += BONUS_SKULLKING_TAKES_PIRATE * count('pirate');
      break;
    case 'pirate':
      bonus += BONUS_PIRATE_TAKES_MERMAID * count('mermaid');
      break;
  }

  return bonus;
}
