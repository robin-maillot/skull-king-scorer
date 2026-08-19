import test from 'node:test';
import assert from 'node:assert/strict';
import { card, legalMoves, buildDeck } from '../js/deck.js';
import { makeRng } from '../js/rng.js';
import { totalsOf } from '../js/engine.js';
import { chooseBid, choosePlay, makeAgent } from '../js/bots.js';
import { searchBid, searchPlay, unseenCards, voidsOf, determinize } from '../js/search.js';
import { num, viewFor, runMatch } from './helpers.js';

const fixed = { rollouts: 40, rng: makeRng(99), now: () => 0, deadlineAt: Infinity };

test('unseen cards exclude your own hand and everything already played', () => {
  const hand = [num('green', 9), card('skullking')];
  const view = viewFor({
    seatCount: 3, round: 3,
    trick: [{ seat: 1, card: num('yellow', 4) }],
    handSizes: [2, 2, 3]
  });
  /* Duplicated specials are numbered in a real deck (mermaid-1, escape-1),
   * so take them from the deck rather than building canonical ones. */
  const fromDeck = (id) => buildDeck().find((c) => c.id === id);
  view.completedTricks = [{
    plays: [
      { seat: 0, card: num('purple', 7) },
      { seat: 1, card: fromDeck('mermaid-1') },
      { seat: 2, card: fromDeck('escape-1') }
    ],
    winner: 1, bonus: 0
  }];

  const unseen = unseenCards(view, hand);
  const ids = new Set(unseen.map((c) => c.id));
  for (const known of ['green-9', 'skullking', 'yellow-4', 'purple-7', 'mermaid-1', 'escape-1']) {
    assert.ok(!ids.has(known), `${known} should not be unseen`);
  }
  assert.equal(unseen.length, buildDeck().length - 6);
});

test('a seat that failed to follow suit is recorded as void in it', () => {
  const view = viewFor({ seatCount: 3, round: 3 });
  view.completedTricks = [{
    plays: [
      { seat: 0, card: num('green', 9) },
      { seat: 1, card: num('yellow', 4) },   // off-suit number: proves void in green
      { seat: 2, card: card('pirate') }      // a special proves nothing
    ],
    winner: 2, bonus: 0
  }];

  const voids = voidsOf(view);
  assert.ok(voids[1].has('green'));
  assert.ok(!voids[2].has('green'), 'playing a special is always legal, so proves nothing');
  assert.ok(!voids[0].has('green'));
});

test('a determinized deal matches the known hand sizes and uses only unseen cards', () => {
  const hand = [num('green', 9), card('skullking'), num('black', 3)];
  const view = viewFor({ seatCount: 4, round: 3, handSizes: [3, 3, 2, 3], toAct: 0 });
  const unseen = unseenCards(view, hand);
  const hands = determinize({ view, hand, seat: 0, unseen, voids: voidsOf(view), rng: makeRng(5) });

  assert.deepEqual(hands.map((h) => h.length), [3, 3, 2, 3]);
  assert.deepEqual(hands[0], hand, 'my own hand is kept exactly');
  const unseenIds = new Set(unseen.map((c) => c.id));
  for (let seat = 1; seat < 4; seat++) {
    for (const c of hands[seat]) assert.ok(unseenIds.has(c.id), `${c.id} was not unseen`);
  }
  const all = hands.flat().map((c) => c.id);
  assert.equal(new Set(all).size, all.length, 'no card dealt twice');
});

test('a determinized deal respects known voids', () => {
  const hand = [num('green', 9), num('green', 8)];
  const view = viewFor({ seatCount: 3, round: 2, handSizes: [2, 2, 2], toAct: 0 });
  view.completedTricks = [{
    plays: [
      { seat: 0, card: num('green', 2) },
      { seat: 1, card: num('yellow', 4) },
      { seat: 2, card: num('green', 3) }
    ],
    winner: 0, bonus: 0
  }];

  const unseen = unseenCards(view, hand);
  const voids = voidsOf(view);
  for (let i = 0; i < 25; i++) {
    const hands = determinize({ view, hand, seat: 0, unseen, voids, rng: makeRng(i) });
    const seat1Greens = hands[1].filter((c) => c.k === 'num' && c.suit === 'green');
    assert.equal(seat1Greens.length, 0, `iteration ${i} dealt green to a void seat`);
  }
});

test('searchPlay returns a legal card', () => {
  const view = viewFor({
    seatCount: 4, round: 4, bids: [2, 1, 1, 1], tricksWon: [0, 0, 0, 0],
    trick: [{ seat: 3, card: num('green', 5) }], toAct: 0, handSizes: [4, 4, 4, 3],
    trickLead: 3
  });
  const hand = [num('green', 7), num('green', 13), card('escape'), card('pirate')];
  const play = searchPlay({ view, hand, seat: 0, ...fixed });
  const legal = legalMoves(hand, view.trick).map((c) => c.id);
  assert.ok(legal.includes(play.cardId), `${play.cardId} not in ${legal.join()}`);
});

test('searchPlay throws away a trick it does not want', () => {
  // Bid already filled and last to act: taking this trick costs 20 points,
  // so the escape is clearly right and search should find it.
  const view = viewFor({
    seatCount: 2, round: 3, bids: [0, 1], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [3, 2],
    trickLead: 1
  });
  const hand = [card('escape'), num('green', 9), num('green', 12)];
  const play = searchPlay({ view, hand, seat: 0, ...fixed, rollouts: 60 });
  assert.equal(play.cardId, card('escape').id);
});

test('searchPlay declares the tigress', () => {
  const view = viewFor({
    seatCount: 2, round: 2, bids: [0, 1], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [2, 1],
    trickLead: 1
  });
  const play = searchPlay({
    view, hand: [card('tigress'), num('green', 2)], seat: 0, ...fixed
  });
  if (play.cardId === card('tigress').id) {
    assert.ok(play.tigressAs === 'pirate' || play.tigressAs === 'escape');
  }
});

test('searchBid returns a whole number inside the legal range', () => {
  for (const round of [1, 3, 7]) {
    const view = viewFor({ seatCount: 4, round, handSizes: Array(4).fill(round) });
    view.phase = 'bidding';
    const hand = Array.from({ length: round }, (_, i) => num('green', 1 + i));
    const bid = searchBid({ view, hand, seat: 0, ...fixed });
    assert.ok(Number.isInteger(bid) && bid >= 0 && bid <= round, `round ${round} bid ${bid}`);
  }
});

test('searchBid bids zero on a hopeless hand', () => {
  const view = viewFor({ seatCount: 4, round: 4, handSizes: [4, 4, 4, 4] });
  view.phase = 'bidding';
  const hand = [card('escape'), card('escape'), num('green', 2), num('yellow', 3)];
  assert.equal(searchBid({ view, hand, seat: 0, ...fixed, rollouts: 60 }), 0);
});

test('searchBid bids high on a hand of certain winners', () => {
  const view = viewFor({ seatCount: 4, round: 3, handSizes: [3, 3, 3, 3] });
  view.phase = 'bidding';
  const hand = [card('skullking'), card('pirate'), num('black', 14)];
  const bid = searchBid({ view, hand, seat: 0, ...fixed, rollouts: 60 });
  assert.ok(bid >= 2, `bid ${bid}, expected at least 2`);
});

test('search respects a spent deadline by falling back to the heuristic', () => {
  const view = viewFor({
    seatCount: 2, round: 3, bids: [1, 1], tricksWon: [0, 0],
    trick: [], toAct: 0, handSizes: [3, 3]
  });
  const hand = [num('green', 9), card('escape'), num('black', 4)];
  let clock = 0;
  const play = searchPlay({
    view, hand, seat: 0, rollouts: 500, rng: makeRng(3),
    now: () => (clock += 1000), deadlineAt: 1
  });
  const legal = legalMoves(hand, view.trick).map((c) => c.id);
  assert.ok(legal.includes(play.cardId), 'still returns a legal card');
});

test('a search-driven table beats an easy table over 24 matches', () => {
  const searchApi = {
    bid: ({ view, hand, seat }) =>
      searchBid({ view, hand, seat, rollouts: 24, rng: makeRng(seat + view.round), now: () => 0, deadlineAt: Infinity }),
    play: ({ view, hand, seat }) =>
      searchPlay({ view, hand, seat, rollouts: 24, rng: makeRng(seat + hand.length), now: () => 0, deadlineAt: Infinity })
  };

  /* Synchronous drivers so runMatch stays simple. */
  const hardDecide = (view, hand, seat) => {
    if (view.phase === 'bidding') return { type: 'BID', seat, bid: searchApi.bid({ view, hand, seat }) };
    return { type: 'PLAY', seat, ...searchApi.play({ view, hand, seat }) };
  };
  const easyDecide = (view, hand, seat) => {
    const rng = makeRng(seat + view.round * 31 + hand.length);
    if (view.phase === 'bidding') {
      return { type: 'BID', seat, bid: chooseBid({ round: view.round, seatCount: view.seatCount, hand, tier: 'easy' }) };
    }
    return { type: 'PLAY', seat, ...choosePlay({ view, hand, seat, tier: 'easy', rng }) };
  };

  const mean = (decide) => {
    let total = 0, seats = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const state = runMatch({ seed, seatCount: 4, rounds: 4, decide });
      for (const t of totalsOf(state)) { total += t; seats++; }
    }
    return total / seats;
  };

  const hard = mean(hardDecide);
  const easy = mean(easyDecide);
  assert.ok(hard > easy, `search ${hard.toFixed(1)} should beat easy ${easy.toFixed(1)}`);
});

test('a hard agent falls back to the heuristic when search throws', () => {
  const agent = makeAgent({
    seat: 0, tier: 'hard', rng: makeRng(1),
    search: {
      bid: () => { throw new Error('worker exploded'); },
      play: () => { throw new Error('worker exploded'); }
    }
  });
  const view = viewFor({
    seatCount: 2, round: 2, bids: [1, 1], tricksWon: [0, 0], trick: [], toAct: 0,
    handSizes: [2, 2]
  });
  const hand = [num('green', 9), card('escape')];
  return agent(view, hand).then(
    (action) => { assert.equal(action.type, 'PLAY'); assert.ok(action.cardId); },
    (err) => { assert.fail(`agent should not reject: ${err.message}`); }
  );
});
