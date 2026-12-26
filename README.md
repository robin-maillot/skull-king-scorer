# Skull King Scorer

A standalone, offline-capable score keeper **and playable simulator** for the
[Skull King](https://en.wikipedia.org/wiki/Skull_King) card game.

- **Pure static site** — no build step, no bundler, no runtime dependencies. Plain ES modules.
- **Installable PWA** — add it to your phone's home screen and it runs without a connection.
- **Local first** — everything is saved in `localStorage`. The only thing sent anywhere is
  the game history, to the site owner's [Google Sheet](#syncing-to-a-google-sheet).

Two pages:

| Page | What it is |
|------|------------|
| `index.html` | The scorer — keep score for a real game at a real table |
| `play.html` | The simulator — actually play a hand against AI opponents |
| `stats.html` | The Hall of Fame — leaderboard, titles and per-player numbers |

## Scorer features

- Per-round bid / tricks-won / bonus entry with live score preview
- Bids default to 0 and lock in when you tap **Save & Next**
- Bonus picker (presets 0–50, a +/− toggle for penalties, or a custom amount)
- Optional "bonus only if bid is hit" scoring rule — it forfeits an *earned*
  bonus on a missed bid, but never cancels a penalty, which stands whatever the
  bid did (the same reasoning that makes the wager its own field)
- Optional **pirate powers** (2021 edition): a per-player wager field for Rascal
  the Rogue, plus a table reference for all five pirate abilities. The wager is
  a bet on a trick, not a capture bonus, so it scores whether or not the bid was
  hit — which is why it is its own field
- Scoreboard with totals under the player names and the latest round first;
  rounds nobody has played yet are not shown
- Mobile-first, touch-friendly layout

## Game history

Every game from both pages is kept in this browser's `localStorage`, and
**Export history** (on either setup screen) downloads it all as JSON.

- A scorer game is recorded on **Finish**, and again when you start a new game.
- A bot match is recorded when it ends. One that is quit or overwritten after at
  least one round is kept too, marked `completed: false`.
- Bot matches carry a `replay` (the deals plus every bid and card play);
  `replayGame` in `js/history.js` rebuilds every state from it.
- **Rematch** deals the same cards, so those matches share a `seed`.
- Clearing browser data removes games that have not been pushed. An export cannot
  be imported back.

The **Hall of Fame** works from this device's history, not the sheet. It counts
finished games, treats a name as one person whatever its case, and ranks by wins,
then win rate, then points per round.

### Syncing to a Google Sheet

One-time setup:

1. Create a Google Sheet, then open **Extensions → Apps Script**.
2. Replace the editor's contents with [`apps-script/Code.gs`](apps-script/Code.gs),
   set `SHEET_ID` to your sheet's, and save.
3. **Deploy → New deployment → Web app**, with *Execute as: Me* and
   *Who has access: Anyone*. Approve the permissions and copy the `/exec` URL.

4. Put the URL in [`js/config.js`](js/config.js), bump `CACHE` in the service
   worker, and publish. Every device then sends its games to that sheet, including
   ones it recorded before. An empty URL turns syncing off.

Games are saved on the device first and pushed when they are recorded, when a
page loads and when the connection returns. Anything the sheet has not confirmed
shows as **Push N games**. A game pushed again replaces its rows. The sheet gets
a `Games` tab (one row per game, full record as JSON at the end) and a `Rounds`
tab (one row per player per round). Sync is one way: nothing is read back.

**The URL is public.** It ships with the site, so anyone can write to the sheet.
Keep the sheet for this only, and expect that rows could be junk. Players are
told under the history buttons that their games and names are sent.

After changing `Code.gs`, use **Deploy → Manage deployments → edit → New
version**, which keeps the same URL.

## Simulator features

- Full trick-taking play: deal, bid, then play the round out card by card
- 2–6 seats (you plus 1–5 bots), each bot set to Easy, Medium, or Hard
- Optional **sea creatures**: the Kraken, White Whale and Tiny Shrimp, plus a
  **high seas** mode that makes them turn up far more often
- Legal moves enforced in the UI — cards you may not play are dimmed
- Tigress declared as Pirate or Escape when you play it
- Capture bonuses, round summaries, scoreboard and score graph
- Resumable: reload mid-match and pick up where you left off
- **Send to Scorer** hands a finished match over to the scorer page
- On a phone, your hand is scrolled into view when a round is dealt and again once
  you lock your bid

### Rules implemented

70 cards: 1–14 in three colour suits plus black (Jolly Roger) as permanent trump,
5 Escape, 5 Pirate, 2 Mermaid, 1 Skull King, 1 Tigress.

- Round N deals N cards; the round starter rotates, and the trick winner leads next.
- The lead suit is set by the first **number** card. Specials set no suit, so a
  Pirate or Skull King lead leaves every hand fully legal.
- Follow the lead suit if you hold it; specials are always legal, so black trump
  may not be played while you can still follow a colour.
- Skull King > Pirates > Mermaids > Skull King, with the cycle broken by the rule
  that a Mermaid always takes the Skull King — which also settles the three-way trick.
- Bonuses to the trick winner: colour 14 +10, black 14 +20, Mermaid takes Skull
  King +40, Skull King takes each Pirate +30, Pirate takes each Mermaid +20.

### Sea creatures (optional, off by default)

Ticking **Sea creatures** in setup adds three cards, taking the deck to 73. None
of them can win a trick itself; each changes how one resolves.

| Card | Effect |
|---|---|
| 🦑 Kraken | The trick is **voided** — nobody wins it |
| 🐋 White Whale | All specials lose their power; the **highest** number card wins |
| 🦐 Tiny Shrimp | All specials lose their power; the **lowest** number card wins |

The Kraken and White Whale are from the 2021 edition. The Tiny Shrimp is a house
rule — the mirror of the Whale.

Rulings this project settles explicitly, because editions differ:

- After a voided trick, the player who *would* have won it leads next.
- When two of the three land in the same trick, the one played **later** takes
  effect.
- Under the Whale and Shrimp, suit is ignored entirely — black loses its trump
  privilege, and ties go to the card played first.
- Under the Whale or Shrimp, a trick containing **no** number cards is also
  voided: nothing left in it can win.
- A voided trick pays no bonuses. Under the Whale or Shrimp no capture bonuses
  are possible (specials are inert), but the 14s still pay whoever takes the trick.

A voided trick means a round can award fewer tricks than it dealt, which makes
zero bids safer and high bids riskier.

### High seas (optional, off by default)

Ticking **High seas** turns on Sea creatures and locks it on, then weights the
deal: each round one creature is **×2** as likely to be dealt, another **×1.5**, and
the third keeps its ordinary chance.

**Which creature has which weight is not shown, and is deliberately not even
exposed in `publicView`** — not knowing is part of the mode. It is re-rolled every
round from the match seed, so a match still replays identically.

The deck is unchanged at 73 cards with one copy of each; only the odds of being
dealt move. Precisely: a uniform shuffle gives every card the same chance
`p = (seats × round) / 73`, and the weights make those chances `2p`, `1.5p` and
`p`. Measured across 20,000 seeded deals at 12 cards dealt, the achieved rates are
0.330 / 0.248 / 0.165 against targets of 0.329 / 0.247 / 0.164.

Two honest limits:

- **The cap is real.** `2p` exceeds 1 once hands get very large, and from there the
  ×2 creature is simply always in play. It only bites at big tables in late rounds.
- **The Hard bots are not told about the weighting.** Their search assumes a
  uniform deal, so they slightly underrate the hot creature. That is a modelling
  gap, not a bug, and correcting it would mean re-deriving their belief model.
- **You are not told which creature is favoured.** It is not shown, and not exposed
  in `publicView` either, so it cannot be read out of the state.

### How the bots work

All three tiers share one hand evaluator and one play policy. Play is need-driven:
shed cheaply once the bid is filled, win with the cheapest sufficient card otherwise,
and don't risk being overtaken when capture points are on the table.

- **Easy** sees the table as if it were heads-up, so it overrates high cards, and it
  blunders sometimes. It reads as plausibly bad rather than random.
- **Medium** is the same policy with an accurate view of the table.
- **Hard** adds determinized Monte Carlo search: it guesses the unseen hands
  repeatedly — constrained by known hand sizes and by suits a seat has demonstrably
  run out of — plays each guess out, and averages the round score. This runs in a Web
  Worker under a wall-clock budget. If the worker is missing, slow, or fails, it
  quietly falls back to the heuristic.

## Run locally

A local HTTP server is required (ES modules, service workers, and the manifest
don't work over `file://`):

```bash
python3 -m http.server
```

Then open <http://localhost:8000>.

## Tests

Node's built-in test runner, no dependencies to install:

```bash
npm test
```

The engine, deck, trick resolution, scoring, bots, search, runner, and scoreboard
builders are all covered. UI wiring is not — it is verified in a browser.

## Files

| File | Purpose |
|------|---------|
| `index.html` | The scorer page |
| `play.html` | The simulator page |
| `styles/theme.css` | Shared look and feel |
| `styles/play.css` | Simulator-only styles (cards, table, seats) |
| `js/history.js` | Game history records, replay and export |
| `js/stats.js` | Leaderboard, titles and per-player numbers |
| `js/view/stats-view.js` | Renders the Hall of Fame |
| `js/sync.js` | Pushes history to the sheet and tracks what is pending |
| `js/view/history-bar.js` | Push and export buttons |
| `js/config.js` | The sheet every device sends to |
| `apps-script/Code.gs` | The Google Sheet side of the sync |
| `js/scoring.js` | Round scoring — the single source of truth for both pages |
| `js/scoreboard.js` | Shared scoreboard table, score graph, and series palette |
| `js/deck.js` | Card model, deck, lead-suit and legal-move rules, hand sorting |
| `js/layout.js` | Pure geometry for the round table and the fanned hand |
| `js/view/card-view.js` | Builds card elements |
| `js/view/table-view.js` | Renders the felt, seats and played cards |
| `js/view/motion.js` | Card movement, with reduced-motion handling |
| `js/trick.js` | Trick winner and capture bonuses |
| `js/engine.js` | Pure game reducer: `startMatch` / `applyAction` / `advanceRound` |
| `js/bots.js` | Hand evaluation, bid choice, play policy, difficulty tiers |
| `js/search.js` | Determinized Monte Carlo search (the Hard tier) |
| `js/bot-worker.js` | Web Worker that runs the search off the UI thread |
| `js/search-client.js` | Main-thread side of the worker, with graceful degradation |
| `js/runner.js` | The turn loop, pacing, and persistence |
| `js/rng.js` | Seeded PRNG, so a deal can be replayed exactly |
| `skull_king.webmanifest` | PWA manifest |
| `skull_king-sw.js` | Service worker for offline caching |
| `skull_king-icon.svg` | App icon |
| `docs/superpowers/specs/` | Design spec for the simulator |

Everything under `js/` is free of DOM access **except `js/view/`**, so the engine,
bots, search, scoring and geometry all run unchanged in the page, inside the Web
Worker, and in Node tests. The view modules are thin glue over those.

## The score graph

Shared by both pages. Worth knowing if you touch it:

- **Ticks are round numbers**, stepped from the 1 / 2 / 2.5 / 5 family, with the
  domain extended outward to whole multiples. Fractional steps are floored at 1,
  because scores are whole points.
- **Lines are straight on purpose.** Scores exist only at round boundaries, so a
  smoothed curve would draw scores that never happened.
- **One marker per line**, at its final score, plus a direct label naming that
  player — so colour is never the only carrier of identity. The legend stays as
  the fallback, and the scoreboard table is the non-hover route to every number.
- **Two geometries, not one scaled one.** An SVG stretches to its container, so a
  700-wide viewBox on a phone renders every label at half size. Below 520px the
  chart switches to a 380-wide coordinate space, which keeps text near 1:1.
- **The series palette is validated, not chosen by eye.** Its eight hues pass
  checks for lightness band, chroma floor, colour-vision-deficiency separation and
  contrast against the dark surface. The palette it replaced had a purple and a
  blue only ΔE 3.5 apart under deuteranopia, against a minimum of 8 — effectively
  one colour for roughly one man in twelve. **Re-validate before re-ordering or
  substituting a hue**: the guarantee is about adjacent pairs. `colorFor` also
  drives the simulator's seat colours.

## Deploy

Served via GitHub Pages from the `main` branch root. Push to `main` to publish.

**Add any new file to `ASSETS` in `skull_king-sw.js`**, or it will not be available
offline, and bump `CACHE` so installed clients replace their copies.

The worker serves same-origin requests **network-first**, with the cache as the
offline fallback. That is deliberate: it used to serve everything but navigations
cache-first, which meant the first load after any deploy ran fresh HTML against
stale modules. That shipped a simulator offering a "Sea creatures" checkbox to a
cached `buildDeck()` that ignored it — the option looked like it worked and the
cards were never dealt. Bumping `CACHE` cannot fix that load, because the new
worker only activates after the page has already imported the old modules. Both
pages also reload themselves once when a newer worker takes over, so markup and
modules always come from the same build.
