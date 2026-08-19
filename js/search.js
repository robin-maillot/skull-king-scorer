/* Determinized Monte Carlo search (PIMC) for the Hard tier.
 *
 * Skull King is imperfect-information: we cannot see the other hands. So we
 * guess them -- repeatedly, consistently with everything observed -- play each
 * guess out with the heuristic policy, and average the score. That is a
 * "determinization"; the average over many of them is the estimate.
 *
 * Rollouts go through the real engine (stateForRollout + applyAction) rather
 * than a second copy of the rules, so search can never drift from play.
 *
 * DOM-free: this module is what the Web Worker loads.
 */

import { buildDeck, isNumber, leadSuitOf, legalMoves } from './deck.js';
import { makeRng, shuffle } from './rng.js';
import { stateForRollout, applyAction, publicView } from './engine.js';
import { chooseBid, choosePlay } from './bots.js';
import { roundScore } from './scoring.js';

/* Cards that could be in someone else's hand: the deck, less our own hand,
 * less everything already on the table.
 *
 * The deck must match the one actually in play. Get this wrong and Hard bots
 * imagine Krakens in a base game, or never expect one when it is in the deck. */
export function unseenCards(view, hand) {
  const seen = new Set(hand.map((c) => c.id));
  for (const played of view.trick) seen.add(played.card.id);
  for (const trick of view.completedTricks) {
    for (const played of trick.plays) seen.add(played.card.id);
  }
  return buildDeck({ seaCreatures: view.seaCreatures }).filter((c) => !seen.has(c.id));
}

/* Suits each seat has demonstrably run out of.
 *
 * Only an off-suit *number* card proves a void: special cards are legal at any
 * time, so playing one tells us nothing. */
export function voidsOf(view) {
  const voids = Array.from({ length: view.seatCount }, () => new Set());
  const scan = (plays) => {
    const lead = leadSuitOf(plays);
    if (!lead) return;
    for (const played of plays) {
      if (isNumber(played.card) && played.card.suit !== lead) voids[played.seat].add(lead);
    }
  };
  for (const trick of view.completedTricks) scan(trick.plays);
  scan(view.trick);
  return voids;
}

/* One plausible deal of the unseen cards, matching known hand sizes and
 * avoiding suits a seat has shown it is void in. Falls back to an
 * unconstrained deal if the constraints cannot be satisfied. */
export function determinize({ view, hand, seat, unseen, voids, rng }) {
  const others = [];
  for (let s = 0; s < view.seatCount; s++) if (s !== seat) others.push(s);
  /* Fill the most constrained seats first. */
  others.sort((a, b) => voids[b].size - voids[a].size);

  for (let attempt = 0; attempt < 8; attempt++) {
    const pool = shuffle(unseen, rng);
    const hands = Array(view.seatCount).fill(null);
    hands[seat] = hand.slice();
    const taken = new Set();
    let ok = true;

    for (const s of others) {
      const need = view.handSizes[s];
      const picked = [];
      for (const c of pool) {
        if (picked.length === need) break;
        if (taken.has(c.id)) continue;
        if (isNumber(c) && voids[s].has(c.suit)) continue;
        picked.push(c);
        taken.add(c.id);
      }
      if (picked.length < need) { ok = false; break; }
      hands[s] = picked;
    }
    if (ok) return hands;
  }

  const pool = shuffle(unseen, rng);
  const hands = Array(view.seatCount).fill(null);
  hands[seat] = hand.slice();
  let at = 0;
  for (const s of others) {
    hands[s] = pool.slice(at, at + view.handSizes[s]);
    at += view.handSizes[s];
  }
  return hands;
}

/* Play a rollout state to the end of the round with the heuristic policy. */
function playOut(state, rng) {
  let s = state;
  while (s.phase === 'playing') {
    const seat = s.toAct;
    const play = choosePlay({
      view: publicView(s), hand: s.hands[seat], seat, tier: 'medium', rng
    });
    s = applyAction(s, { type: 'PLAY', seat, ...play });
  }
  return s;
}

/* Every legal play, Tigress expanded into both declarations. */
function playOptions(view, hand) {
  const options = [];
  for (const c of legalMoves(hand, view.trick)) {
    if (c.k === 'tigress') {
      options.push({ cardId: c.id, tigressAs: 'pirate' });
      options.push({ cardId: c.id, tigressAs: 'escape' });
    } else {
      options.push({ cardId: c.id, tigressAs: undefined });
    }
  }
  return options;
}

function rolloutState(view, hands, toAct) {
  return stateForRollout({
    seatCount: view.seatCount,
    round: view.round,
    rounds: view.rounds,
    bonusOnlyIfHit: view.bonusOnlyIfHit,
    seaCreatures: view.seaCreatures,
    hands,
    bids: view.bids.map((b) => (b == null ? 0 : b)),
    tricksWon: view.tricksWon,
    bonuses: view.bonuses,
    trick: view.trick,
    trickLead: view.trickLead,
    toAct
  });
}

/* Pick a card by averaging the round score over determinized rollouts.
 * Returns { cardId, tigressAs }; falls back to the heuristic if the budget is
 * already spent or every rollout failed. */
export function searchPlay({
  view, hand, seat,
  rollouts = 80, rng = makeRng(1), now = () => 0, deadlineAt = Infinity
}) {
  const options = playOptions(view, hand);
  if (options.length === 1) return options[0];

  const unseen = unseenCards(view, hand);
  const voids = voidsOf(view);
  const per = Math.max(1, Math.floor(rollouts / options.length));

  let best = null;
  for (const option of options) {
    let total = 0;
    let n = 0;
    for (let i = 0; i < per; i++) {
      if (now() > deadlineAt) break;
      try {
        const hands = determinize({ view, hand, seat, unseen, voids, rng });
        const started = applyAction(rolloutState(view, hands, seat), {
          type: 'PLAY', seat, ...option
        });
        const done = playOut(started, rng);
        total += done.history[view.round - 1][seat].score;
        n++;
      } catch (e) {
        /* A failed determinization is a lost sample, not a lost turn. */
      }
    }
    if (!n) continue;
    const ev = total / n;
    if (!best || ev > best.ev) best = { ...option, ev };
  }

  if (!best) return choosePlay({ view, hand, seat, tier: 'medium', rng });
  return { cardId: best.cardId, tigressAs: best.tigressAs };
}

/* Pick a bid from the distribution of tricks this hand actually takes.
 *
 * One batch of rollouts gives a (tricks, bonus) sample set, and every
 * candidate bid is then scored against that same set. The rollouts use the
 * heuristic bid as a stand-in for our own, which is an approximation -- the
 * play policy really does depend on the bid -- taken deliberately because it
 * costs one batch instead of one per candidate. */
export function searchBid({
  view, hand, seat,
  rollouts = 80, rng = makeRng(1), now = () => 0, deadlineAt = Infinity
}) {
  const provisional = chooseBid({
    round: view.round, seatCount: view.seatCount, hand, tier: 'medium'
  });

  const unseen = unseenCards(view, hand);
  const voids = voidsOf(view);
  const zeros = Array(view.seatCount).fill(0);
  const samples = [];

  for (let i = 0; i < rollouts; i++) {
    if (now() > deadlineAt) break;
    try {
      const hands = determinize({ view, hand, seat, unseen, voids, rng });
      const bids = hands.map((h, s) => (s === seat ? provisional : chooseBid({
        round: view.round, seatCount: view.seatCount, hand: h, tier: 'medium'
      })));
      const done = playOut(rolloutState(
        { ...view, bids, tricksWon: zeros, bonuses: zeros, trick: [] },
        hands, view.trickLead
      ), rng);
      samples.push({ won: done.tricksWon[seat], bonus: done.bonuses[seat] });
    } catch (e) {
      /* skip this sample */
    }
  }

  if (!samples.length) return provisional;

  let best = null;
  for (let bid = 0; bid <= hand.length; bid++) {
    const ev = samples.reduce((sum, s) =>
      sum + roundScore(view.round, bid, s.won, s.bonus, view.bonusOnlyIfHit), 0) / samples.length;
    if (!best || ev > best.ev) best = { bid, ev };
  }
  return best.bid;
}
