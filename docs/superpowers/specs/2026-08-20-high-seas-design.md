# High Seas Mode

Date: 2026-08-20
Status: Approved (design)

Follow-up to [2026-08-19-sea-creatures-design.md](2026-08-19-sea-creatures-design.md).
That spec added the Kraken, White Whale and Tiny Shrimp. This one adds a mode
where they turn up far more often, and unevenly.

## What it does

With **High seas** on, each round one creature is three times as likely to be
dealt as the rarest, another twice as likely, and the third keeps its ordinary
chance. Which is which is re-rolled every round.

The deck still holds **one copy of each** — 73 cards, unchanged. The weighting is
in the deal, not the deck composition, so seat caps and everything downstream are
untouched.

## Defining "three times as likely"

A uniform shuffle gives every card the same chance of landing in the dealt
portion:

```
p = (seats * round) / deckSize
```

High seas sets the hot creature's chance to `3p`, the second to `2p`, and the
third to `p`. So the odds of *appearing this round* are genuinely 3:2:1 — not a
vague bias.

### The algorithm

`dealWithWeights(deck, dealtCount, weights, rng)`:

1. Shuffle uniformly, exactly as now. Split into dealt and undealt.
2. For each weighted card, in descending weight order, with target
   `t = min(1, w * p)`:
   - already in the dealt portion → leave it there
   - otherwise → swap it in with probability `(t - p) / (1 - p)`

That conditional probability is what makes the totals come out right: a card is
already in with probability `p`, and is pulled in from the remaining `1 - p` of
cases often enough that `p + (1 - p) * (t - p)/(1 - p) = t` exactly.

Swap-out candidates **exclude the other weighted cards**, so pulling one creature
in can never quietly evict another and break its guarantee.

### Two honest limits

- **The cap is real.** `3p` exceeds 1 once hands get large — at four seats, `p` is
  already 0.38 by round 7 — so from there the hot creature is simply always in
  play. The UI wording says "more likely", not "three times", for that reason.
- **The algebra is verified by measurement, not trusted.** A test runs thousands
  of seeded deals and asserts the achieved inclusion ratio, so a mistake in the
  derivation shows up as a failing test rather than a subtly wrong game.

## Assignment

Each round assigns the weights 3 / 2 / 1 across the three creatures, derived from
`(seed, round)` so a match still replays identically and "Rematch (same deal)"
keeps its meaning.

The round header shows what is running hot: `🦑 ×3 · 🐋 ×2 · 🦐 ×1`.

## Setup

A **High seas** checkbox sits beneath Sea creatures. Ticking it ticks Sea
creatures and disables that control, so the two can never disagree. Unticking it
releases Sea creatures again, left on.

`highSeas` is stored in match state and config, and appears in `publicView`.
Saved matches from before this change lack the flag and default to off.

## What this deliberately does not touch

**The Hard bots are not taught about the weighting.** Their determinization
assumes a uniform deal, so they will slightly underrate the hot creature's
presence. That is a modelling inaccuracy, not a bug: correcting it would mean
re-deriving their belief model for a cosmetic edge. Recorded here so nobody later
mistakes it for an oversight.

## Structure

| Where | Change |
|---|---|
| `js/deck.js` | `dealWithWeights`, and `roundWeights(seed, round)` for the assignment |
| `js/engine.js` | `dealRound` uses the weighted deal when `highSeas` is on; state and `publicView` carry the flag |
| `play.html` | the checkbox, the config plumbing, and the round header readout |
| `styles/play.css` | the readout |

## Testing

- **Inclusion ratio** — across thousands of seeded deals, the three creatures'
  appearance rates come out close to 3:2:1, and each is close to its `w * p`
  target.
- **The cap** — when `3p > 1` the hot creature is always dealt, and nothing throws.
- **Assignment** — deterministic for a given `(seed, round)`, uses each of 3/2/1
  exactly once, and differs across rounds.
- **The deck is unchanged** — still 73 cards with one of each creature; a weighted
  deal never duplicates or loses a card.
- **Off-mode is untouched** — with High seas off, deals stay uniform and identical
  to what the current seed produces.

Verified in a browser: the checkbox pairing, the header readout, and a full match.

## Deployment

`CACHE` in `skull_king-sw.js` bumps to `skull-king-v8`. No new files.

## Amendments after first play

Two changes once the mode was in hand:

1. **Weights are 2 / 1.5 / 1**, not 3 / 2 / 1 — a gentler spread, with the
   least-favoured creature back at its ordinary chance. `dealWithWeights` needed
   no change: a weight of 1 means "leave alone", and a fractional weight works
   the same way as a whole one. Measured rates still track their `w * p` targets,
   and the cap now only bites at very large hands, where `2p` passes 1.
2. **The readout is gone, and the weights are no longer in `publicView` at all.**
   Not knowing which creature is running hot is part of the mode, so it is
   withheld rather than merely left unrendered — a curious player cannot read it
   out of the state either. A test asserts no creature is named in the view.
