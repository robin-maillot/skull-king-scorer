# Score Graph Readability

Date: 2026-08-19
Status: Approved (design)

The cumulative score graph in `js/scoreboard.js` reads as machine output. This
spec makes it legible. Both pages get the change, since the module is shared.

## What is actually wrong

Diagnosed from a rendered comparison, not from taste:

1. **Tick values are arbitrary.** The axis divides the padded data range by five,
   producing labels like `266, 204, 141, 79, 16, -46`.
2. **A dot on every point.** Six players over ten rounds is 66 markers.
3. **Identity lives only in the legend**, so reading the chart means constantly
   mapping colour to name.
4. **Every line has identical weight**, so nothing indicates who is winning.

Not on the list: the straight line segments. **Lines stay straight.** Scores exist
only at round boundaries, so a smoothed curve would draw scores between rounds
that never happened. The improvement comes from labels, spacing, and removing
noise — none of which costs any honesty.

## Changes

### Round ticks

A new pure `niceTicks(min, max, target)` picks a step from the 1 / 2 / 2.5 / 5
family scaled by a power of ten, then extends the domain outward to whole
multiples of that step. So `-46 … 266` becomes `-100 … 300` in steps of 100.
This replaces the current 10% padding, which existed only to keep lines off the
edges — whole-multiple rounding does that better.

### Selective markers

One marker per line, at its final score, ringed in the surface colour so it reads
clearly where lines cross. No marker anywhere else.

### Direct labels

Each line is labelled at its right end with the player's name in the series
colour and their total beside it. Colour therefore stops being the only carrier
of identity. A pure de-collision pass sorts the labels by y and pushes any that
are closer than a minimum gap downward, so they never overlap however tightly
the finishing scores cluster.

The legend below stays. For six series the guidance is that a legend is always
present and direct labels supplement it.

### Emphasis and grid

The leader's line is drawn heavier. The grid recedes; the zero line is
strengthened, because crossing zero is the thing worth seeing in this game. The
round axis labels every other round, plus the first and last, so it never
crowds.

### Palette

`colorFor`'s palette is replaced with eight hues in fixed order — blue, orange,
aqua, yellow, magenta, green, violet, red — validated against the dark chart
surface for lightness band, chroma floor, CVD separation, and contrast.

This fixes a real defect rather than a matter of preference: the current purple
(`#c77dff`) and blue (`#5aa9e6`) sit **ΔE 3.5 apart under deuteranopia**, where 8
is the minimum. They are effectively one line for roughly one man in twelve. The
replacement's worst adjacent pair is ΔE 8.4.

Two consequences, both accepted:

- **The felt's seat colours change too**, because `colorFor` is shared. That is a
  wider visual change than the graph alone.
- **Past eight players the palette still cycles.** The guidance says never to
  cycle, but the scorer accepts any number of names. Cycling is documented rather
  than hidden; in practice the deck caps the simulator at seven seats.

### Hover

`attachGraphHover` adds a vertical crosshair and a tooltip listing every player's
running total at the hovered round, sorted highest first. Pointer and touch both
work; tapping a column is the touch gesture.

This is an addition, not a replacement: the scoreboard table already shows every
number, so the chart is never the only way to read the data.

## Structure

Everything stays in `js/scoreboard.js`. The two error-prone calculations become
pure exported functions so they can be tested in Node:

| Function | Job |
|---|---|
| `niceTicks(min, max, target)` | round tick steps and the extended domain |
| `stackLabels(entries, minGap)` | push overlapping end labels apart |
| `graphSvg(...)` | unchanged signature, new output |
| `attachGraphHover(...)` | crosshair and tooltip; touches the DOM |

## Testing

- **`niceTicks`** — steps are from the 1/2/2.5/5 family; the domain always
  contains the data; every tick is a whole multiple of the step; zero is a tick
  when the range crosses it; a flat series (all equal) still yields a usable
  range; negative-only and positive-only ranges both work.
- **`stackLabels`** — output is monotonically increasing, respects the minimum
  gap, preserves each entry's identity, and leaves already-separated labels
  untouched.
- **`graphSvg`** — emits exactly one marker per series rather than one per point;
  emits one direct label per series; every rendered tick label is a round number;
  marks the leader; still returns `''` with nothing to draw; still survives a flat
  series without `NaN`.
- The existing graph tests must keep passing, adjusted only where they assert the
  old behaviour.

Rendering is verified in a browser on both pages, at desktop and 375px, including
the hover behaviour and a game with negative totals.

## Deployment

`CACHE` in `skull_king-sw.js` bumps to `skull-king-v6`. No new files.
