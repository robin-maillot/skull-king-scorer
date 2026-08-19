/* When the UI should nudge the player's attention.
 *
 * Pure, so the decision can be tested; the effect it triggers is one
 * scrollIntoView call in play.html.
 */

/* A key naming the moment the hand should be brought into view, or null.
 *
 * Two moments, both on a phone where the hand sits below the fold: the round is
 * dealt and you are being asked to bid, and your bid is locked so play begins.
 * The key is compared against the last one used, so each moment fires once
 * rather than on every render -- which would fight the player for the scroll
 * position all game.
 *
 * `awaitingHumanBid` is passed in rather than derived, because whether the UI is
 * actually waiting on the human is the page's business, not the state's.
 */
export function handRevealKey(state, awaitingHumanBid) {
  if (!state) return null;

  if (state.phase === 'bidding' && awaitingHumanBid) {
    return `bid:${state.round}`;
  }

  /* The first moment of play in a round: nothing played, nothing won yet. */
  if (state.phase === 'playing'
      && state.completedTricks.length === 0
      && state.trick.length === 0) {
    return `play:${state.round}`;
  }

  return null;
}
