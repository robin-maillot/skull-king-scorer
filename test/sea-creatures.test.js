import test from 'node:test';
import assert from 'node:assert/strict';
import { card, buildDeck, deckSize, sortHand, legalMoves } from '../js/deck.js';
import { resolveTrick } from '../js/trick.js';
import { startMatch, applyAction, stateForRollout, maxSeatsFor } from '../js/engine.js';
import { evaluateHand, choosePlay, chooseBid } from '../js/bots.js';
import { unseenCards } from '../js/search.js';
import { makeRng } from '../js/rng.js';
import { num, viewFor, runMatch } from './helpers.js';

/* A plain heuristic table, used to drive whole matches. */
const heuristicDecide = (view, hand, seat, tier = 'medium') => {
  if (view.phase === 'bidding') {
    return { type: 'BID', seat,
      bid: chooseBid({ round: view.round, seatCount: view.seatCount, hand, tier }) };
  }
  const rng = makeRng(seat + view.round * 13 + hand.length);
  return { type: 'PLAY', seat, ...choosePlay({ view, hand, seat, tier, rng }) };
};

/* Build plays from [card, tigressAs?] pairs, seats numbered by play order. */
const plays = (...entries) => entries.map((e, seat) =>
  Array.isArray(e) ? { seat, card: e[0], tigressAs: e[1] } : { seat, card: e });

const kraken = () => card('kraken');
const whale = () => card('whale');
const shrimp = () => card('shrimp');

/* ---------- the deck ---------- */

test('the three cards join the deck only when asked for', () => {
  const base = buildDeck();
  const withThem = buildDeck({ seaCreatures: true });
  assert.equal(base.length, 70);
  assert.equal(withThem.length, 73);

  for (const k of ['kraken', 'whale', 'shrimp']) {
    assert.equal(base.filter((c) => c.k === k).length, 0, `${k} should not be in the base deck`);
    assert.equal(withThem.filter((c) => c.k === k).length, 1, `${k} should appear once`);
  }
});

test('deckSize reports both decks', () => {
  assert.equal(deckSize(), 70);
  assert.equal(deckSize({ seaCreatures: false }), 70);
  assert.equal(deckSize({ seaCreatures: true }), 73);
});

test('the sea creatures are special, so always legal and never set a suit', () => {
  // Holding yellow means follow-suit binds, which is what makes this a real
  // test of "specials are exempt" rather than "this seat is void".
  const hand = [num('yellow', 9), num('green', 5), kraken(), whale(), shrimp()];
  const legal = legalMoves(hand, [num('yellow', 3)]).map((c) => c.id);
  assert.ok(legal.includes('kraken'));
  assert.ok(legal.includes('whale'));
  assert.ok(legal.includes('shrimp'));
  assert.ok(legal.includes('yellow-9'), 'following suit is legal');
  assert.ok(!legal.includes('green-5'), 'the off-suit number is not');
});

test('a sea creature leading sets no suit, so everything stays legal', () => {
  const hand = [num('yellow', 9), num('green', 5)];
  assert.equal(legalMoves(hand, [kraken()]).length, 2);
  assert.equal(legalMoves(hand, [whale()]).length, 2);
  assert.equal(legalMoves(hand, [shrimp()]).length, 2);
});

test('sorting puts them between escapes and the numbers', () => {
  const hand = [num('green', 9), card('skullking'), shrimp(), card('escape'), kraken(), whale()];
  assert.deepEqual(sortHand(hand).map((c) => c.id),
    ['escape', 'kraken', 'whale', 'shrimp', 'green-9', 'skullking']);
});

/* ---------- the kraken ---------- */

test('the kraken voids the trick', () => {
  const r = resolveTrick(plays(num('green', 9), kraken(), num('black', 14)));
  assert.equal(r.winner, null);
  assert.equal(r.voided, true);
});

test('a voided trick reports who would have won it', () => {
  // Black 14 would have taken this one.
  const r = resolveTrick(plays(num('green', 9), kraken(), num('black', 14)));
  assert.equal(r.wouldHaveWon, 2);
});

test('the would-have-won seat ignores all three rule cards', () => {
  const r = resolveTrick(plays(whale(), num('green', 2), kraken(), num('green', 7)));
  // Ignoring whale and kraken, green 7 beats green 2.
  assert.equal(r.winner, null);
  assert.equal(r.wouldHaveWon, 3);
});

test('a voided trick pays no bonus at all', () => {
  const r = resolveTrick(plays(num('black', 14), card('mermaid'), card('skullking'), kraken()));
  assert.equal(r.winner, null);
  assert.equal(r.bonus, 0);
});

test('the kraken itself never wins, even alone with escapes', () => {
  const r = resolveTrick(plays(card('escape'), kraken()));
  assert.equal(r.winner, null);
  assert.equal(r.voided, true);
});

/* ---------- the white whale ---------- */

test('the whale makes the highest number win regardless of suit', () => {
  const r = resolveTrick(plays(num('green', 9), whale(), num('yellow', 12), num('purple', 3)));
  assert.equal(r.winner, 2, 'yellow 12 is highest despite green being led');
  assert.equal(r.voided, undefined);
});

test('the whale strips black of its trump privilege', () => {
  const r = resolveTrick(plays(num('black', 5), whale(), num('green', 11)));
  assert.equal(r.winner, 2, 'green 11 outranks black 5 once trump is inert');
});

test('the whale makes every special powerless', () => {
  const r = resolveTrick(plays(card('skullking'), card('pirate'), whale(), num('purple', 2)));
  assert.equal(r.winner, 3, 'a lowly purple 2 beats the skull king under the whale');
});

test('the whale voids a trick with no number cards in it', () => {
  const r = resolveTrick(plays(card('pirate'), card('escape'), whale(), card('skullking')));
  assert.equal(r.winner, null);
  assert.equal(r.voided, true);
});

test('ties under the whale go to the card played first', () => {
  const r = resolveTrick(plays(num('green', 10), num('yellow', 10), whale()));
  assert.equal(r.winner, 0);
});

test('a 14 still pays its bonus under the whale', () => {
  const r = resolveTrick(plays(num('green', 14), whale(), num('purple', 2)));
  assert.equal(r.winner, 0);
  assert.equal(r.bonus, 10);
});

test('no capture bonus is possible under the whale', () => {
  // Normally a mermaid taking the skull king is worth 40.
  const r = resolveTrick(plays(card('skullking'), card('mermaid'), whale(), num('green', 4)));
  assert.equal(r.winner, 3);
  assert.equal(r.bonus, 0);
});

/* ---------- the tiny shrimp ---------- */

test('the shrimp makes the lowest number win regardless of suit', () => {
  const r = resolveTrick(plays(num('green', 9), shrimp(), num('yellow', 12), num('purple', 3)));
  assert.equal(r.winner, 3, 'purple 3 is lowest');
});

test('the shrimp also strips specials and trump', () => {
  const r = resolveTrick(plays(card('skullking'), num('black', 8), shrimp(), num('green', 14)));
  assert.equal(r.winner, 1, 'black 8 is the lowest number present');
});

test('the shrimp voids a trick with no number cards in it', () => {
  const r = resolveTrick(plays(card('mermaid'), shrimp(), card('escape')));
  assert.equal(r.winner, null);
  assert.equal(r.voided, true);
});

test('ties under the shrimp go to the card played first', () => {
  const r = resolveTrick(plays(num('green', 4), num('purple', 4), shrimp()));
  assert.equal(r.winner, 0);
});

test('a 1 wins under the shrimp and a 14 still pays whoever takes it', () => {
  const r = resolveTrick(plays(num('black', 14), num('green', 1), shrimp()));
  assert.equal(r.winner, 1, 'green 1 is lowest');
  assert.equal(r.bonus, 20, 'and it still collects the black 14 in the trick');
});

/* ---------- precedence ---------- */

test('between two rule cards the one played later takes effect', () => {
  // Kraken then whale: the whale rules, so the highest number wins.
  const later = resolveTrick(plays(kraken(), num('green', 3), whale(), num('green', 8)));
  assert.equal(later.winner, 3);
  assert.equal(later.voided, undefined);

  // Whale then kraken: the kraken rules, so the trick is void.
  const voided = resolveTrick(plays(whale(), num('green', 3), kraken(), num('green', 8)));
  assert.equal(voided.winner, null);
  assert.equal(voided.voided, true);
});

test('whale then shrimp means the lowest wins, and the reverse means the highest', () => {
  const shrimpRules = resolveTrick(plays(whale(), num('green', 2), shrimp(), num('green', 9)));
  assert.equal(shrimpRules.winner, 1, 'shrimp played later, so green 2 wins');

  const whaleRules = resolveTrick(plays(shrimp(), num('green', 2), whale(), num('green', 9)));
  assert.equal(whaleRules.winner, 3, 'whale played later, so green 9 wins');
});

test('a kraken played last beats a shrimp played earlier', () => {
  const r = resolveTrick(plays(shrimp(), num('green', 2), kraken()));
  assert.equal(r.winner, null);
});

/* ---------- the base game is untouched ---------- */

test('without any rule card the ordinary rules still apply', () => {
  const r = resolveTrick(plays(num('green', 9), card('skullking'), card('mermaid')));
  assert.equal(r.winner, 2, 'mermaid still takes the skull king');
  assert.equal(r.bonus, 40);
  assert.equal(r.voided, undefined);
});

/* ---------- engine: a trick with no winner ---------- */

test('a voided trick awards nobody, and the would-have-won seat leads next', () => {
  // Two seats, round 2. Seat 0 holds the kraken and a low card; seat 1 holds
  // two high cards, so seat 1 would have won the trick the kraken voids.
  const s = stateForRollout({
    seatCount: 2, round: 2, rounds: 10, bonusOnlyIfHit: true, seaCreatures: true,
    hands: [[kraken(), num('green', 2)], [num('green', 13), num('green', 12)]],
    bids: [0, 2], tricksWon: [0, 0], bonuses: [0, 0],
    trick: [], trickLead: 0, toAct: 0
  });

  let next = applyAction(s, { type: 'PLAY', seat: 0, cardId: 'kraken' });
  next = applyAction(next, { type: 'PLAY', seat: 1, cardId: 'green-13' });

  assert.deepEqual(next.tricksWon, [0, 0], 'nobody took the trick');
  assert.deepEqual(next.bonuses, [0, 0]);
  assert.equal(next.completedTricks.length, 1);
  assert.equal(next.completedTricks[0].winner, null);
  assert.equal(next.completedTricks[0].voided, true);
  assert.equal(next.toAct, 1, 'the seat that would have won leads next');
  assert.equal(next.trickLead, 1);
  assert.equal(next.phase, 'playing');
});

test('a round still ends when every hand empties, voids included', () => {
  const s = stateForRollout({
    seatCount: 2, round: 1, rounds: 10, bonusOnlyIfHit: true, seaCreatures: true,
    hands: [[kraken()], [num('green', 13)]],
    bids: [0, 1], tricksWon: [0, 0], bonuses: [0, 0],
    trick: [], trickLead: 0, toAct: 0
  });
  let next = applyAction(s, { type: 'PLAY', seat: 0, cardId: 'kraken' });
  next = applyAction(next, { type: 'PLAY', seat: 1, cardId: 'green-13' });

  assert.equal(next.phase, 'roundEnd');
  const row = next.history[0];
  assert.equal(row[0].won, 0);
  assert.equal(row[1].won, 0, 'the trick was voided, so even the leader took none');
  assert.equal(row[0].score, 10, 'bid 0 and took 0: made it');
  assert.equal(row[1].score, -10, 'bid 1 and took 0: missed it');
});

test('with sea creatures a round can award fewer tricks than it deals', () => {
  let sawVoid = false;
  for (let seed = 1; seed <= 40 && !sawVoid; seed++) {
    const state = runMatch({
      seed, seatCount: 4, rounds: 6, seaCreatures: true, decide: heuristicDecide
    });
    for (let r = 0; r < state.history.length; r++) {
      const won = state.history[r].reduce((a, c) => a + c.won, 0);
      assert.ok(won <= r + 1, `round ${r + 1} awarded ${won} of ${r + 1} tricks`);
      if (won < r + 1) sawVoid = true;
    }
  }
  assert.ok(sawVoid, 'expected at least one voided trick across 40 matches');
});

test('without sea creatures every trick still finds a winner', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const state = runMatch({
      seed, seatCount: 4, rounds: 5, seaCreatures: false, decide: heuristicDecide
    });
    state.history.forEach((row, r) => {
      assert.equal(row.reduce((a, c) => a + c.won, 0), r + 1);
    });
  }
});

test('the deck-size guard accounts for the extra cards', () => {
  // 73 cards: 10 seats x 7 rounds = 70 fits the big deck but not the base one.
  assert.equal(maxSeatsFor(7), 10);
  assert.equal(maxSeatsFor(7, { seaCreatures: true }), 10);
  assert.equal(maxSeatsFor(10), 7);
  assert.equal(maxSeatsFor(10, { seaCreatures: true }), 7);
  assert.throws(() => startMatch({
    seed: 1, seatCount: 8, rounds: 10, bonusOnlyIfHit: true, seaCreatures: true
  }), /deck holds 73/);
});

/* ---------- search must know which deck is in play ---------- */

test('unseen cards follow the deck actually in use', () => {
  const hand = [num('green', 9)];
  const base = viewFor({ seatCount: 2, round: 1, handSizes: [1, 1] });
  const big = { ...base, seaCreatures: true };

  const baseUnseen = unseenCards(base, hand).map((c) => c.id);
  const bigUnseen = unseenCards(big, hand).map((c) => c.id);

  for (const id of ['kraken', 'whale', 'shrimp']) {
    assert.ok(!baseUnseen.includes(id), `${id} must not be imagined in a base game`);
    assert.ok(bigUnseen.includes(id), `${id} must be considered when it is in the deck`);
  }
  assert.equal(baseUnseen.length, 69);
  assert.equal(bigUnseen.length, 72);
});

/* ---------- bots ---------- */

test('the sea creatures are worth no tricks in hand evaluation', () => {
  assert.equal(evaluateHand([kraken(), whale(), shrimp()], 4), 0);
  const withThem = evaluateHand([card('skullking'), kraken()], 4);
  const without = evaluateHand([card('skullking')], 4);
  assert.equal(withThem, without, 'they add nothing to an expected trick count');
});

test('a bot sheds a plain escape before a sea creature', () => {
  // Bid filled, so everything legal is a discard: the escape should go first.
  const view = viewFor({
    seatCount: 2, round: 3, bids: [0, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [3, 2]
  });
  const hand = [card('escape'), kraken(), whale()];
  const { cardId } = choosePlay({ view, hand, seat: 0, tier: 'medium', rng: makeRng(1) });
  assert.equal(cardId, 'escape');
});

test('a bot never picks a sea creature when it needs the trick', () => {
  const view = viewFor({
    seatCount: 2, round: 3, bids: [3, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [3, 2]
  });
  const hand = [kraken(), whale(), num('green', 9)];
  const { cardId } = choosePlay({ view, hand, seat: 0, tier: 'medium', rng: makeRng(1) });
  assert.equal(cardId, 'green-9', 'the only card that can actually win');
});

test('every tier plays sea-creature matches without an illegal action', () => {
  for (const tier of ['easy', 'medium', 'hard']) {
    for (let seed = 1; seed <= 15; seed++) {
      const state = runMatch({
        seed, seatCount: 4, rounds: 5, seaCreatures: true,
        decide: (view, hand, seat) => {
          const action = heuristicDecide(view, hand, seat, tier);
          if (action.type === 'PLAY') {
            const legal = legalMoves(hand, view.trick).map((c) => c.id);
            assert.ok(legal.includes(action.cardId),
              `${tier} chose illegal ${action.cardId}`);
          }
          return action;
        }
      });
      assert.equal(state.phase, 'matchEnd');
    }
  }
});

test('discard order among the unwinnable cards is escape, then whale or shrimp, then kraken', () => {
  const view = viewFor({
    seatCount: 2, round: 4, bids: [0, 0], tricksWon: [0, 0],
    trick: [{ seat: 1, card: num('green', 5) }], toAct: 0, handSizes: [4, 3]
  });
  const pick = (hand) => choosePlay({ view, hand, seat: 0, tier: 'medium', rng: makeRng(1) }).cardId;
  assert.equal(pick([kraken(), whale(), shrimp(), card('escape')]), 'escape');
  assert.equal(pick([kraken(), whale(), shrimp()]), 'whale', 'whale and shrimp go before the kraken');
  assert.equal(pick([kraken(), shrimp()]), 'shrimp');
  assert.equal(pick([kraken()]), 'kraken', 'and the kraken last of all');
});

test('a strength is always a real number, never NaN', () => {
  // Regression guard: these kinds used to fall through to the number-card
  // branch, where card.rank is undefined and the strength came out NaN.
  const view = viewFor({ seatCount: 2, round: 3, bids: [0, 0], tricksWon: [0, 0], toAct: 0 });
  for (const c of [kraken(), whale(), shrimp()]) {
    const { cardId } = choosePlay({ view, hand: [c], seat: 0, tier: 'medium', rng: makeRng(1) });
    assert.equal(cardId, c.id);
  }
});
