import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, shuffle, randomSeed } from '../js/rng.js';

test('the same seed produces the same sequence', () => {
  const a = makeRng(12345);
  const b = makeRng(12345);
  const seqA = Array.from({ length: 20 }, () => a());
  const seqB = Array.from({ length: 20 }, () => b());
  assert.deepEqual(seqA, seqB);
});

test('different seeds produce different sequences', () => {
  const a = Array.from({ length: 20 }, makeRng(1));
  const b = Array.from({ length: 20 }, makeRng(2));
  assert.notDeepEqual(a, b);
});

test('generated values stay in the unit interval', () => {
  const rng = makeRng(99);
  for (let i = 0; i < 500; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1, `${v} out of range`);
  }
});

test('shuffle returns a permutation without mutating its input', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const copy = input.slice();
  const out = shuffle(input, makeRng(7));
  assert.deepEqual(input, copy, 'input untouched');
  assert.equal(out.length, input.length);
  assert.deepEqual(out.slice().sort((x, y) => x - y), copy);
});

test('shuffling with the same seed gives the same order', () => {
  const input = Array.from({ length: 40 }, (_, i) => i);
  assert.deepEqual(shuffle(input, makeRng(42)), shuffle(input, makeRng(42)));
});

test('shuffling actually reorders', () => {
  const input = Array.from({ length: 40 }, (_, i) => i);
  assert.notDeepEqual(shuffle(input, makeRng(42)), input);
});

test('randomSeed produces a non-negative integer', () => {
  const s = randomSeed();
  assert.equal(typeof s, 'number');
  assert.ok(Number.isInteger(s) && s >= 0);
});
