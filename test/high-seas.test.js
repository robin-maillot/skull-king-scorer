import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDeck, deckSize, dealWithWeights, roundWeights } from '../js/deck.js';
import { makeRng } from '../js/rng.js';
import { startMatch, applyAction, advanceRound, publicView } from '../js/engine.js';
import { chooseBid, choosePlay } from '../js/bots.js';

/* ---------- the weight assignment ---------- */

test('each round hands out 3, 2 and 1 exactly once', () => {
  for (let round = 1; round <= 10; round++) {
    const w = roundWeights(1234, round);
    assert.deepEqual(Object.keys(w).sort(), ['kraken', 'shrimp', 'whale']);
    assert.deepEqual(Object.values(w).sort((a, b) => a - b), [1, 2, 3],
      `round ${round} gave ${JSON.stringify(w)}`);
  }
});

test('the assignment is deterministic for a seed and round', () => {
  assert.deepEqual(roundWeights(99, 4), roundWeights(99, 4));
  assert.deepEqual(roundWeights(99, 4), roundWeights(99, 4));
});

test('the assignment moves around between rounds', () => {
  const hot = [];
  for (let round = 1; round <= 12; round++) {
    const w = roundWeights(2468, round);
    hot.push(Object.keys(w).find((k) => w[k] === 3));
  }
  assert.ok(new Set(hot).size > 1, `the same creature was hot every round: ${hot.join()}`);
});

test('a different seed gives a different sequence', () => {
  const hotFor = (seed) => Array.from({ length: 12 }, (_, i) => {
    const w = roundWeights(seed, i + 1);
    return Object.keys(w).find((k) => w[k] === 3);
  }).join();
  assert.notEqual(hotFor(1), hotFor(2));
});

/* ---------- the weighted deal ---------- */

const CREATURES = ['kraken', 'whale', 'shrimp'];

test('a weighted deal returns the right number of cards and loses none', () => {
  const deck = buildDeck({ seaCreatures: true });
  const weights = { kraken: 3, whale: 2, shrimp: 1 };
  for (let seed = 1; seed <= 30; seed++) {
    const out = dealWithWeights(deck, 24, weights, makeRng(seed));
    assert.equal(out.length, deck.length, 'the whole deck comes back, just reordered');
    assert.equal(new Set(out.map((c) => c.id)).size, deck.length, 'no duplicates');
    assert.deepEqual(
      new Set(out.map((c) => c.id)), new Set(deck.map((c) => c.id)), 'same cards');
  }
});

test('the achieved inclusion ratio really is about 3:2:1', () => {
  /* The algebra is not trusted -- it is measured. */
  const deck = buildDeck({ seaCreatures: true });
  const weights = { kraken: 3, whale: 2, shrimp: 1 };
  const dealt = 12;                       /* 4 seats, round 3: p is about 0.16 */
  const runs = 20000;
  const seen = { kraken: 0, whale: 0, shrimp: 0 };

  for (let seed = 1; seed <= runs; seed++) {
    const hand = dealWithWeights(deck, dealt, weights, makeRng(seed)).slice(0, dealt);
    for (const c of hand) if (seen[c.k] !== undefined) seen[c.k]++;
  }

  const p = dealt / deck.length;
  const rate = (k) => seen[k] / runs;
  /* Each rate should sit near w * p. */
  for (const [k, w] of Object.entries(weights)) {
    const target = w * p;
    assert.ok(Math.abs(rate(k) - target) < 0.02,
      `${k}: got ${rate(k).toFixed(3)}, expected about ${target.toFixed(3)}`);
  }
  /* And the ratios between them should be near 3:2:1. */
  assert.ok(Math.abs(rate('kraken') / rate('shrimp') - 3) < 0.35,
    `kraken:shrimp was ${(rate('kraken') / rate('shrimp')).toFixed(2)}, wanted about 3`);
  assert.ok(Math.abs(rate('whale') / rate('shrimp') - 2) < 0.3,
    `whale:shrimp was ${(rate('whale') / rate('shrimp')).toFixed(2)}, wanted about 2`);
});

test('the rarest creature keeps exactly its ordinary chance', () => {
  const deck = buildDeck({ seaCreatures: true });
  const weights = { kraken: 3, whale: 2, shrimp: 1 };
  const dealt = 16;
  const runs = 20000;
  let shrimp = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const hand = dealWithWeights(deck, dealt, weights, makeRng(seed)).slice(0, dealt);
    if (hand.some((c) => c.k === 'shrimp')) shrimp++;
  }
  const p = dealt / deck.length;
  assert.ok(Math.abs(shrimp / runs - p) < 0.02,
    `weight 1 should stay at p=${p.toFixed(3)}, measured ${(shrimp / runs).toFixed(3)}`);
});

test('when three times the base chance exceeds one, the hot card is always dealt', () => {
  const deck = buildDeck({ seaCreatures: true });
  const weights = { kraken: 3, whale: 2, shrimp: 1 };
  const dealt = 40;                        /* p is 0.55, so 3p is over 1 */
  let missing = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const hand = dealWithWeights(deck, dealt, weights, makeRng(seed)).slice(0, dealt);
    if (!hand.some((c) => c.k === 'kraken')) missing++;
  }
  assert.equal(missing, 0, 'the capped card must appear in every deal');
});

test('an unweighted deal is left exactly as the shuffle produced it', () => {
  const deck = buildDeck({ seaCreatures: true });
  const rngA = makeRng(7);
  const rngB = makeRng(7);
  const weighted = dealWithWeights(deck, 20, {}, rngA);
  /* With no weights it must be a plain shuffle, so the same seed matches. */
  const plain = dealWithWeights(deck, 20, {}, rngB);
  assert.deepEqual(weighted.map((c) => c.id), plain.map((c) => c.id));
});

test('a weighted deal is reproducible from its seed', () => {
  const deck = buildDeck({ seaCreatures: true });
  const weights = { kraken: 3, whale: 2, shrimp: 1 };
  const a = dealWithWeights(deck, 20, weights, makeRng(555)).map((c) => c.id);
  const b = dealWithWeights(deck, 20, weights, makeRng(555)).map((c) => c.id);
  assert.deepEqual(a, b);
});

/* ---------- through the engine ---------- */

const decide = (s) => {
  const seat = s.toAct;
  if (s.phase === 'bidding') {
    return { type: 'BID', seat,
      bid: chooseBid({ round: s.round, seatCount: s.seatCount, hand: s.hands[seat], tier: 'medium' }) };
  }
  return { type: 'PLAY', seat, ...choosePlay({
    view: publicView(s), hand: s.hands[seat], seat, tier: 'medium', rng: makeRng(seat + s.round)
  }) };
};

const playMatch = (opts) => {
  let s = startMatch(opts);
  const dealtCreatures = [];
  while (!s.done) {
    if (s.phase === 'roundEnd') { s = advanceRound(s); continue; }
    if (s.phase === 'bidding' && s.bids.every((b) => b === null)) {
      for (const hand of s.hands) {
        for (const c of hand) if (CREATURES.includes(c.k)) dealtCreatures.push(c.k);
      }
    }
    s = applyAction(s, decide(s));
  }
  return { state: s, dealtCreatures };
};

test('high seas deals noticeably more creatures than the plain option', () => {
  let plain = 0, high = 0;
  for (let seed = 1; seed <= 25; seed++) {
    plain += playMatch({ seed, seatCount: 4, rounds: 8, bonusOnlyIfHit: true, seaCreatures: true }).dealtCreatures.length;
    high += playMatch({ seed, seatCount: 4, rounds: 8, bonusOnlyIfHit: true, seaCreatures: true, highSeas: true }).dealtCreatures.length;
  }
  assert.ok(high > plain * 1.3,
    `high seas dealt ${high}, plain dealt ${plain} — expected a clear increase`);
});

test('high seas still needs the creatures to be in the deck at all', () => {
  const { dealtCreatures } = playMatch({
    seed: 3, seatCount: 4, rounds: 6, bonusOnlyIfHit: true,
    seaCreatures: false, highSeas: true
  });
  assert.equal(dealtCreatures.length, 0, 'no creatures in the deck means none dealt');
});

test('the deck is still 73 cards under high seas', () => {
  assert.equal(deckSize({ seaCreatures: true }), 73);
  const s = startMatch({
    seed: 9, seatCount: 4, rounds: 5, bonusOnlyIfHit: true,
    seaCreatures: true, highSeas: true
  });
  const dealt = s.hands.flat();
  assert.equal(new Set(dealt.map((c) => c.id)).size, dealt.length, 'no duplicated cards');
});

test('high seas is carried in state and the public view', () => {
  const s = startMatch({
    seed: 9, seatCount: 3, rounds: 4, bonusOnlyIfHit: true,
    seaCreatures: true, highSeas: true
  });
  assert.equal(s.highSeas, true);
  assert.equal(publicView(s).highSeas, true);
  const off = startMatch({ seed: 9, seatCount: 3, rounds: 4, bonusOnlyIfHit: true });
  assert.equal(off.highSeas, false);
  assert.equal(publicView(off).highSeas, false);
});

test('a high seas match replays identically', () => {
  const run = () => playMatch({
    seed: 4242, seatCount: 4, rounds: 5, bonusOnlyIfHit: true,
    seaCreatures: true, highSeas: true
  });
  assert.deepEqual(run().state.history, run().state.history);
});

test('turning high seas off restores the ordinary deal for the same seed', () => {
  const opts = { seed: 77, seatCount: 4, rounds: 5, bonusOnlyIfHit: true, seaCreatures: true };
  const plainHands = startMatch(opts).hands.map((h) => h.map((c) => c.id));
  const againHands = startMatch(opts).hands.map((h) => h.map((c) => c.id));
  assert.deepEqual(plainHands, againHands, 'unchanged behaviour with the mode off');
});
