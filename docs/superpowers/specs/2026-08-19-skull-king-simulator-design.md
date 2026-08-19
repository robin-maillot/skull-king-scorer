# Skull King Simulator — Design

Date: 2026-08-19
Status: Approved (design); implementation plan pending

## Purpose

Add a playable Skull King simulator to the existing scorer site: deal a real hand,
bid, and play tricks card-by-card against AI opponents, with full trick resolution
and bonus scoring. The scorer keeps working exactly as it does today.

This document specifies the ruleset, the module boundaries, how the players (human
and bot alike) are driven, how bots decide, and how it is all tested.

## Scope

In scope:

- Classic Skull King deck and trick resolution, including capture bonuses.
- 2–6 seats: one human plus 1–5 bots, each bot with its own difficulty.
- A full match of 1..N rounds with round summaries and a final scoreboard.
- Three bot difficulty tiers, the hardest using Monte Carlo search in a Web Worker.
- Resumable mid-match state, isolated from the scorer's saved game.
- A Node-based test suite with no third-party dependencies.

Out of scope (deliberately, for now):

- Loot, Kraken, and White Whale from the 2021 edition.
- Multiplayer over a network.
- Bot-vs-bot spectating with no human seat.
- Any build step, bundler, or runtime dependency.

## Ruleset

### Deck — 70 cards

- Number cards 1–14 in four suits: three colour suits, plus black (Jolly Roger) as
  permanent trump. 4 x 14 = 56 cards.
- 5 Escape
- 5 Pirate
- 2 Mermaid
- 1 Skull King
- 1 Tigress (declared as Pirate or Escape when played)

### Round structure

Round N deals N cards to every seat, so a 10-round match runs 1 card up to 10 cards.
The full deck is reshuffled every round. Each round therefore has exactly N tricks.

The lead for the first trick of a round rotates by one seat each round (matching the
scorer's existing rotating round-starter highlight). Within a round, the winner of
each trick leads the next.

Seat cap follows from the deck: the final round needs `seats * rounds` cards, so
setup enforces `seats * rounds <= 70`. With the default 10 rounds that allows up to
7 seats; the UI caps at 6 seats to stay legible on a phone. Raising rounds tightens
the seat cap automatically.

### Legal moves

- The lead suit is set by the first **number** card played in the trick. Escapes do
  not set a suit, and neither do Pirates, Mermaids, the Skull King, or the Tigress.
- While no number card has been played yet, there is no suit to follow and every
  card is legal. In particular, if a Pirate, Mermaid, or Skull King leads, all seats
  may play anything until someone plays a number card.
- Once a lead suit exists, a player holding it must follow it, with one exception:
  special cards (Escape, Pirate, Mermaid, Skull King, Tigress) may always be played.
- Black trump is therefore **not** legal while the player can still follow a colour
  lead.
- If a player cannot follow the lead suit, any card is legal.

### Trick resolution

Evaluated in this order:

1. If every card in the trick is an Escape (including Tigress-as-Escape), the
   **first** Escape played wins.
2. If the trick contains a Skull King, at least one Pirate, and at least one
   Mermaid, the **Mermaid wins** — this outranks the pairwise rules below.
3. Otherwise, among specials: Skull King beats Pirates; Pirates beat Mermaids;
   Mermaids beat the Skull King; all specials beat all number cards.
4. Otherwise, among number cards: the highest black card beats any colour card;
   with no black card, the highest card of the lead suit wins.
5. Ties within the same class (two Pirates, two Mermaids) go to the card played
   **first**.
6. Escapes never win except by rule 1.

### Bonuses

All bonuses are awarded to the winner of the trick in which they occur:

| Event | Bonus |
|---|---|
| Each colour 14 captured in the trick | +10 |
| Black 14 captured in the trick | +20 |
| Mermaid captures the Skull King | +40 |
| Skull King captures each Pirate | +30 each |
| Pirate captures each Mermaid | +20 each |

The 14-capture bonuses count every 14 present in the trick, **including one the
trick winner played themselves**. Bonuses accumulate across all tricks in a round
into a single per-seat bonus figure, which is what the round scoring consumes.

Bonuses respect the scorer's existing `bonusOnlyIfHit` setting: when it is on
(the default), a seat's accumulated bonus for the round is discarded unless the
seat's bid exactly matches its tricks won.

### Round scoring

Unchanged from the scorer, and shared with it via one function:

- Bid 0, hit: `+10 * roundNumber`. Bid 0, missed: `-10 * roundNumber`.
- Bid > 0, hit: `+20 * bid`.
- Bid > 0, missed: `-10 * abs(bid - won)`.
- Plus bonus, subject to `bonusOnlyIfHit`.

### Bidding

Bids are simultaneous and hidden, then revealed together. This is enforced
structurally, not by convention: a bot's decision function receives only a public
view of the state, and unrevealed bids are not part of that view.

## Architecture

### How the players are run

The load-bearing idea: **the human is just another agent whose decision function
resolves when they tap a card.** One loop, one actor interface, no special-casing
of the human seat.

`engine.js` is a pure synchronous reducer. No DOM, no bots, no timers, no clock:

```
deal(seed, round, seats) -> state
applyAction(state, action) -> newState
  action = BID{seat, bid} | PLAY{seat, card, tigressAs}
```

`runner.js` is the only orchestrator:

```js
while (!state.done) {
  const seat   = state.toAct;
  const decide = seats[seat].agent;            // human agent or bot agent
  const action = await decide(publicView(state), state.hands[seat]);
  state = engine.applyAction(state, action);
  persist(state);                              // after every single action
  await ui.render(state, { pace: seats[seat].isHuman ? 0 : botDelay });
}
```

Properties that follow from this shape:

- **Resume is trivial.** Bots are pure functions of state, so no decision is ever
  "in flight" that would need saving. Reload mid-trick, rehydrate, re-enter the loop.
- **Hidden bidding is structural** — see Bidding above.
- **A bot bug cannot deadlock a match.** `applyAction` throws on an illegal action;
  the runner catches it, logs it, and substitutes a guaranteed-legal fallback (the
  first legal card, or a bid clamped into range).
- **Pacing is purely a runner concern**: bot delay of 0 / 400 / 900 ms, plus a
  skip-animation toggle. The engine and bots never see a timer.
- **Determinism**: `deal` takes a seed from a seeded PRNG, so any match can be
  replayed exactly. This is what makes the engine and bots testable, and it powers
  the "Rematch (same seed)" button.

### Bot decision making

All tiers share one hand-evaluation heuristic and one play policy; the tiers differ
in noise and in whether search is layered on top.

**Bidding (all tiers).** Score the hand into expected tricks:

- Skull King ~1.0, Mermaid ~0.75, Pirate ~0.7 (decaying for multiples),
  Tigress ~0.65.
- Black cards weighted by rank; colour 14 and 13 modest; lower colour cards near
  zero; Escapes zero.
- Scaled by opponent count and hand size — a high colour card is far less safe at
  6 seats than at 2.

Bid = the rounded expectation adjusted by a per-tier conservatism parameter. If the
expectation is below 0.5, bid 0 (worth `10 * roundNumber` when made).

**Card play (Easy / Medium).** Driven by `need = bid - won` against `remaining`:

- `need <= 0` — dump: the cheapest card that *cannot* win, Escapes first.
- `need >= remaining` — must win everything: the strongest legal card.
- Otherwise — win with the **minimum sufficient** card, else duck with the lowest.

Bonus-aware refinements: chase a trick containing a 14 more eagerly; never burn the
Skull King into a trick where a Mermaid has already been played.

**Card play (Hard) — determinized Monte Carlo (PIMC), in a Web Worker.**

- Belief set: unseen cards = deck minus own hand minus all played cards.
- Constrain deals by observed voids: a seat that failed to follow a lead suit is
  treated as void in it.
- For each legal card: N determinizations; roll the remainder of the round out using
  the heuristic policy for every seat; score with the real scoring function; take
  the argmax of average round-score delta.
- Budget-capped: roughly 120 ms wall clock, N about 60–200. Worker unavailable,
  erroring, or over budget degrades silently to the heuristic policy.

**Hard bidding.** One batch of rollouts produces a trick-count *distribution*; every
candidate bid 0..handSize is then scored against that distribution in closed form.
This is a deliberate approximation — the play policy genuinely depends on the bid —
accepted because it costs one rollout batch instead of `handSize` batches. Recorded
here so it is not mistaken for a bug later.

Easy and Medium are the same code with added noise and no search, so a weak bot
looks plausibly weak rather than random.

### Module layout

Separate page plus shared ES modules. Still no build step: plain
`<script type="module">` over the existing static server.

| File | Role |
|---|---|
| `styles/theme.css` | CSS extracted from `index.html`, shared by both pages |
| `js/rng.js` | seeded PRNG (mulberry32) |
| `js/deck.js` | card model, deck construction, `legalMoves` |
| `js/trick.js` | trick winner and capture bonuses |
| `js/scoring.js` | `roundScore` — single source of truth for both apps |
| `js/engine.js` | pure reducer, `deal`, round/match state machine |
| `js/bots.js` | hand evaluation, bid choice, play policy, tier parameters |
| `js/search.js` | determinized Monte Carlo rollouts |
| `js/bot-worker.js` | Web Worker wrapper around `search.js` |
| `js/runner.js` | turn loop, pacing, persistence |
| `js/scoreboard.js` | shared scoreboard table and score graph |
| `play.html` | simulator UI |
| `index.html` | scorer, refactored to import `theme.css`, `scoring.js`, `scoreboard.js` |
| `test/*.test.js` | `node --test` suites |

Every module under `js/` is DOM-free and importable from both a Web Worker and
Node. That constraint is what forces this split — it is not tidiness. `runner.js`
touches persistence and calls into a UI object it is handed; only `play.html` and
`scoreboard.js` touch the DOM.

### State and persistence

The simulator uses its own `localStorage` key, `skullKingSim`, so starting a
practice game can never clobber a real table's game under `skullKingGame`.

Persisted: the engine state, the seed, and the per-seat bot configuration. Written
after every applied action. On load, a valid blob rehydrates and the runner
re-enters its loop; a corrupt or version-mismatched blob is discarded and the user
lands on setup — the same tolerance the scorer already has.

A finished match offers "Send to scorer", which writes the match into
`skullKingGame` in the scorer's existing shape. This is an explicit user action, and
it warns before overwriting an in-progress scorer game.

## UI

`play.html` screens:

1. **Setup** — your name; 1–5 bots each with a name and difficulty (presets such as
   "Blackbeard (Hard)"); number of rounds; the `bonusOnlyIfHit` toggle; bot speed.
   Enforces `seats * rounds <= 70`.
2. **Bidding** — your hand fanned out, a 0..handSize stepper, "Lock bid", then a
   simultaneous reveal of every bid with a bid-vs-tricks-available tally.
3. **Trick play** — played cards laid out by seat; your hand along the bottom with
   illegal cards dimmed; a Tigress prompt (Pirate or Escape?); a running "you need 2
   more" indicator; a trick-winner flash and a bonus toast.
4. **Round summary** — per-seat bid / won / bonus / round score, plus the cumulative
   scoreboard.
5. **Match end** — final scoreboard and score graph, with "Rematch (same seed)",
   "New match", and "Send to scorer".

The scoreboard table and score graph are rendered by `scoreboard.js`, shared with
the scorer, so the two pages cannot drift apart visually.

## Error handling

| Failure | Behaviour |
|---|---|
| Bot returns an illegal action | `applyAction` throws; runner logs and substitutes a legal fallback |
| Human taps an illegal card | Prevented in the UI (dimmed); a stray action is rejected silently |
| Worker missing, erroring, or over budget | Hard tier degrades silently to the heuristic policy |
| Corrupt or stale `skullKingSim` blob | Discarded; user lands on setup |
| `seats * rounds > 70` | Blocked at setup with an inline message |
| "Send to scorer" over a live scorer game | Confirm before overwriting |

## Testing

Node's built-in test runner against the ES modules directly. No third-party
dependencies; the only addition is a `package.json` containing `{"type":"module"}`.

- **`trick.js`** — table-driven cases: the Skull King / Pirate / Mermaid triangle,
  an all-Escape trick, Tigress declared both ways, black versus colour, lead-suit
  resolution with voids, first-played tiebreaks, and every bonus in the table above.
- **`deck.js`** — `legalMoves`: follow-suit enforcement, specials always legal,
  black illegal while a colour lead can be followed, everything legal when void, and
  everything legal while no number card has been played (Escape or special led).
- **`scoring.js`** — parity fixtures against the scorer's current `roundScore`,
  including zero-bid `+/-10 * round` and both settings of `bonusOnlyIfHit`.
- **`engine.js`** — a seeded match replays identically; every generated action is
  legal; tricks won per round sums to the cards dealt; bids stay hidden in
  `publicView` until reveal.
- **`bots.js`** — across 200 seeded matches: zero illegal actions, every bid within
  `0..handSize`, and Hard out-scores Easy on average. The last is a loose
  statistical sanity check, not a strength benchmark.

## Implementation risks

1. **Extracting CSS and `roundScore` out of `index.html` modifies a working app.**
   Do it as the first step, on its own, with the `scoring.js` parity tests written
   before the extraction.
2. **The service worker will break offline** unless every new module is added to
   `ASSETS` in `skull_king-sw.js` and `CACHE` is bumped. This is an explicit plan
   step, not an afterthought.
3. **Bot tuning is open-ended.** Timeboxed: ship when the sanity tests pass and play
   feels reasonable. Chasing optimal play is out of scope.
