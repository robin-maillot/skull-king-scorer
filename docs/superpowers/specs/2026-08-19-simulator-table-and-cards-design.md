# Simulator Table and Cards — Design

Date: 2026-08-19
Status: Approved (design)

Follow-up to [2026-08-19-skull-king-simulator-design.md](2026-08-19-skull-king-simulator-design.md).
That spec built a playable simulator; this one makes it look and feel like a card
game rather than a form.

## Goals

1. Cards that read as cards, not coloured blocks.
2. A hand that looks like a hand — fanned and overlapping.
3. Cards that visibly travel from a player or bot to the table.
4. A round table instead of a linear row of played cards.
5. A sorted hand, so its shape is readable at a glance.

Chosen from rendered mockups rather than description: the dark emblem card face
(it stays in the app's palette and survives being shrunk for the felt), emoji
symbols, and three motions — card-to-table, trick-sweep-to-winner, and a thinking
pulse. Deal-in animation was considered and dropped: it delays every round and the
hand is already visible by the time you bid.

**No engine, bot, scoring, or rules changes.** The existing 132 tests must stay
green untouched.

## Card faces

One builder produces every card: suit-tinted gradient, inner hairline border, large
rank, suit glyph in the corner, and a large faded watermark of the glyph behind.
Specials are pure emblem plus an uppercase name strip.

| Card | Glyph |
|---|---|
| Parrot (green) | 🦜 |
| Map (yellow) | 🗺️ |
| Chest (purple) | 💎 |
| Jolly Roger (black trump) | 🏴‍☠️ |
| Skull King | ☠️ |
| Pirate | 🏴‍☠️ |
| Mermaid | 🧜‍♀️ |
| Tigress | 🐯 |
| Escape | 🏳️ |

Three sizes, selected by a modifier class with the dimensions living in CSS:

- `hand` — 62×88, the fanned hand
- `felt` — 48×68, cards on the table, small enough that six fit without overlapping
- `mini` — reserved for compact contexts

Emoji are platform-dependent by nature. That is accepted: they cost nothing, work
offline, and match the ☠️ the app already uses.

## Hand sorting

`sortHand(hand)` in `js/deck.js` — pure, and applied to a copy.

Fixed order, weakest to strongest, so winners collect on the right and junk on the
left, with same-suit runs together:

1. Escapes
2. Colour suits grouped — green, then yellow, then purple — each ascending by rank
3. Black trump, ascending
4. Specials in power order: Tigress, Mermaid, Pirate, Skull King

No toggle; a second ordering is not worth a setting. The hand re-sorts as cards
leave it.

**The view sorts; the engine does not.** `state.hands[seat]` stays in dealt order.
Sorting there would change what `legalMoves(...)[0]` returns, which is the runner's
illegal-action fallback and part of what makes a seeded match replay identically.

## Fanned hand

Geometry is pure and lives in `js/layout.js`:

```
fanTransforms(count, { maxWidth, cardWidth, baseStep, maxSpread }) -> [{ x, y, rot }]
```

- Horizontal step is `min(baseStep, (maxWidth - cardWidth) / (count - 1))`, so a
  ten-card round-10 hand still fits a 375px screen.
- Rotation spreads symmetrically from the centre and is capped by `maxSpread`.
- A slight vertical arc (cards further from centre sit lower) reads as a real fan.
- The visible sliver of each card is at least the step width, keeping tap targets
  usable; the rightmost card is fully visible.

Hover or focus lifts a card clear of its neighbours. Illegal cards grey out as they
do today. A Tigress awaiting its declaration stays lifted.

## Round table

The felt **replaces both** the current seat strip and the linear trick area — seats
now live on the felt. Also in `js/layout.js`:

```
seatPositions(seatCount)          -> [{ x, y, angle }]   // percentages
playedPosition(seat, seatCount)   -> { x, y, tilt }
```

- The human seat is always at the bottom.
- Remaining seats run **clockwise** from the human seat, so the visual order matches
  the turn order (play passes to `seat + 1`).
- Seats sit on an outer ring; played cards sit on an inner ring in front of their own
  seat, tilted toward the centre with the tilt capped at ±18° so no card appears
  upside down.
- Each seat shows its name and `bid N · won N`. A bot also shows its tier in a small
  label. The seat to act is gold.

Verified against the mockup at 375×812 with six seats, which was the layout most
likely to fail.

## Motion

`js/view/motion.js`.

**Card arriving on the table.** Each update is diffed against the previous state to
find the newly played card. The source rect is measured from the live DOM — the card
in your fanned hand, or the acting bot's seat — and the card element that has already
been rendered into its landing slot is then animated *from* that source rect to its
real position (a FLIP, via `flipDelta` in `js/layout.js`). One code path for you and
for bots; only the source rect differs.

> **Amended during implementation.** This originally specified a fixed-position
> *clone* flying between the two rects, with the destination hidden until the clone
> landed. That broke in practice: every render rebuilds the played-card elements, so
> a render during a flight produced a fresh, visible destination card while the clone
> was still travelling — the card appeared twice. Animating the real element removes
> the bookkeeping entirely, and if a render replaces the node its animation goes with
> it. There is no motion layer.

**Trick sweep.** On completion the played cards slide to the winning seat and fade,
which makes the winner legible without reading the toast. They are left faded where
they land: the next render rebuilds the table anyway, and until then "taken away" is
the right thing to show.

**Thinking pulse.** A soft pulse on the acting seat while a bot decides.

Two rules:

- **Motion is tied to the existing Bot speed control.** Instant means genuinely
  instant: zero animation and no queue of pending flights. Brisk ≈ 220ms,
  Relaxed ≈ 320ms. One control, no new setting.
- **`prefers-reduced-motion` disables all motion** and snaps to the final state.

Animations must never gate game progress: the runner's loop is not blocked waiting
for an animation to finish, so a dropped or interrupted animation cannot stall a
match. A card that is mid-flight when the state moves on is simply removed.

## Structure

`play.html`'s script is around 600 lines and rendering is most of it, so this work
moves view code out.

| File | Role |
|---|---|
| `js/layout.js` | Pure geometry: seat positions, played positions, fan transforms |
| `js/view/card-view.js` | Builds a card element |
| `js/view/table-view.js` | Renders the felt, seats, and played cards |
| `js/view/motion.js` | Flying card, trick sweep, reduced-motion handling |
| `styles/play.css` | Rewritten for card faces, the fan, and the felt |
| `play.html` | Wires state to views; shrinks noticeably |

**Amendment to the previous spec.** It claimed everything under `js/` is DOM-free.
That stops being true here, so the rule becomes: **`js/` is DOM-free except
`js/view/`.** The geometry that can actually be wrong stays pure in `layout.js`,
where it is tested; the DOM modules stay thin glue.

## Testing

New unit tests, in the same dependency-free `node --test` suite:

- **`sortHand`** — each category lands in the right band; ranks ascend within a
  suit; a full 70-card deck sorts into exactly the expected sequence; empty and
  single-card hands are handled; the input is not mutated.
- **`seatPositions`** — for 2 to 6 seats: the human seat is at the bottom, order is
  clockwise, every position is inside the felt, and positions are distinct.
- **`playedPosition`** — sits between its seat and the centre, and tilt never
  exceeds ±18°.
- **`fanTransforms`** — symmetric about the centre; x increases monotonically; the
  step shrinks so a 10-card hand fits 375px; rotation respects the cap; a
  single-card hand is centred and unrotated.

Card faces, the felt, and the animations are verified in a browser at desktop and
375px: a full match at each of the three speeds, and once with
`prefers-reduced-motion` forced.

## Deployment

New files must be added to `ASSETS` in `skull_king-sw.js` and `CACHE` bumped to
`skull-king-v4`, or the simulator breaks offline for installed clients.
