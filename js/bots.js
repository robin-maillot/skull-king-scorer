/* Bot bidding and card play.
 *
 * DOM-free and synchronous: the same policy runs in the page, inside the
 * search worker's rollouts, and in Node tests.
 *
 * All three tiers share one hand evaluator and one play policy. They differ
 * only in how accurately they see the table and whether search is layered on
 * top, so a weak bot plays plausibly badly rather than randomly.
 */

import { legalMoves, leadSuitOf, isNumber, effectiveKind } from './deck.js';
import { resolveTrick } from './trick.js';

export const TIER_PARAMS = {
  easy: {
    label: 'Easy',
    /* Sees the table as if it were heads-up, so it overrates high cards. */
    optimisticTable: true,
    evalScale: 1.1,
    playNoise: 0.35,
    search: false
  },
  medium: {
    label: 'Medium',
    optimisticTable: false,
    evalScale: 1.0,
    playNoise: 0,
    search: false
  },
  hard: {
    label: 'Hard',
    optimisticTable: false,
    evalScale: 1.0,
    playNoise: 0,
    search: true
  }
};

/* ---------- hand evaluation ---------- */

/* Number cards get less reliable as the table grows; specials barely care. */
const numberScale = (seatCount) => Math.max(0.6, 1 - 0.07 * (seatCount - 2));
const specialScale = (seatCount) => Math.max(0.85, 1 - 0.03 * (seatCount - 2));

/* Expected tricks this hand should take. */
export function evaluateHand(hand, seatCount) {
  let expected = 0;
  let piratesSeen = 0;
  for (const c of hand) {
    switch (c.k) {
      case 'skullking': expected += 0.95 * specialScale(seatCount); break;
      case 'mermaid': expected += 0.70 * specialScale(seatCount); break;
      case 'tigress': expected += 0.65 * specialScale(seatCount); break;
      case 'pirate':
        expected += 0.72 * Math.pow(0.85, piratesSeen++) * specialScale(seatCount);
        break;
      case 'escape': break;
      /* None of these can take a trick, whatever else they do to one. */
      case 'kraken': case 'whale': case 'shrimp': break;
      case 'num': {
        const p = c.suit === 'black'
          ? 0.95 * Math.pow(Math.max(0, (c.rank - 2) / 12), 1.3)
          : 0.60 * Math.pow(Math.max(0, (c.rank - 6) / 8), 1.5);
        expected += p * numberScale(seatCount);
        break;
      }
    }
  }
  return Math.min(hand.length, expected);
}

export function chooseBid({ round, seatCount, hand, tier }) {
  const params = TIER_PARAMS[tier] || TIER_PARAMS.medium;
  const seats = params.optimisticTable ? 2 : seatCount;
  const expected = evaluateHand(hand, seats) * params.evalScale;
  /* A hopeless hand is bid at zero: worth 10 per round number if kept clean. */
  if (expected < 0.5) return 0;
  const cap = Math.min(round, hand.length);
  return Math.max(0, Math.min(cap, Math.round(expected)));
}

/* ---------- card play ---------- */

/* An ordering scalar, used to pick the cheapest or strongest option.
 * Only the ordering matters, not the absolute values. */
function strengthOf(card, tigressAs, leadSuit) {
  const kind = effectiveKind(card, tigressAs);
  switch (kind) {
    case 'skullking': return 70;
    case 'pirate': return 60;
    case 'mermaid': return 50;
    /* None of these can win, so they rank as discards -- but above a plain
     * escape, because throwing away a card that can wreck a trick costs more. */
    case 'kraken': return 3;
    case 'whale': return 2;
    case 'shrimp': return 2;
    case 'escape': return 0;
  }
  /* A number card leading a trick sets the suit, so treat it as on-suit. */
  const onLead = leadSuit === null || card.suit === leadSuit;
  if (card.suit === 'black') return 30 + card.rank;
  return onLead ? 10 + card.rank : 1 + card.rank * 0.01;
}

/* Is this trick worth spending a big card to protect? */
function trickHasBonus(trick) {
  let value = 0;
  for (const played of trick) {
    const c = played.card;
    if (isNumber(c) && c.rank === 14) value += c.suit === 'black' ? 20 : 10;
    const kind = effectiveKind(c, played.tigressAs);
    if (kind === 'skullking' || kind === 'mermaid' || kind === 'pirate') value += 20;
  }
  return value;
}

/* Every legal play, with the Tigress expanded into both declarations. */
function optionsFor(view, hand, seat) {
  const leadSuit = leadSuitOf(view.trick);
  const options = [];
  for (const card of legalMoves(hand, view.trick)) {
    const declarations = card.k === 'tigress' ? ['pirate', 'escape'] : [undefined];
    for (const tigressAs of declarations) {
      const plays = [...view.trick, { seat, card, tigressAs }];
      options.push({
        card,
        tigressAs,
        wins: resolveTrick(plays).winner === seat,
        strength: strengthOf(card, tigressAs, leadSuit)
      });
    }
  }
  return options;
}

const cheapest = (opts) => opts.reduce((a, b) => (b.strength < a.strength ? b : a));
const strongest = (opts) => opts.reduce((a, b) => (b.strength > a.strength ? b : a));
const asPlay = (o) => ({ cardId: o.card.id, tigressAs: o.tigressAs });

export function choosePlay({ view, hand, seat, tier, rng }) {
  const params = TIER_PARAMS[tier] || TIER_PARAMS.medium;
  const options = optionsFor(view, hand, seat);
  if (options.length === 1) return asPlay(options[0]);

  /* Easy bots simply blunder sometimes. */
  if (params.playNoise && rng && rng() < params.playNoise) {
    return asPlay(options[Math.floor(rng() * options.length)]);
  }

  const bid = view.bids[seat] || 0;
  const need = bid - view.tricksWon[seat];
  const remaining = hand.length;

  /* Bid already filled: every further trick is a penalty, so shed the
   * cheapest card that cannot win. */
  if (need <= 0) {
    const losers = options.filter((o) => !o.wins);
    return asPlay(cheapest(losers.length ? losers : options));
  }

  const winners = options.filter((o) => o.wins);
  if (!winners.length) {
    /* Cannot take this one -- duck cheaply and keep the good cards. */
    return asPlay(cheapest(options));
  }

  /* Must take every remaining trick, or there are capture points on the
   * table: do not risk being overtaken. Otherwise win as cheaply as possible. */
  const mustNotLose = need >= remaining || trickHasBonus(view.trick) > 0;
  return asPlay(mustNotLose ? strongest(winners) : cheapest(winners));
}

/* ---------- agents ---------- */

/* Wrap the policy as the async decision function the runner drives. `search`
 * is optional; when a tier asks for it and it declines or fails, the
 * heuristic answers instead. */
export function makeAgent({ seat, tier, rng, search }) {
  const params = TIER_PARAMS[tier] || TIER_PARAMS.medium;
  const wantsSearch = params.search && search;

  /* Search is best-effort: no search at all, a missing worker, a timeout, or
   * an outright exception must never cost the bot its turn. The method is
   * named rather than passed so `search` is never dereferenced when absent. */
  const trySearch = async (method, args) => {
    if (!wantsSearch) return null;
    try {
      return await search[method](args);
    } catch (e) {
      return null;
    }
  };

  return async function decide(view, hand) {
    if (view.phase === 'bidding') {
      const bid = await trySearch('bid', { view, hand, seat, tier });
      if (Number.isInteger(bid)) return { type: 'BID', seat, bid };
      return {
        type: 'BID', seat,
        bid: chooseBid({ round: view.round, seatCount: view.seatCount, hand, tier })
      };
    }

    const play = await trySearch('play', { view, hand, seat, tier });
    if (play && play.cardId) return { type: 'PLAY', seat, ...play };
    return { type: 'PLAY', seat, ...choosePlay({ view, hand, seat, tier, rng }) };
  };
}
