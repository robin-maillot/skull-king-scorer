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
 * Returns { winner, winnerIndex, bonus }, where `winner` is the seat.
 *
 * A trick can also have NO winner, which the Kraken causes and which the Whale
 * and Shrimp cause when no number cards were played. Then `winner` is null,
 * `voided` is true, and `wouldHaveWon` names the seat that would have taken it
 * had none of those three been played -- the engine uses that to decide who
 * leads next.
 */
export function resolveTrick(plays) {
  const entries = plays.map((p) => ({
    seat: p.seat,
    card: p.card,
    kind: effectiveKind(p.card, p.tigressAs)
  }));

  const rule = ruleCardOf(entries);

  if (rule) {
    const winnerIndex = rule.kind === 'kraken' ? -1 : extremeNumberIndex(entries, rule.kind);
    if (winnerIndex === -1) {
      return {
        winner: null,
        winnerIndex: -1,
        bonus: 0,
        voided: true,
        wouldHaveWon: baseWinnerSeat(entries)
      };
    }
    return {
      winner: entries[winnerIndex].seat,
      winnerIndex,
      /* Specials are inert, so only the 14s can pay out. */
      bonus: fourteenBonus(entries)
    };
  }

  const winnerIndex = findWinnerIndex(entries);
  return {
    winner: entries[winnerIndex].seat,
    winnerIndex,
    bonus: captureBonus(entries, winnerIndex)
  };
}

/* The last-played Kraken, Whale, or Shrimp decides how the trick resolves.
 * When more than one is present the later one takes effect. */
function ruleCardOf(entries) {
  for (let i = entries.length - 1; i >= 0; i--) {
    const kind = entries[i].kind;
    if (kind === 'kraken' || kind === 'whale' || kind === 'shrimp') {
      return { index: i, kind };
    }
  }
  return null;
}

const withoutRuleCards = (entries) => entries.filter(
  (e) => e.kind !== 'kraken' && e.kind !== 'whale' && e.kind !== 'shrimp');

/* Who would have taken this trick under the ordinary rules. */
function baseWinnerSeat(entries) {
  const plain = withoutRuleCards(entries);
  if (!plain.length) return entries[0].seat;
  return plain[findWinnerIndex(plain)].seat;
}

/* Highest (whale) or lowest (shrimp) number card of any suit, ties to the card
 * played first. -1 when the trick holds no number cards at all. */
function extremeNumberIndex(entries, kind) {
  let best = -1;
  entries.forEach((e, i) => {
    if (!isNumber(e.card)) return;
    if (best === -1) { best = i; return; }
    const beats = kind === 'whale'
      ? e.card.rank > entries[best].card.rank
      : e.card.rank < entries[best].card.rank;
    if (beats) best = i;
  });
  return best;
}

function fourteenBonus(entries) {
  let bonus = 0;
  for (const e of entries) {
    if (isNumber(e.card) && e.card.rank === 14) {
      bonus += e.card.suit === 'black' ? BONUS_BLACK_14 : BONUS_COLOUR_14;
    }
  }
  return bonus;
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
  /* Every 14 in the trick pays the winner, including one they played. */
  let bonus = fourteenBonus(entries);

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
