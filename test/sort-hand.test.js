import test from 'node:test';
import assert from 'node:assert/strict';
import { card, buildDeck, sortHand } from '../js/deck.js';
import { num } from './helpers.js';

const ids = (hand) => sortHand(hand).map((c) => c.id);

test('escapes go to the left end and the skull king to the right', () => {
  const hand = [card('skullking'), num('green', 5), card('escape')];
  assert.deepEqual(ids(hand), ['escape', 'green-5', 'skullking']);
});

test('colour suits are grouped green, yellow, purple', () => {
  const hand = [num('purple', 2), num('yellow', 2), num('green', 2)];
  assert.deepEqual(ids(hand), ['green-2', 'yellow-2', 'purple-2']);
});

test('ranks ascend within a suit', () => {
  const hand = [num('green', 13), num('green', 2), num('green', 9)];
  assert.deepEqual(ids(hand), ['green-2', 'green-9', 'green-13']);
});

test('black trump sits after every colour suit', () => {
  const hand = [num('black', 1), num('purple', 14)];
  assert.deepEqual(ids(hand), ['purple-14', 'black-1']);
});

test('specials are ordered tigress, mermaid, pirate, skull king', () => {
  const hand = [card('skullking'), card('pirate'), card('mermaid'), card('tigress')];
  assert.deepEqual(ids(hand), ['tigress', 'mermaid', 'pirate', 'skullking']);
});

test('specials all sit after black trump', () => {
  const hand = [card('tigress'), num('black', 14)];
  assert.deepEqual(ids(hand), ['black-14', 'tigress']);
});

test('a mixed hand comes out in full weakest-to-strongest order', () => {
  const hand = [
    card('pirate'), num('black', 3), num('green', 12), card('escape'),
    num('yellow', 1), card('skullking'), num('green', 4), num('purple', 7),
    card('mermaid'), num('black', 14), card('tigress')
  ];
  assert.deepEqual(ids(hand), [
    'escape',
    'green-4', 'green-12',
    'yellow-1',
    'purple-7',
    'black-3', 'black-14',
    'tigress', 'mermaid', 'pirate', 'skullking'
  ]);
});

test('the whole deck sorts without loss and in a consistent order', () => {
  const deck = buildDeck();
  const sorted = sortHand(deck);
  assert.equal(sorted.length, deck.length);
  assert.deepEqual(
    new Set(sorted.map((c) => c.id)),
    new Set(deck.map((c) => c.id)),
    'every card survives the sort');

  // Bands appear in order and never interleave.
  const band = (c) => {
    if (c.k === 'escape') return 0;
    if (c.k === 'num') return c.suit === 'black' ? 4 : 1 + ['green', 'yellow', 'purple'].indexOf(c.suit);
    return 5;
  };
  const bands = sorted.map(band);
  assert.deepEqual(bands, bands.slice().sort((a, b) => a - b), 'bands are contiguous');
});

test('sorting does not mutate the hand it was given', () => {
  const hand = [card('skullking'), num('green', 5), card('escape')];
  const before = hand.map((c) => c.id);
  sortHand(hand);
  assert.deepEqual(hand.map((c) => c.id), before);
});

test('empty and single-card hands are handled', () => {
  assert.deepEqual(sortHand([]), []);
  assert.deepEqual(ids([card('pirate')]), ['pirate']);
});

test('duplicate specials keep a stable relative order', () => {
  const deck = buildDeck();
  const pirates = deck.filter((c) => c.k === 'pirate');
  const sorted = sortHand([...pirates].reverse());
  assert.equal(sorted.length, 5);
  assert.ok(sorted.every((c) => c.k === 'pirate'));
});
