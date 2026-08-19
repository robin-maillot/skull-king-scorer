import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeck, COLOUR_SUITS, legalMoves, leadSuitOf, card, isSpecial, effectiveKind
} from '../js/deck.js';

const ids = (cards) => cards.map((c) => c.id).sort();

test('the deck is 70 cards with the right composition', () => {
  const deck = buildDeck();
  assert.equal(deck.length, 70);
  const count = (k) => deck.filter((c) => c.k === k).length;
  assert.equal(count('num'), 56);
  assert.equal(count('escape'), 5);
  assert.equal(count('pirate'), 5);
  assert.equal(count('mermaid'), 2);
  assert.equal(count('skullking'), 1);
  assert.equal(count('tigress'), 1);
});

test('every card in the deck has a unique id', () => {
  const deck = buildDeck();
  assert.equal(new Set(deck.map((c) => c.id)).size, 70);
});

test('each of the four suits runs 1 to 14', () => {
  const deck = buildDeck();
  for (const suit of ['green', 'yellow', 'purple', 'black']) {
    const ranks = deck.filter((c) => c.k === 'num' && c.suit === suit)
      .map((c) => c.rank).sort((a, b) => a - b);
    assert.deepEqual(ranks, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  }
  assert.deepEqual(COLOUR_SUITS, ['green', 'yellow', 'purple']);
});

test('the lead suit is set by the first number card, not by specials', () => {
  assert.equal(leadSuitOf([]), null);
  assert.equal(leadSuitOf([card('pirate')]), null);
  assert.equal(leadSuitOf([card('escape')]), null);
  assert.equal(leadSuitOf([card('skullking')]), null);
  assert.equal(leadSuitOf([card('escape'), card('num', 'green', 5)]), 'green');
  assert.equal(leadSuitOf([card('pirate'), card('num', 'yellow', 3)]), 'yellow');
  assert.equal(
    leadSuitOf([card('num', 'green', 2), card('num', 'yellow', 9)]), 'green');
});

test('an empty trick makes the whole hand legal', () => {
  const hand = [card('num', 'green', 5), card('num', 'black', 2), card('escape')];
  assert.deepEqual(ids(legalMoves(hand, [])), ids(hand));
});

test('holding the lead suit forces following it, though specials stay legal', () => {
  const hand = [
    card('num', 'green', 5), card('num', 'green', 12),
    card('num', 'yellow', 9), card('num', 'black', 14),
    card('escape'), card('pirate'), card('tigress'),
    card('mermaid'), card('skullking')
  ];
  const legal = legalMoves(hand, [card('num', 'green', 3)]);
  const legalIds = new Set(legal.map((c) => c.id));
  assert.ok(legalIds.has(card('num', 'green', 5).id));
  assert.ok(legalIds.has(card('num', 'green', 12).id));
  assert.ok(!legalIds.has(card('num', 'yellow', 9).id), 'off-suit colour blocked');
  assert.ok(!legalIds.has(card('num', 'black', 14).id), 'black blocked while able to follow');
  for (const k of ['escape', 'pirate', 'tigress', 'mermaid', 'skullking']) {
    assert.ok(legalIds.has(card(k).id), `${k} should always be legal`);
  }
  assert.equal(legal.length, 7);
});

test('being void in the lead suit makes everything legal', () => {
  const hand = [card('num', 'yellow', 9), card('num', 'black', 2), card('escape')];
  assert.deepEqual(ids(legalMoves(hand, [card('num', 'green', 3)])), ids(hand));
});

test('a black lead must be followed with black when held', () => {
  const hand = [card('num', 'black', 4), card('num', 'green', 13), card('pirate')];
  assert.deepEqual(
    ids(legalMoves(hand, [card('num', 'black', 7)])),
    ids([card('num', 'black', 4), card('pirate')]));
});

test('everything stays legal while no number card has been played', () => {
  const hand = [card('num', 'green', 5), card('num', 'black', 2), card('mermaid')];
  assert.deepEqual(ids(legalMoves(hand, [card('pirate')])), ids(hand));
  assert.deepEqual(ids(legalMoves(hand, [card('escape')])), ids(hand));
  assert.deepEqual(
    ids(legalMoves(hand, [card('escape'), card('escape')])), ids(hand));
});

test('specials are flagged as special and numbers are not', () => {
  assert.ok(isSpecial(card('pirate')));
  assert.ok(isSpecial(card('tigress')));
  assert.ok(isSpecial(card('escape')));
  assert.ok(!isSpecial(card('num', 'black', 14)));
});

test('the tigress takes the kind it was declared as', () => {
  assert.equal(effectiveKind(card('tigress'), 'pirate'), 'pirate');
  assert.equal(effectiveKind(card('tigress'), 'escape'), 'escape');
  assert.equal(effectiveKind(card('mermaid'), 'pirate'), 'mermaid');
});
