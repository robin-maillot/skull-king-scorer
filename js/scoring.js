/* Round scoring for Skull King.
 *
 * Single source of truth, shared by the scorer (index.html) and the
 * simulator (play.html). Kept free of DOM and state so it can be imported
 * from a page, a Web Worker, or Node.
 */

/* Score one round for one player.
 *
 * roundNumber     1-based; a zero bid is worth 10 per round number
 * bonusOnlyIfHit  when true, bonus points are forfeited on a missed bid
 */
export function roundScore(roundNumber, bid, won, bonus, bonusOnlyIfHit) {
  bid = +bid || 0;
  won = +won || 0;
  bonus = +bonus || 0;

  const hit = bid === won;
  let base;
  if (bid === 0) {
    base = hit ? 10 * roundNumber : -10 * roundNumber;
  } else if (hit) {
    base = 20 * bid;
  } else {
    base = -10 * Math.abs(bid - won);
  }

  if (bonusOnlyIfHit && !hit) bonus = 0;
  return base + bonus;
}
