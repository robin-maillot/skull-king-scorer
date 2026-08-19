import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDeck, legalMoves, card } from '../js/deck.js';
import {
  startMatch, applyAction, advanceRound, publicView, legalMovesFor, totalsOf,
  stateForRollout
} from '../js/engine.js';

const opts = (over = {}) => ({
  seed: 1234, seatCount: 4, rounds: 3, bonusOnlyIfHit: true, ...over
});

/* Bid 0 for every seat, in turn. */
function bidAll(state, bids) {
  let s = state;
  while (s.phase === 'bidding') {
    const seat = s.toAct;
    s = applyAction(s, { type: 'BID', seat, bid: bids ? bids[seat] : 0 });
  }
  return s;
}

/* A deliberately dumb policy, used only to drive full matches in tests. */
function playFirstLegal(state) {
  const seat = state.toAct;
  const legal = legalMovesFor(state, seat);
  return applyAction(state, {
    type: 'PLAY', seat, cardId: legal[0].id, tigressAs: 'pirate'
  });
}

function playOutRound(state) {
  let s = state;
  while (s.phase === 'playing') s = playFirstLegal(s);
  return s;
}

test('a new match deals the first round and opens bidding', () => {
  const s = startMatch(opts());
  assert.equal(s.round, 1);
  assert.equal(s.phase, 'bidding');
  assert.equal(s.toAct, 0);
  assert.deepEqual(s.bids, [null, null, null, null]);
  assert.deepEqual(s.hands.map((h) => h.length), [1, 1, 1, 1]);
  assert.equal(s.done, false);
});

test('round N deals N cards to every seat', () => {
  let s = startMatch(opts({ rounds: 3 }));
  for (const expected of [1, 2, 3]) {
    assert.deepEqual(s.hands.map((h) => h.length), Array(4).fill(expected));
    s = advanceRound(playOutRound(bidAll(s)));
  }
});

test('dealt cards are distinct and drawn from the deck', () => {
  const s = startMatch(opts({ rounds: 10, seatCount: 6 }));
  let t = s;
  for (let r = 1; r <= 10; r++) {
    const dealt = t.hands.flat();
    assert.equal(dealt.length, 6 * r);
    assert.equal(new Set(dealt.map((c) => c.id)).size, dealt.length, `round ${r} duplicates`);
    const deckIds = new Set(buildDeck().map((c) => c.id));
    for (const c of dealt) assert.ok(deckIds.has(c.id), `${c.id} not in deck`);
    if (r < 10) t = advanceRound(playOutRound(bidAll(t)));
  }
});

test('the same seed deals the same hands and a different seed does not', () => {
  const a = startMatch(opts({ seed: 777 }));
  const b = startMatch(opts({ seed: 777 }));
  const c = startMatch(opts({ seed: 778 }));
  assert.deepEqual(a.hands, b.hands);
  assert.notDeepEqual(a.hands, c.hands);
});

test('bidding advances seat by seat then opens play at the round starter', () => {
  let s = startMatch(opts());
  s = applyAction(s, { type: 'BID', seat: 0, bid: 1 });
  assert.equal(s.toAct, 1);
  assert.equal(s.phase, 'bidding');
  s = applyAction(s, { type: 'BID', seat: 1, bid: 0 });
  s = applyAction(s, { type: 'BID', seat: 2, bid: 0 });
  s = applyAction(s, { type: 'BID', seat: 3, bid: 1 });
  assert.equal(s.phase, 'playing');
  assert.deepEqual(s.bids, [1, 0, 0, 1]);
  assert.equal(s.toAct, 0, 'round 1 is led by seat 0');
  assert.deepEqual(s.trick, []);
});

test('the round starter rotates each round', () => {
  let s = startMatch(opts({ rounds: 3, seatCount: 3 }));
  const starters = [];
  for (let r = 1; r <= 3; r++) {
    const bidded = bidAll(s);
    starters.push(bidded.toAct);
    s = advanceRound(playOutRound(bidded));
  }
  assert.deepEqual(starters, [0, 1, 2]);
});

test('illegal bids are rejected', () => {
  const s = startMatch(opts({ rounds: 2 }));
  assert.throws(() => applyAction(s, { type: 'BID', seat: 0, bid: -1 }), /bid/i);
  assert.throws(() => applyAction(s, { type: 'BID', seat: 0, bid: 2 }), /bid/i);
  assert.throws(() => applyAction(s, { type: 'BID', seat: 1, bid: 0 }), /turn/i);
  const bidded = applyAction(s, { type: 'BID', seat: 0, bid: 1 });
  assert.throws(() => applyAction(bidded, { type: 'BID', seat: 0, bid: 1 }), /turn/i);
});

test('playing out of turn or an illegal card is rejected', () => {
  const s = bidAll(startMatch(opts({ rounds: 2 })));
  const seat = s.toAct;
  const other = (seat + 1) % 4;
  assert.throws(() => applyAction(s, {
    type: 'PLAY', seat: other, cardId: s.hands[other][0].id
  }), /turn/i);
  assert.throws(() => applyAction(s, {
    type: 'PLAY', seat, cardId: 'not-a-real-card'
  }), /hand/i);
});

test('a card that would break follow-suit is rejected', () => {
  let s = bidAll(startMatch(opts({ rounds: 5, seed: 4242 })));
  s = playFirstLegal(s);
  const seat = s.toAct;
  const hand = s.hands[seat];
  const legal = new Set(legalMoves(hand, s.trick).map((c) => c.id));
  const illegal = hand.find((c) => !legal.has(c.id));
  if (!illegal) return; // this seat happens to have no illegal card; nothing to assert
  assert.throws(() => applyAction(s, {
    type: 'PLAY', seat, cardId: illegal.id
  }), /legal/i);
});

test('play passes clockwise and the trick winner leads the next trick', () => {
  // Round 2, so there are two tricks and therefore a next trick to lead.
  let s = advanceRound(playOutRound(bidAll(startMatch(opts({ rounds: 4, seed: 9 })))));
  assert.equal(s.round, 2);
  s = bidAll(s);

  const lead = s.toAct;
  s = playFirstLegal(s);
  assert.equal(s.toAct, (lead + 1) % 4);
  s = playFirstLegal(s);
  s = playFirstLegal(s);
  s = playFirstLegal(s);

  assert.equal(s.trick.length, 0, 'trick cleared once complete');
  assert.equal(s.completedTricks.length, 1);
  assert.equal(s.phase, 'playing', 'a card each still in hand');
  const { winner } = s.completedTricks[0];
  assert.equal(s.toAct, winner, 'winner leads');
  assert.equal(s.trickLead, winner);
  assert.equal(s.tricksWon[winner], 1);
});

test('tricks won across a round sum to the cards dealt', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = playOutRound(bidAll(startMatch(opts({ rounds: 6, seed }))));
    const total = s.tricksWon.reduce((a, b) => a + b, 0);
    assert.equal(total, s.round, `seed ${seed}`);
  }
});

test('a finished round records bid, tricks, bonus and score per seat', () => {
  const s = playOutRound(bidAll(startMatch(opts({ rounds: 1 })), [0, 0, 0, 0]));
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.toAct, null);
  const row = s.history[0];
  assert.equal(row.length, 4);
  const winner = s.tricksWon.findIndex((n) => n === 1);
  for (let seat = 0; seat < 4; seat++) {
    assert.equal(row[seat].bid, 0);
    assert.equal(row[seat].won, s.tricksWon[seat]);
    // Round 1, bid 0: +10 if you took nothing, -10 if you took the trick.
    assert.equal(row[seat].score, seat === winner ? -10 : 10);
  }
});

test('bonus is forfeited on a missed bid only when the rule is on', () => {
  const withRule = playOutRound(bidAll(
    startMatch(opts({ rounds: 1, bonusOnlyIfHit: true })), [1, 1, 1, 1]));
  const withoutRule = playOutRound(bidAll(
    startMatch(opts({ rounds: 1, bonusOnlyIfHit: false })), [1, 1, 1, 1]));
  for (let seat = 0; seat < 4; seat++) {
    const a = withRule.history[0][seat];
    const b = withoutRule.history[0][seat];
    if (a.won === 1) continue;            // hit the bid: rule is irrelevant
    assert.equal(a.score, -10, 'missed bid, bonus dropped');
    assert.equal(b.score, -10 + b.bonus, 'missed bid, bonus kept');
  }
});

test('the match ends after the final round', () => {
  let s = startMatch(opts({ rounds: 2 }));
  s = advanceRound(playOutRound(bidAll(s)));
  assert.equal(s.round, 2);
  assert.equal(s.done, false);
  s = advanceRound(playOutRound(bidAll(s)));
  assert.equal(s.phase, 'matchEnd');
  assert.equal(s.done, true);
  assert.equal(s.history.length, 2);
});

test('totals accumulate every recorded round', () => {
  let s = startMatch(opts({ rounds: 2 }));
  s = advanceRound(playOutRound(bidAll(s)));
  s = advanceRound(playOutRound(bidAll(s)));
  const totals = totalsOf(s);
  assert.equal(totals.length, 4);
  for (let seat = 0; seat < 4; seat++) {
    assert.equal(totals[seat], s.history[0][seat].score + s.history[1][seat].score);
  }
});

test('the public view hides other hands and hides bids until play starts', () => {
  let s = startMatch(opts());
  s = applyAction(s, { type: 'BID', seat: 0, bid: 1 });
  const mid = publicView(s);
  assert.equal(mid.bids.filter((b) => b !== null).length, 0, 'no bid is visible yet');
  assert.deepEqual(mid.handSizes, [1, 1, 1, 1]);
  assert.equal(mid.hands, undefined, 'hands are never in the public view');
  assert.equal(JSON.stringify(mid).includes(s.hands[1][0].id), false,
    'no other seat\'s card leaks');

  const playing = publicView(bidAll(s));
  assert.deepEqual(playing.bids, [1, 0, 0, 0], 'bids revealed together at play');
});

test('a whole seeded match replays identically', () => {
  const run = () => {
    let s = startMatch(opts({ rounds: 5, seed: 31337 }));
    while (!s.done) s = advanceRound(playOutRound(bidAll(s)));
    return s;
  };
  assert.deepEqual(run(), run());
});

test('applying an action never mutates the state passed in', () => {
  const s = startMatch(opts());
  const before = JSON.stringify(s);
  applyAction(s, { type: 'BID', seat: 0, bid: 1 });
  assert.equal(JSON.stringify(s), before);
});

test('a rollout state can be built mid-round and played to the end', () => {
  const s = stateForRollout({
    seatCount: 2, round: 2, rounds: 10, bonusOnlyIfHit: true,
    hands: [[card('num', 'green', 9), card('escape')],
            [card('num', 'green', 3), card('pirate')]],
    bids: [1, 1], tricksWon: [0, 0], bonuses: [0, 0],
    trick: [], trickLead: 0, toAct: 0
  });
  assert.equal(s.phase, 'playing');
  assert.equal(s.toAct, 0);
  const done = playOutRound(s);
  assert.equal(done.phase, 'roundEnd');
  assert.equal(done.tricksWon.reduce((a, b) => a + b, 0), 2);
  assert.equal(done.history[1].length, 2, 'scores recorded against round 2');
});
