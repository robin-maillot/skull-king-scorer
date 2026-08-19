import test from 'node:test';
import assert from 'node:assert/strict';
import { card, legalMoves } from '../js/deck.js';
import { makeRng } from '../js/rng.js';
import { totalsOf } from '../js/engine.js';
import { evaluateHand, chooseBid, choosePlay, makeAgent, TIER_PARAMS } from '../js/bots.js';
import { num, viewFor, runMatch } from './helpers.js';

const TIERS = Object.keys(TIER_PARAMS);

/* A bot table driven purely by the synchronous heuristics. */
const heuristicDecide = (tier) => (view, hand, seat) => {
  if (view.phase === 'bidding') {
    return {
      type: 'BID', seat,
      bid: chooseBid({ round: view.round, seatCount: view.seatCount, hand, tier, rng: makeRng(seat + view.round * 31) })
    };
  }
  const { cardId, tigressAs } = choosePlay({
    view, hand, seat, tier, rng: makeRng(seat + view.round * 17 + hand.length)
  });
  return { type: 'PLAY', seat, cardId, tigressAs };
};

test('a hand of escapes and low colour cards is worth about nothing', () => {
  const hand = [card('escape'), card('escape'), num('green', 2), num('yellow', 4)];
  assert.ok(evaluateHand(hand, 4) < 0.5, `got ${evaluateHand(hand, 4)}`);
});

test('a hand of certain winners is worth nearly a trick each', () => {
  const hand = [card('skullking'), card('pirate'), num('black', 14)];
  const e = evaluateHand(hand, 4);
  assert.ok(e > 2.2 && e <= 3, `got ${e}`);
});

test('the same cards are worth less at a fuller table', () => {
  const hand = [num('black', 11), num('green', 13), num('yellow', 12)];
  assert.ok(evaluateHand(hand, 6) < evaluateHand(hand, 2));
});

test('hand value never exceeds the number of tricks available', () => {
  const hand = [card('skullking'), card('pirate'), card('pirate'), card('mermaid')];
  assert.ok(evaluateHand(hand, 4) <= 4);
});

test('a worthless hand is bid at zero', () => {
  const hand = [card('escape'), card('escape'), num('green', 2), num('yellow', 4)];
  for (const tier of TIERS) {
    const bid = chooseBid({ round: 4, seatCount: 4, hand, tier, rng: makeRng(1) });
    assert.equal(bid, 0, `${tier} should bid 0`);
  }
});

test('a hand of certain winners is bid near its full size', () => {
  const hand = [card('skullking'), card('pirate'), num('black', 14)];
  for (const tier of ['medium', 'hard']) {
    const bid = chooseBid({ round: 3, seatCount: 4, hand, tier, rng: makeRng(1) });
    assert.ok(bid >= 2, `${tier} bid ${bid}, expected at least 2`);
  }
});

test('bids stay inside 0..handSize for every tier over many hands', () => {
  for (const tier of TIERS) {
    for (let seed = 0; seed < 60; seed++) {
      const rng = makeRng(seed);
      const round = 1 + (seed % 10);
      const hand = Array.from({ length: round }, () => {
        const roll = rng();
        if (roll < 0.1) return card('escape');
        if (roll < 0.15) return card('pirate');
        return num(['green', 'yellow', 'purple', 'black'][Math.floor(rng() * 4)],
          1 + Math.floor(rng() * 14));
      });
      const bid = chooseBid({ round, seatCount: 4, hand, tier, rng });
      assert.ok(Number.isInteger(bid) && bid >= 0 && bid <= round,
        `${tier} round ${round} bid ${bid}`);
    }
  }
});

test('a bot that has already made its bid throws the trick away', () => {
  // Bid 0, taken 0, last to act, and the trick is currently led by a low card:
  // the black 14 would win it, so the escape must come out instead.
  const view = viewFor({
    seatCount: 2, round: 3, bids: [0, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [3, 2]
  });
  const hand = [card('escape'), num('black', 14), num('green', 9)];
  const { cardId } = choosePlay({ view, hand, seat: 0, tier: 'medium', rng: makeRng(1) });
  assert.equal(cardId, card('escape').id);
});

test('a bot needing every remaining trick plays a winner', () => {
  const view = viewFor({
    seatCount: 2, round: 3, bids: [1, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [1, 1]
  });
  const hand = [num('black', 3)];
  const { cardId } = choosePlay({ view, hand, seat: 0, tier: 'medium', rng: makeRng(1) });
  assert.equal(cardId, num('black', 3).id);
});

test('winning last to act is done with the cheapest sufficient card', () => {
  const view = viewFor({
    seatCount: 2, round: 4, bids: [2, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [4, 3]
  });
  const hand = [num('green', 7), num('green', 13), num('black', 2), card('skullking')];
  const { cardId } = choosePlay({ view, hand, seat: 0, tier: 'medium', rng: makeRng(1) });
  assert.equal(cardId, num('green', 7).id, 'green 7 is enough to win');
});

test('the skull king is not thrown at a mermaid when a pirate would win', () => {
  const view = viewFor({
    seatCount: 2, round: 3, bids: [2, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: card('mermaid') }], toAct: 0, handSizes: [3, 2]
  });
  const hand = [card('skullking'), card('pirate'), num('green', 2)];
  const { cardId } = choosePlay({ view, hand, seat: 0, tier: 'medium', rng: makeRng(1) });
  assert.equal(cardId, card('pirate').id);
});

test('a tigress play always declares which card it is', () => {
  const view = viewFor({
    seatCount: 2, round: 2, bids: [1, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [1, 1]
  });
  const play = choosePlay({
    view, hand: [card('tigress')], seat: 0, tier: 'medium', rng: makeRng(1)
  });
  assert.equal(play.cardId, card('tigress').id);
  assert.ok(play.tigressAs === 'pirate' || play.tigressAs === 'escape');
});

test('every tier plays 40 full matches without an illegal action', () => {
  for (const tier of TIERS) {
    for (let seed = 1; seed <= 40; seed++) {
      const state = runMatch({
        seed, seatCount: 4, rounds: 5, decide: heuristicDecide(tier)
      });
      assert.equal(state.phase, 'matchEnd');
      assert.equal(state.history.length, 5);
      for (const row of state.history) {
        for (const cell of row) {
          assert.ok(cell.bid >= 0 && cell.bid <= state.rounds, `bid ${cell.bid}`);
        }
      }
    }
  }
});

test('choosePlay only ever returns a legal card', () => {
  for (const tier of TIERS) {
    for (let seed = 1; seed <= 20; seed++) {
      runMatch({
        seed, seatCount: 5, rounds: 6,
        decide: (view, hand, seat) => {
          const action = heuristicDecide(tier)(view, hand, seat);
          if (action.type === 'PLAY') {
            const legal = legalMoves(hand, view.trick).map((c) => c.id);
            assert.ok(legal.includes(action.cardId),
              `${tier} chose illegal ${action.cardId} from ${legal.join()}`);
          }
          return action;
        }
      });
    }
  }
});

test('the medium heuristic hits its bid more often than the noisy easy one', () => {
  const hitRate = (tier) => {
    let hits = 0, rounds = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const state = runMatch({ seed, seatCount: 4, rounds: 6, decide: heuristicDecide(tier) });
      for (const row of state.history) {
        for (const cell of row) { rounds++; if (cell.bid === cell.won) hits++; }
      }
    }
    return hits / rounds;
  };
  const easy = hitRate('easy');
  const medium = hitRate('medium');
  assert.ok(medium > easy, `medium ${medium.toFixed(3)} should beat easy ${easy.toFixed(3)}`);
});

test('a table of medium bots outscores a table of easy bots', () => {
  const meanScore = (tier) => {
    let total = 0, seats = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const state = runMatch({ seed, seatCount: 4, rounds: 6, decide: heuristicDecide(tier) });
      for (const t of totalsOf(state)) { total += t; seats++; }
    }
    return total / seats;
  };
  const easy = meanScore('easy');
  const medium = meanScore('medium');
  assert.ok(medium > easy, `medium ${medium.toFixed(1)} should beat easy ${easy.toFixed(1)}`);
});

test('an agent with no search attached still decides for itself', async () => {
  const hand = [num('green', 9), card('escape'), num('black', 4)];
  for (const tier of TIERS) {
    const agent = makeAgent({ seat: 0, tier, rng: makeRng(1), search: null });

    const bidView = viewFor({ seatCount: 2, round: 3, handSizes: [3, 3], toAct: 0 });
    bidView.phase = 'bidding';
    bidView.bids = [null, null];
    const bidAction = await agent(bidView, hand);
    assert.equal(bidAction.type, 'BID', `${tier} failed to bid`);
    assert.ok(Number.isInteger(bidAction.bid));

    const playView = viewFor({
      seatCount: 2, round: 3, bids: [1, 1], tricksWon: [0, 0],
      trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [3, 2]
    });
    const playAction = await agent(playView, hand);
    assert.equal(playAction.type, 'PLAY', `${tier} failed to play`);
    assert.ok(playAction.cardId, `${tier} returned no card`);
  }
});
