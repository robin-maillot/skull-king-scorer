/* Round scoring for Skull King.
 *
 * Single source of truth, shared by the scorer (index.html) and the
 * simulator (play.html). Kept free of DOM and state so it can be imported
 * from a page, a Web Worker, or Node.
 */

/* Score one round for one player.
 *
 * roundNumber     1-based; a zero bid is worth 10 per round number
 * bonusOnlyIfHit  when true, POSITIVE bonus points are forfeited on a missed
 *                 bid; a negative bonus (a penalty) always stands
 * wager           Rascal the Rogue's bet on a trick, under the 2021 pirate
 *                 powers. It is a bet, not a capture reward, so it is applied
 *                 whatever the bid did -- a lost wager is owed even by a player
 *                 who hit. Defaults to 0, which is what every pre-existing
 *                 five-argument caller passes implicitly.
 */
export function roundScore(roundNumber, bid, won, bonus, bonusOnlyIfHit, wager) {
  bid = +bid || 0;
  won = +won || 0;
  bonus = +bonus || 0;
  wager = +wager || 0;

  const hit = bid === won;
  let base;
  if (bid === 0) {
    base = hit ? 10 * roundNumber : -10 * roundNumber;
  } else if (hit) {
    base = 20 * bid;
  } else {
    base = -10 * Math.abs(bid - won);
  }

  /* A missed bid forfeits a bonus you earned, but never forgives a penalty:
   * a negative bonus is a debt, and cancelling it would pay a player for
   * missing. Same reasoning as the wager below. */
  if (bonusOnlyIfHit && !hit && bonus > 0) bonus = 0;
  return base + bonus + wager;
}
