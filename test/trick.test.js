import test from 'node:test';
import assert from 'node:assert/strict';
import { card } from '../js/deck.js';
import { resolveTrick } from '../js/trick.js';

/* Build plays from [card, tigressAs?] pairs, seats numbered by play order. */
const plays = (...entries) => entries.map((e, seat) =>
  Array.isArray(e) ? { seat, card: e[0], tigressAs: e[1] } : { seat, card: e });

const num = (suit, rank) => card('num', suit, rank);
const winnerOf = (...entries) => resolveTrick(plays(...entries)).winner;
const bonusOf = (...entries) => resolveTrick(plays(...entries)).bonus;

test('the highest card of the lead suit wins', () => {
  assert.equal(winnerOf(num('green', 5), num('green', 12), num('green', 3)), 1);
});

test('an off-suit colour card cannot win however high', () => {
  assert.equal(winnerOf(num('green', 2), num('yellow', 13), num('purple', 14)), 0);
});

test('black beats any colour card', () => {
  assert.equal(winnerOf(num('green', 14), num('black', 1)), 1);
});

test('the highest black card wins when several are played', () => {
  assert.equal(winnerOf(num('green', 9), num('black', 4), num('black', 11), num('black', 2)), 2);
});

test('specials beat every number card', () => {
  assert.equal(winnerOf(num('black', 14), card('pirate')), 1);
  assert.equal(winnerOf(num('black', 14), card('mermaid')), 1);
  assert.equal(winnerOf(num('black', 14), card('skullking')), 1);
});

test('the skull king beats a pirate', () => {
  assert.equal(winnerOf(card('pirate'), card('skullking')), 1);
  assert.equal(winnerOf(card('skullking'), card('pirate')), 0);
});

test('a mermaid beats the skull king', () => {
  assert.equal(winnerOf(card('skullking'), card('mermaid')), 1);
  assert.equal(winnerOf(card('mermaid'), card('skullking')), 0);
});

test('a pirate beats a mermaid', () => {
  assert.equal(winnerOf(card('mermaid'), card('pirate')), 1);
  assert.equal(winnerOf(card('pirate'), card('mermaid')), 0);
});

test('with skull king, pirate and mermaid all present the mermaid wins', () => {
  assert.equal(winnerOf(card('skullking'), card('pirate'), card('mermaid')), 2);
  assert.equal(winnerOf(card('mermaid'), card('pirate'), card('skullking')), 0);
  assert.equal(winnerOf(card('pirate'), card('mermaid'), card('skullking')), 1);
});

test('among equal specials the first played wins', () => {
  assert.equal(winnerOf(num('green', 3), card('pirate'), card('pirate')), 1);
  assert.equal(winnerOf(card('mermaid'), card('mermaid')), 0);
});

test('an all-escape trick goes to the first escape played', () => {
  assert.equal(winnerOf(card('escape'), card('escape'), card('escape')), 0);
  assert.equal(winnerOf(card('escape'), [card('tigress'), 'escape']), 0);
});

test('an escape lead does not stop a later number card winning', () => {
  assert.equal(winnerOf(card('escape'), num('green', 4), num('yellow', 13)), 1);
});

test('the tigress wins as a pirate and never wins as an escape', () => {
  assert.equal(winnerOf(num('black', 14), [card('tigress'), 'pirate']), 1);
  assert.equal(winnerOf(num('green', 2), [card('tigress'), 'escape']), 0);
  assert.equal(winnerOf([card('tigress'), 'pirate'], card('skullking')), 1);
});

test('escapes never win a trick that contains a number card', () => {
  assert.equal(winnerOf(card('escape'), card('escape'), num('purple', 1)), 2);
});

test('capturing a colour 14 is worth 10 and the black 14 is worth 20', () => {
  assert.equal(bonusOf(num('green', 14), card('pirate')), 10);
  assert.equal(bonusOf(num('black', 14), card('pirate')), 20);
  assert.equal(bonusOf(num('green', 14), num('yellow', 14), card('pirate')), 20,
    'every 14 in the trick pays out, on-suit or not');
});

test('a 14 the winner played themselves still pays out', () => {
  assert.equal(bonusOf(num('green', 14), num('green', 3)), 10);
});

test('several 14s in one trick all pay out', () => {
  const r = resolveTrick(plays(num('green', 14), num('black', 14)));
  assert.equal(r.winner, 1);
  assert.equal(r.bonus, 30);
});

test('a mermaid capturing the skull king is worth 40', () => {
  assert.equal(bonusOf(card('skullking'), card('mermaid')), 40);
});

test('the skull king capturing pirates is worth 30 each', () => {
  assert.equal(bonusOf(card('pirate'), card('skullking')), 30);
  assert.equal(bonusOf(card('pirate'), card('pirate'), card('skullking')), 60);
  assert.equal(bonusOf([card('tigress'), 'pirate'], card('skullking')), 30,
    'a tigress played as a pirate is a pirate for capture purposes');
});

test('a pirate capturing mermaids is worth 20 each', () => {
  assert.equal(bonusOf(card('mermaid'), card('pirate')), 20);
  assert.equal(bonusOf(card('mermaid'), card('mermaid'), card('pirate')), 40);
});

test('in the three-way trick the mermaid takes the 40 and nothing else', () => {
  const r = resolveTrick(plays(card('skullking'), card('pirate'), card('mermaid')));
  assert.equal(r.winner, 2);
  assert.equal(r.bonus, 40);
});

test('the capture bonus follows the winner, not the card that was beaten', () => {
  // Two pirates and a mermaid, no skull king: the first pirate wins and
  // collects for the mermaid it captured. The second pirate collects nothing.
  const r = resolveTrick(plays(card('pirate'), card('mermaid'), card('pirate')));
  assert.equal(r.winner, 0);
  assert.equal(r.bonus, 20);
});

test('a plain trick pays no bonus', () => {
  assert.equal(bonusOf(num('green', 5), num('green', 9)), 0);
  assert.equal(bonusOf(card('escape'), card('escape')), 0);
});

test('the winner is reported as the seat, not the play index', () => {
  const r = resolveTrick([
    { seat: 3, card: num('green', 4) },
    { seat: 0, card: num('green', 9) },
    { seat: 1, card: num('green', 2) }
  ]);
  assert.equal(r.winner, 0);
});
