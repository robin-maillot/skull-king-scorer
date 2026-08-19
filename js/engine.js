/* Skull King game engine.
 *
 * A pure, synchronous reducer. No DOM, no timers, no randomness beyond the
 * seed it is handed, and no knowledge of bots or the UI. Every transition is
 * `oldState -> newState`; nothing is ever mutated in place, so a state can be
 * stringified to localStorage, posted to a Web Worker, or diffed in a test.
 *
 *   startMatch(opts)          -> state (round 1, bidding)
 *   applyAction(state, action) -> state
 *   advanceRound(state)        -> state (roundEnd -> next round, or matchEnd)
 *
 * Phases: 'bidding' -> 'playing' -> 'roundEnd' -> ... -> 'matchEnd'
 */

import { buildDeck, legalMoves, deckSize, dealWithWeights, roundWeights } from './deck.js';
import { makeRng, shuffle } from './rng.js';
import { resolveTrick } from './trick.js';
import { roundScore } from './scoring.js';

export const STATE_VERSION = 1;

export function maxSeatsFor(rounds, opts) {
  return Math.floor(deckSize(opts) / Math.max(1, rounds));
}

export function startMatch({
  seed, seatCount, rounds, bonusOnlyIfHit, seaCreatures = false, highSeas = false
}) {
  const size = deckSize({ seaCreatures });
  if (seatCount * rounds > size) {
    throw new Error(
      `${seatCount} seats over ${rounds} rounds needs ${seatCount * rounds} cards, deck holds ${size}`);
  }
  const base = {
    version: STATE_VERSION,
    seed,
    seatCount,
    rounds,
    bonusOnlyIfHit,
    seaCreatures,
    highSeas,
    history: [],
    done: false
  };
  return dealRound(base, 1);
}

/* Deal round `round`. The full deck is reshuffled every round, seeded from
 * (seed, round) so a match replays identically. */
function dealRound(state, round) {
  const rng = makeRng(state.seed + round);
  const built = buildDeck({ seaCreatures: state.seaCreatures });
  /* High seas bends who is likely to see a creature this round. The deck itself
   * is unchanged -- still one copy of each. */
  const deck = state.highSeas && state.seaCreatures
    ? dealWithWeights(built, state.seatCount * round, roundWeights(state.seed, round), rng)
    : shuffle(built, rng);
  const hands = [];
  for (let seat = 0; seat < state.seatCount; seat++) {
    hands.push(deck.slice(seat * round, seat * round + round));
  }
  const starter = (round - 1) % state.seatCount;
  return {
    ...state,
    round,
    phase: 'bidding',
    hands,
    bids: Array(state.seatCount).fill(null),
    tricksWon: Array(state.seatCount).fill(0),
    bonuses: Array(state.seatCount).fill(0),
    trick: [],
    trickLead: starter,
    toAct: nextBidder({ ...state, bids: Array(state.seatCount).fill(null) }),
    completedTricks: [],
    lastTrick: null
  };
}

function nextBidder(state) {
  const i = state.bids.findIndex((b) => b === null);
  return i === -1 ? null : i;
}

function clone(s) {
  return {
    ...s,
    hands: s.hands.map((h) => h.slice()),
    bids: s.bids.slice(),
    tricksWon: s.tricksWon.slice(),
    bonuses: s.bonuses.slice(),
    trick: s.trick.slice(),
    completedTricks: s.completedTricks.slice(),
    history: s.history.map((row) => row.slice())
  };
}

export function legalMovesFor(state, seat) {
  return legalMoves(state.hands[seat], state.trick);
}

export function applyAction(state, action) {
  switch (action.type) {
    case 'BID': return applyBid(state, action);
    case 'PLAY': return applyPlay(state, action);
    default: throw new Error(`unknown action type: ${action.type}`);
  }
}

function applyBid(state, { seat, bid }) {
  if (state.phase !== 'bidding') throw new Error('not the bidding phase');
  if (state.toAct !== seat) throw new Error(`seat ${seat} is not to act, it is not their turn`);
  const value = Number(bid);
  if (!Number.isInteger(value) || value < 0 || value > state.round) {
    throw new Error(`bid ${bid} out of range 0..${state.round}`);
  }

  const next = clone(state);
  next.bids[seat] = value;
  const stillBidding = nextBidder(next);
  if (stillBidding === null) {
    next.phase = 'playing';
    next.toAct = next.trickLead;
  } else {
    next.toAct = stillBidding;
  }
  return next;
}

function applyPlay(state, { seat, cardId, tigressAs }) {
  if (state.phase !== 'playing') throw new Error('not the playing phase');
  if (state.toAct !== seat) throw new Error(`seat ${seat} is not to act, it is not their turn`);

  const hand = state.hands[seat];
  const card = hand.find((c) => c.id === cardId);
  if (!card) throw new Error(`card ${cardId} is not in seat ${seat}'s hand`);
  if (!legalMoves(hand, state.trick).some((c) => c.id === cardId)) {
    throw new Error(`card ${cardId} is not a legal play`);
  }

  const next = clone(state);
  next.hands[seat] = hand.filter((c) => c.id !== cardId);
  next.trick = [...next.trick, {
    seat,
    card,
    tigressAs: card.k === 'tigress' ? (tigressAs === 'escape' ? 'escape' : 'pirate') : undefined
  }];

  if (next.trick.length < next.seatCount) {
    next.toAct = (seat + 1) % next.seatCount;
    return next;
  }

  /* Trick complete. The Kraken -- and the Whale or Shrimp when there are no
   * number cards to rank -- leave a trick with no winner at all. */
  const { winner, bonus, voided, wouldHaveWon } = resolveTrick(next.trick);
  const completed = { plays: next.trick, winner, bonus, voided: !!voided };
  if (winner !== null) {
    next.tricksWon[winner] += 1;
    next.bonuses[winner] += bonus;
  }
  next.completedTricks = [...next.completedTricks, completed];
  next.lastTrick = completed;
  next.trick = [];

  /* Cannot key the end of the round off the winner's hand: there may be no
   * winner. Every hand empties together, so ask them all. */
  if (next.hands.every((h) => h.length === 0)) return closeRound(next);

  /* A voided trick still has to hand the lead to somebody sensible. */
  const leads = winner !== null ? winner : wouldHaveWon;
  next.trickLead = leads;
  next.toAct = leads;
  return next;
}

function closeRound(state) {
  const next = clone(state);
  next.history[next.round - 1] = state.bids.map((bid, seat) => {
    const won = state.tricksWon[seat];
    const bonus = state.bonuses[seat];
    return {
      bid, won, bonus,
      score: roundScore(state.round, bid, won, bonus, state.bonusOnlyIfHit)
    };
  });
  next.phase = 'roundEnd';
  next.toAct = null;
  return next;
}

export function advanceRound(state) {
  if (state.phase === 'matchEnd') return state;
  if (state.phase !== 'roundEnd') throw new Error(`cannot advance from ${state.phase}`);
  if (state.round >= state.rounds) {
    return { ...clone(state), phase: 'matchEnd', toAct: null, done: true };
  }
  return dealRound(state, state.round + 1);
}

/* Build a mid-round state directly, for Monte Carlo rollouts. Search uses
 * this so its rollouts go through the real applyAction rather than a second,
 * drifting copy of the rules. */
export function stateForRollout({
  seatCount, round, rounds, bonusOnlyIfHit, seaCreatures = false,
  hands, bids, tricksWon, bonuses, trick, trickLead, toAct
}) {
  return {
    version: STATE_VERSION,
    seed: 0,
    seatCount,
    round,
    rounds,
    bonusOnlyIfHit,
    seaCreatures,
    phase: 'playing',
    hands: hands.map((h) => h.slice()),
    bids: bids.slice(),
    tricksWon: tricksWon.slice(),
    bonuses: bonuses.slice(),
    trick: trick.slice(),
    trickLead,
    toAct,
    completedTricks: [],
    lastTrick: null,
    history: [],
    done: false
  };
}

export function totalsOf(state) {
  return Array.from({ length: state.seatCount }, (_, seat) =>
    state.history.reduce((sum, row) => sum + (row[seat] ? row[seat].score : 0), 0));
}

/* Everything a seat is allowed to know. Hands are omitted entirely and bids
 * stay hidden until play begins, so simultaneous hidden bidding is a property
 * of the data a bot receives rather than a convention it is trusted to keep. */
export function publicView(state) {
  const revealed = state.phase !== 'bidding';
  return {
    version: state.version,
    round: state.round,
    rounds: state.rounds,
    phase: state.phase,
    seatCount: state.seatCount,
    bonusOnlyIfHit: state.bonusOnlyIfHit,
    seaCreatures: !!state.seaCreatures,
    highSeas: !!state.highSeas,
    /* Deliberately NOT exposed: which creature is weighted this round. Part of
     * the mode is not knowing, so it stays out of the view entirely rather than
     * merely being left unrendered. */
    bids: revealed ? state.bids.slice() : state.bids.map(() => null),
    bidsIn: state.bids.map((b) => b !== null),
    tricksWon: state.tricksWon.slice(),
    bonuses: state.bonuses.slice(),
    handSizes: state.hands.map((h) => h.length),
    trick: state.trick.slice(),
    trickLead: state.trickLead,
    toAct: state.toAct,
    completedTricks: state.completedTricks.slice(),
    history: state.history.map((row) => row.slice()),
    done: state.done
  };
}
