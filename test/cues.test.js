import test from 'node:test';
import assert from 'node:assert/strict';
import { handRevealKey } from '../js/cues.js';

const state = (over = {}) => ({
  phase: 'playing', round: 3, completedTricks: [], trick: [], ...over
});

test('a freshly dealt round asks for the hand while the human is bidding', () => {
  assert.equal(handRevealKey(state({ phase: 'bidding' }), true), 'bid:3');
});

test('bidding does not ask while the wait is on someone else', () => {
  assert.equal(handRevealKey(state({ phase: 'bidding' }), false), null);
});

test('the first moment of play asks for the hand', () => {
  assert.equal(handRevealKey(state(), false), 'play:3');
});

test('it stops asking once the round is under way', () => {
  assert.equal(handRevealKey(state({ trick: [{ seat: 1 }] }), false), null);
  assert.equal(handRevealKey(state({ completedTricks: [{ winner: 0 }] }), false), null);
});

test('the key changes every round, so each deal fires once', () => {
  const keys = [1, 2, 3].map((round) => handRevealKey(state({ phase: 'bidding', round }), true));
  assert.deepEqual(keys, ['bid:1', 'bid:2', 'bid:3']);
  assert.equal(new Set(keys).size, 3);
});

test('bidding and playing in the same round are distinct moments', () => {
  const bid = handRevealKey(state({ phase: 'bidding', round: 4 }), true);
  const play = handRevealKey(state({ round: 4 }), false);
  assert.notEqual(bid, play, 'locking a bid must be able to fire after the deal did');
});

test('round summaries and the end of a match ask for nothing', () => {
  assert.equal(handRevealKey(state({ phase: 'roundEnd' }), false), null);
  assert.equal(handRevealKey(state({ phase: 'matchEnd' }), false), null);
});

test('a missing state is handled', () => {
  assert.equal(handRevealKey(null, true), null);
  assert.equal(handRevealKey(undefined, false), null);
});
