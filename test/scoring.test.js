import test from 'node:test';
import assert from 'node:assert/strict';
import { roundScore } from '../js/scoring.js';

test('zero bid hit scores ten times the round number', () => {
  assert.equal(roundScore(1, 0, 0, 0, true), 10);
  assert.equal(roundScore(3, 0, 0, 0, true), 30);
  assert.equal(roundScore(10, 0, 0, 0, true), 100);
});

test('zero bid missed loses ten times the round number', () => {
  assert.equal(roundScore(3, 0, 1, 0, true), -30);
  assert.equal(roundScore(10, 0, 4, 0, true), -100);
});

test('positive bid hit scores twenty per trick bid', () => {
  assert.equal(roundScore(5, 3, 3, 0, true), 60);
  assert.equal(roundScore(9, 1, 1, 0, true), 20);
});

test('positive bid missed loses ten per trick off, in either direction', () => {
  assert.equal(roundScore(5, 3, 1, 0, true), -20);
  assert.equal(roundScore(5, 3, 5, 0, true), -20);
  assert.equal(roundScore(5, 3, 0, 0, true), -30);
});

test('bonus is added to a hit bid', () => {
  assert.equal(roundScore(5, 2, 2, 30, true), 70);
  assert.equal(roundScore(4, 0, 0, 20, true), 60);
});

test('bonusOnlyIfHit drops the bonus on a missed bid', () => {
  assert.equal(roundScore(5, 2, 1, 30, true), -10);
  assert.equal(roundScore(4, 0, 2, 20, true), -40);
});

test('bonus survives a missed bid when bonusOnlyIfHit is off', () => {
  assert.equal(roundScore(5, 2, 1, 30, false), 20);
  assert.equal(roundScore(4, 0, 2, 20, false), -20);
});

test('missing or non-numeric inputs are treated as zero', () => {
  assert.equal(roundScore(2, undefined, undefined, undefined, true), 20);
  assert.equal(roundScore(2, '', '', '', true), 20);
  assert.equal(roundScore(3, '2', '2', '10', true), 50);
});

test('a wager is added to a hit bid and to a missed one', () => {
  assert.equal(roundScore(5, 2, 2, 0, true, 20), 60);
  assert.equal(roundScore(5, 2, 1, 0, true, -20), -30);
});

test('a wager survives bonusOnlyIfHit cancelling the bonus', () => {
  // Bid missed: base -10, the 30 bonus is forfeited, the lost wager is still owed.
  assert.equal(roundScore(5, 2, 1, 30, true, -20), -30);
  // Bid hit: base 40, bonus 30 lands, the lost wager still comes off.
  assert.equal(roundScore(5, 2, 2, 30, true, -20), 50);
});

test('a wager is treated as zero when absent or non-numeric', () => {
  assert.equal(roundScore(5, 2, 2, 30, true), roundScore(5, 2, 2, 30, true, 0));
  assert.equal(roundScore(7, 0, 3, 10, false), roundScore(7, 0, 3, 10, false, undefined));
  assert.equal(roundScore(3, 1, 1, 0, true, ''), 20);
});

test('bonusOnlyIfHit forgives a lost bonus but never a penalty', () => {
  // A missed bid forfeits points you earned...
  assert.equal(roundScore(5, 2, 1, 30, true), -10);
  // ...but a penalty is owed whatever the bid did, the same way a wager is.
  assert.equal(roundScore(5, 2, 1, -30, true), -40);
  assert.equal(roundScore(4, 0, 2, -20, true), -60);
  // With the rule off, both signs land as they always did.
  assert.equal(roundScore(5, 2, 1, -30, false), -40);
});
