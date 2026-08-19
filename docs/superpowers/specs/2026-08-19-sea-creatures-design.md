# Sea Creatures — Kraken, White Whale, Tiny Shrimp

Date: 2026-08-19
Status: Approved (design)

Follow-up to [2026-08-19-skull-king-simulator-design.md](2026-08-19-skull-king-simulator-design.md),
which deliberately left these cards out. This spec adds them behind a single
setup option.

Two of the three are real 2021-edition cards; the Tiny Shrimp is a house rule
invented for this project — the mirror of the White Whale. Loot is still out of
scope.

## The cards

Off by default. With the option on, three cards join the deck, taking it from
70 to 73.

| Card | Glyph | Effect |
|---|---|---|
| Kraken | 🦑 | The trick is voided — nobody wins it |
| White Whale | 🐋 | All specials lose their power; the highest number card wins |
| Tiny Shrimp | 🦐 | All specials lose their power; the lowest number card wins |

None of the three can ever win a trick itself. All three are special cards for
the purposes of legality, so they may be played at any time and they never set
the lead suit.

Editions differ on the details below, so each was decided explicitly rather
than assumed.

## Resolution

`resolveTrick` gains one step ahead of the existing logic.

1. Find the **last-played** of Kraken, Whale, or Shrimp. That is the trick's
   *rule card*: when two or more are present, the one played later takes effect
   and the earlier is ignored.
2. **Kraken** — no winner. Returns `{ winner: null, voided: true, wouldHaveWon }`,
   where `wouldHaveWon` is the trick resolved as though none of the three had
   been played.
3. **White Whale** — every special is inert; the **highest** rank of any suit
   wins, black included, so trump loses its privilege. Ties go to the card
   played first.
4. **Tiny Shrimp** — as the Whale, but the **lowest** rank wins.
5. No rule card — today's resolution, unchanged.

Under the Whale or the Shrimp, **a trick with no number cards at all is also
voided**: specials are inert, so nothing present can win. A Whale thrown into a
pile of Escapes and Pirates kills the trick.

`resolveTrick` takes no feature flag. These cards cannot appear in a trick
unless they are in the deck, so their mere presence is the trigger.

## Bonuses

- **Voided trick** — no bonuses at all. Nobody won, so nobody collects.
- **Whale or Shrimp** — no capture bonuses. Mermaid-takes-Skull-King and the
  rest cannot occur while specials are inert. The 14-capture bonuses still pay
  the winner, and under the Whale a 14 is frequently the winner.
- Ordinary tricks are unchanged.

## Engine

A trick can now have no winner, which touches three things:

- `applyPlay` awards no trick and no bonus on a void, records `winner: null` in
  `completedTricks`, and sets `trickLead` and `toAct` to `wouldHaveWon` so the
  lead keeps moving sensibly.
- **End-of-round detection changes.** It currently reads
  `hands[winner].length === 0`, which breaks when `winner` is null. It becomes
  "every hand is empty".
- **`tricksWon` no longer sums to the round number.** An existing test asserts
  that it does; it becomes conditional — exactly equal with the option off, and
  `<= round` with it on.

`deckSize({ seaCreatures })` replaces the `DECK_SIZE` constant, so the seat-cap
guard (`seats * rounds <= deck size`) adapts on its own.

`seaCreatures` is stored in match state so `dealRound` builds the right deck,
and it is exposed in `publicView`. Saved matches from before this change simply
lack the flag and default to the base deck, so resume stays compatible.

## Bots

The heuristic needs very little new logic, because `optionsFor` already asks the
real `resolveTrick` whether each candidate would win:

- When a bot needs tricks, none of the three ever appears as a winning option,
  so it is never chosen.
- When a bot's bid is already filled, the Kraken appears as a non-winning option
  and gets shed — which is exactly the strong play: void a trick you would
  otherwise be forced to take.

Two deliberate additions:

- All three are worth **0 expected tricks** in hand evaluation. They cannot win.
- In dump ordering, plain Escapes go first (strength 0) and the sea creatures are
  held back a little (Kraken 3, Whale and Shrimp 2). Throwing away an Escape
  costs less than throwing away a card that can wreck a trick.

**The one real trap.** `unseenCards` in `search.js` builds a fresh deck to work
out what opponents might hold. If it builds the wrong one, Hard bots hallucinate
Krakens in a base game, or never expect one in a sea-creature game. The deck
option must therefore reach `search.js` through the view, and that gets its own
test.

## UI

- Setup grows one checkbox — **"Sea creatures (Kraken, Whale & Shrimp)"** — off
  by default, which also feeds the deck-size guard.
- **Hand sorting**: the three sit in their own band between Escapes and the
  number cards, so everything that cannot win gathers on the left.
- **A voided trick needs its own feedback**, since the winner ring has nothing
  to point at. No seat is ringed, and the toast reads
  "🦑 The Kraken swallows the trick — nobody wins it" (or names the Whale or
  Shrimp when they voided it for lack of number cards).
- Card faces: 🦑 deep violet, 🐋 pale ice blue, 🦐 coral.

## Testing

- **`trick.js`** — the Kraken voids a trick and reports who would have won; the
  Whale picks the highest of any suit and the Shrimp the lowest; a Pirate loses
  to a number card under both; a trick with no number cards is voided under both;
  last-played precedence across every pair of the three; no bonuses on a void;
  a 14 still pays under the Whale; no capture bonus under the Whale.
- **`deck.js`** — the deck is 73 with the option and 70 without; the three cards
  are present or absent accordingly; sorting puts them in their own band.
- **`engine.js`** — a voided trick awards nobody; the would-have-won seat leads
  next; a round still ends when every hand is empty even with voids in it;
  `tricksWon` sums to the round with the option off and no more than the round
  with it on.
- **`search.js`** — `unseenCards` respects the deck option in both directions.
- **`bots.js`** — full matches with the option on, with no illegal actions and
  bids in range.

Card faces, the setup toggle, and the voided-trick feedback are verified in a
browser.

## Deployment

`CACHE` in `skull_king-sw.js` bumps to `skull-king-v5`. No new files, so the
`ASSETS` list is unchanged.
