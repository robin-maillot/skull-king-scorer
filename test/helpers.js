/* Shared test helpers: build situations and drive whole matches. */

import { card } from '../js/deck.js';
import { startMatch, applyAction, advanceRound, publicView } from '../js/engine.js';

export const num = (suit, rank) => card('num', suit, rank);

/* A minimal public view for testing a single play decision. */
export function viewFor({
  seatCount = 4, round = 5, trick = [], bids, tricksWon, handSizes,
  bonusOnlyIfHit = true, toAct = 0, trickLead = 0
} = {}) {
  return {
    round, rounds: 10, phase: 'playing', seatCount, bonusOnlyIfHit,
    seaCreatures: false,
    bids: bids || Array(seatCount).fill(0),
    bidsIn: Array(seatCount).fill(true),
    tricksWon: tricksWon || Array(seatCount).fill(0),
    bonuses: Array(seatCount).fill(0),
    handSizes: handSizes || Array(seatCount).fill(round),
    trick, trickLead, toAct,
    completedTricks: [], history: [], done: false
  };
}

/* Play a full match where every seat is driven by `decide`.
 * decide(view, hand, seat, state) -> action
 * Returns the finished state. Throws if any action is rejected. */
export function runMatch({
  seed, seatCount, rounds, bonusOnlyIfHit = true, seaCreatures = false, decide
}) {
  let state = startMatch({ seed, seatCount, rounds, bonusOnlyIfHit, seaCreatures });
  let guard = 0;
  while (!state.done) {
    if (state.phase === 'roundEnd') { state = advanceRound(state); continue; }
    const seat = state.toAct;
    const action = decide(publicView(state), state.hands[seat], seat, state);
    state = applyAction(state, action);
    if (++guard > 100000) throw new Error('match failed to terminate');
  }
  return state;
}
