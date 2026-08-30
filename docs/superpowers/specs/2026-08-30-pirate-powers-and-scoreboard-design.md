# Pirate Powers, Negative Bonuses, and a Scoreboard Re-layout

Date: 2026-08-30
Status: Approved (design)

Three changes to the scorer, plus one that the simulator inherits for free.

1. A **Pirate powers** tick that turns on the 2021 pirate-abilities variant.
2. **Negative bonus points**, reachable in one tap rather than by typing.
3. The scoreboard **reordered**: totals under the names, latest round first,
   unplayed rounds hidden.

## 1. Pirate powers

### What the variant is

The 2021 edition gives each of the five Pirates a named ability:

| Pirate | Ability | Touches the score sheet? |
|---|---|---|
| Rascal the Rogue | Wager 0, 10 or 20 points on winning this trick | **Yes** |
| Harry the Giant | After all bids are in, change your own bid by ±1 | No — edit the Bid stepper |
| Juanita Jade | Look through the undealt cards and take one | No |
| Rosie D. Laney | Choose who leads the next trick | No |
| Bendt the Bandit | Plays as a number card of a chosen suit | No |

**Only Rascal moves points.** The other four change play, and a scorer records
what play produced. Harry is the near miss: his ability changes a bid, but the
scorer stores the *final* bid, and the Bid stepper already edits it — so he needs
a pointer, not a field.

This is the one place the design could be misread as under-delivering, so the UI
says it out loud: the rules block lists all five, marks four as having no scoring
effect, and names the Bid stepper as where Harry lands. Nobody should be left
hunting for a missing input.

### The tick

A checkbox in Crew Setup beside **Bonus only if bid is hit**:

```
[ ] Pirate powers (2021 edition)
```

- Stored as `state.piratePowers`, persisted in `localStorage` with the rest.
- Survives reload and **Edit Crew**, like `bonusOnlyIfHit`.
- Off by default. An existing saved game has no such key, which reads as `false`.

### The wager field

With the tick on, each player's round-entry card gains a fourth field after
Bid / Won / Bonus:

```
Wager   [ −20 ] [ −10 ] [ 0 ] [ +10 ] [ +20 ]
```

Stored as `cell.wager`. A cell written before this change has no `wager` key,
which reads as `0`.

**The wager is not a bonus, and this is the whole reason it is a separate
field.** Bonus points are capture rewards, and the house rule "bonus only if bid
is hit" can cancel them. A wager is a bet on a single trick: if Rascal loses it
you owe the points whether or not you made your bid. Folding the wager into the
Bonus field would silently forgive a debt the player actually owes.

So: **the wager is applied unconditionally**, after the bonus rule has resolved.

### Scoring

`roundScore` takes an optional sixth parameter:

```js
roundScore(roundNumber, bid, won, bonus, bonusOnlyIfHit, wager = 0)
```

```
base   = existing bid/won rules, unchanged
bonus  = 0 if (bonusOnlyIfHit && !hit) else bonus
return base + bonus + wager
```

The default keeps every existing caller correct: `play.html`, the graph, the
scoreboard and all current tests pass `roundScore` five arguments and get
identical numbers back.

## 2. Negative bonus points

Typing a negative custom amount already works — `<input type="number">` has no
`min` and `applyBonus` coerces with `+v || 0`. What is missing is the affordance:
nothing suggests a bonus can go below zero, and a penalty costs a keyboard.

The picker keeps its six chips (0, 10, 20, 30, 40, 50) and gains a sign toggle
above the grid:

```
[ + ] [ − ]        ← segmented, one active
[ 0 ] [ 10 ] [ 20 ]
[ 30 ] [ 40 ] [ 50 ]
[ … custom … ]
```

- Tapping **−** negates the current value immediately, so a player already
  holding +30 becomes −30 in one tap, and subsequent chip taps are negative.
- Tapping **+** does the mirror.
- Opening the picker on a negative value shows **−** active and the matching
  magnitude chip highlighted.
- The custom field is unchanged and still accepts either sign.
- The entry card's button keeps its existing format: `+30`, `−30`, `0`.

A grid of twelve chips was the alternative. It doubles the tap targets to save
one tap, and on a phone the picker is already near the height of the viewport.

## 3. Scoreboard re-layout

Currently: names across the top, `R1…R10` descending the page with `·` for
unplayed rounds, **Total** at the bottom.

New:

| | Anne | Mary |
|---|---|---|
| **Total** | **👑 120** | 40 |
| R4 | +40 | −20 |
| R3 | +20 | +60 |
| R2 | −10 | +20 |
| R1 | +70 | −20 |

Three rules:

- **Totals first**, as the opening row of the `tbody`, directly under the names.
  Its gold rule flips from `border-top` to `border-bottom` so it divides the
  totals from the rounds rather than floating above nothing. The names header
  keeps its existing `position: sticky`; the totals row scrolls normally.
- **Rounds descend**, latest first. On a phone the round you just entered is then
  the one you can see without scrolling, which is the point.
- **A round with no scores at all is dropped.** A *partially* entered round still
  shows, with `·` for the seats that have none — the distinction between "we
  haven't played that yet" and "this player has no score for a round we did play"
  is worth keeping.

`scoreTableHtml({ names, rounds, scoreAt, totals, highlightRound })` keeps its
signature. Only row order and row selection change, so both call sites —
`index.html` and `play.html` — are untouched and the simulator inherits the new
layout.

### The one consequence worth naming

The scorer refreshes the scoreboard on **Save & Next**, not on every keystroke.
Combined with hiding unplayed rounds, the round you are actively entering will
not appear in the table until you save it. That is consistent rather than
surprising — and the round-entry card already carries a live per-player score
preview, which is the thing you actually watch while entering.

## Testing

`test/scoring.test.js`:

- A wager adds to a hit bid and to a missed one.
- A wager survives `bonusOnlyIfHit` cancelling the bonus — the case that
  justifies the separate field.
- A negative wager and a negative bonus sum correctly.
- An omitted wager scores identically to the five-argument call (back-compat).

`test/scoreboard.test.js`:

- Totals row precedes the first round row in the emitted HTML.
- Rounds appear in descending order.
- A round nobody has played emits no row.
- A partially played round emits a row, with `·` only in the empty seats.
- A game with nothing played emits names and totals and no round rows.

UI wiring stays unverified by tests, as everywhere else in this project, and is
checked in the browser: tick on and off, wager entry, sign toggle, and the
scoreboard after several rounds.

## Out of scope

- **Pirate abilities in the simulator.** `play.html` would need engine actions
  for Juanita's draw and Rosie's lead choice, a bid-adjustment phase for Harry,
  and bots that understand all of it. That is its own spec.
- **Per-pirate tracking.** The scorer does not record *which* pirate did what,
  only the points. Attribution would need a card-level model it does not have.
- **Repeat-Yam's-style stacking or any other edition's variant scoring.**
