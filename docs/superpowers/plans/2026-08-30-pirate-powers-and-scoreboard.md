# Pirate Powers, Negative Bonuses and Scoreboard Re-layout — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Pirate powers tick with a Rascal wager field to the scorer, make negative bonuses one tap away, and re-lay the scoreboard so totals sit under the names with the latest round first.

**Architecture:** Scoring stays a pure function in `js/scoring.js` that both pages import — the wager arrives as an optional sixth parameter so every existing caller is unaffected. The scoreboard table is built by `scoreTableHtml` in `js/scoreboard.js`, shared by scorer and simulator, so the re-layout lands in both from one edit. All UI wiring is inline ES5-style script inside `index.html`, matching the file's existing idiom.

**Tech Stack:** Plain ES modules, no build step, no dependencies. Tests are Node's built-in runner (`npm test`). Styling is hand-written CSS in `styles/theme.css`.

**Spec:** [docs/superpowers/specs/2026-08-30-pirate-powers-and-scoreboard-design.md](../specs/2026-08-30-pirate-powers-and-scoreboard-design.md)

## Global Constraints

- **No build step, no dependencies.** Plain ES modules loaded straight from the page.
- **`js/` stays DOM-free** except `js/view/`. `scoring.js` and `scoreboard.js` must keep running unchanged in Node and in the Web Worker.
- **`index.html`'s inline script is ES5-flavoured** — `var`, `function`, no arrow functions, no template literals. Match it. `js/*.js` modules use modern syntax; match that there.
- **Back-compat with saved games.** A `localStorage` cell written before this change has no `wager` key and must read as `0`; a saved state has no `piratePowers` key and must read as `false`.
- **The wager is applied unconditionally** — never cancelled by `bonusOnlyIfHit`.
- **`scoreTableHtml` keeps its exact signature:** `{ names, rounds, scoreAt, totals, highlightRound }`.
- **Any changed file must be in `ASSETS` in `skull_king-sw.js`, and `CACHE` must be bumped** (currently `skull-king-v9`) so installed clients replace their copies.
- Run the full suite with `npm test` before every commit.

---

### Task 1: Wager parameter in `roundScore`

**Files:**
- Modify: `js/scoring.js:13-30`
- Test: `test/scoring.test.js` (append)

**Interfaces:**
- Consumes: nothing.
- Produces: `roundScore(roundNumber, bid, won, bonus, bonusOnlyIfHit, wager)` — `wager` optional, defaults to `0`, a number added after the bonus rule resolves. Task 3 calls it with six arguments.

- [ ] **Step 1: Write the failing tests**

Append to `test/scoring.test.js`:

```js
test('a wager is added to a hit bid and to a missed one', () => {
  assert.equal(roundScore(5, 2, 2, 0, true, 20), 60);
  assert.equal(roundScore(5, 2, 1, 0, true, -20), -30);
});

test('a wager survives bonusOnlyIfHit cancelling the bonus', () => {
  // Bid missed: base -10, the 30 bonus is forfeited, the lost wager is still owed.
  assert.equal(roundScore(5, 2, 1, 30, true, -20), -30);
  // Bid hit: base 40, bonus 30 lands, the lost wager still comes off.
  assert.equal(roundScore(5, 2, 2, 30, true, -20), 50);
});

test('a wager is treated as zero when absent or non-numeric', () => {
  assert.equal(roundScore(5, 2, 2, 30, true), roundScore(5, 2, 2, 30, true, 0));
  assert.equal(roundScore(7, 0, 3, 10, false), roundScore(7, 0, 3, 10, false, undefined));
  assert.equal(roundScore(3, 1, 1, 0, true, ''), 20);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npm test 2>&1 | grep -E "wager|fail"
```

Expected: the three wager tests fail — `roundScore` ignores the sixth argument, so `60 !== 40`.

- [ ] **Step 3: Add the parameter**

In `js/scoring.js`, extend the doc comment and the function. Replace lines 8-30 with:

```js
/* Score one round for one player.
 *
 * roundNumber     1-based; a zero bid is worth 10 per round number
 * bonusOnlyIfHit  when true, bonus points are forfeited on a missed bid
 * wager           Rascal the Rogue's bet on a trick, under the 2021 pirate
 *                 powers. It is a bet, not a capture reward, so it is applied
 *                 whatever the bid did -- a lost wager is owed even by a player
 *                 who hit. Defaults to 0, which is what every pre-existing
 *                 five-argument caller passes implicitly.
 */
export function roundScore(roundNumber, bid, won, bonus, bonusOnlyIfHit, wager) {
  bid = +bid || 0;
  won = +won || 0;
  bonus = +bonus || 0;
  wager = +wager || 0;

  const hit = bid === won;
  let base;
  if (bid === 0) {
    base = hit ? 10 * roundNumber : -10 * roundNumber;
  } else if (hit) {
    base = 20 * bid;
  } else {
    base = -10 * Math.abs(bid - won);
  }

  if (bonusOnlyIfHit && !hit) bonus = 0;
  return base + bonus + wager;
}
```

- [ ] **Step 4: Run the full suite**

```bash
npm test 2>&1 | tail -8
```

Expected: `pass 263`, `fail 0` (260 before, 3 added).

- [ ] **Step 5: Commit**

```bash
git add js/scoring.js test/scoring.test.js
git commit -m "Add an optional wager to roundScore, applied whatever the bid did"
```

---

### Task 2: Scoreboard re-layout

**Files:**
- Modify: `js/scoreboard.js:69-94` (`scoreTableHtml`)
- Modify: `styles/theme.css:109` and `styles/theme.css:295`
- Test: `test/scoreboard.test.js:44-61` (rewrite one test) and append four

**Interfaces:**
- Consumes: nothing.
- Produces: `scoreTableHtml({ names, rounds, scoreAt, totals, highlightRound })` — unchanged signature, emitting `thead` names, then a `totals-row` as the first `tbody` row, then only played rounds in descending order. `index.html` and `play.html` call sites need no edit.

- [ ] **Step 1: Update the existing test and write the new ones**

In `test/scoreboard.test.js`, replace the test named `the score table shows names, rounds, totals and a winner` (lines 44-61) with:

```js
test('the score table shows names, played rounds, totals and a winner', () => {
  const html = scoreTableHtml({
    names: ['Anne', 'Mary'],
    rounds: 2,
    scoreAt: (r, seat) => (r === 0 ? [20, -10][seat] : null),
    totals: [20, -10],
    highlightRound: 1
  });
  assert.match(html, /<thead>/);
  assert.match(html, /Anne/);
  assert.match(html, /Mary/);
  assert.match(html, /R1/);
  assert.ok(!html.includes('R2'), 'a round nobody has played is left out');
  assert.match(html, /\+20/, 'positive scores are signed');
  assert.match(html, /-10/);
  assert.match(html, /totals-row/);
  assert.match(html, /pos-1/, 'the leader is marked');
});
```

Then append:

```js
test('the totals row comes before the first round row', () => {
  const html = scoreTableHtml({
    names: ['Anne'], rounds: 1, scoreAt: () => 20, totals: [20], highlightRound: 0
  });
  assert.ok(html.indexOf('totals-row') < html.indexOf('R1'),
    'totals sit under the names, not at the foot of the table');
});

test('rounds run from the latest played down to the first', () => {
  const html = scoreTableHtml({
    names: ['Anne'], rounds: 4,
    scoreAt: (r) => (r < 3 ? 10 * (r + 1) : null),
    totals: [60], highlightRound: 3
  });
  assert.ok(!html.includes('R4'), 'the unplayed round is left out');
  assert.ok(html.indexOf('R3') < html.indexOf('R2'));
  assert.ok(html.indexOf('R2') < html.indexOf('R1'));
});

test('a partly played round keeps its row and dots the empty seats', () => {
  const html = scoreTableHtml({
    names: ['Anne', 'Mary'], rounds: 2,
    scoreAt: (r, seat) => (r === 0 && seat === 0 ? 20 : null),
    totals: [20, 0], highlightRound: 0
  });
  assert.match(html, /R1/, 'a round one player has been scored in still shows');
  assert.match(html, /·/, 'the seat with no score keeps its dot');
});

test('a game with nothing played shows names and totals but no round rows', () => {
  const html = scoreTableHtml({
    names: ['Anne', 'Mary'], rounds: 10, scoreAt: () => null,
    totals: [0, 0], highlightRound: 0
  });
  assert.match(html, /totals-row/);
  assert.ok(!/R\d/.test(html), 'no round rows at all');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npm test 2>&1 | grep -E "totals row|latest played|partly played|nothing played|played rounds|fail "
```

Expected: `the totals row comes before the first round row` and `rounds run from the latest played down to the first` fail; `the score table shows names, played rounds, totals and a winner` fails on the `R2` assertion.

- [ ] **Step 3: Rewrite `scoreTableHtml`**

In `js/scoreboard.js`, replace the whole function (lines 69-94) with:

```js
export function scoreTableHtml({ names, rounds, scoreAt, totals, highlightRound }) {
  const best = Math.max(...totals);
  const played = (r) => names.some((_, seat) => {
    const s = scoreAt(r, seat);
    return s !== null && s !== undefined;
  });

  let html = "<thead><tr><th class='player-col'>Round</th>";
  for (const name of names) html += `<th>${escapeHtml(name)}</th>`;
  html += '</tr></thead><tbody>';

  /* Totals first. It is the number everyone reaches for, and at the foot of a
   * ten-round table on a phone it is the one thing off screen. */
  html += "<tr class='totals-row'><td class='player-col lbl'>Total</td>";
  for (let seat = 0; seat < names.length; seat++) {
    const leader = totals[seat] === best && best !== 0;
    html += `<td class='${leader ? 'pos-1' : ''}'>${totals[seat]}</td>`;
  }
  html += '</tr>';

  /* Latest round first, and a round nobody has played gets no row at all -- the
   * round just entered is then the first one you see. A round played by only
   * some seats keeps its row, with a dot for the rest: "not scored yet" and
   * "not played yet" are different facts. */
  for (let r = rounds - 1; r >= 0; r--) {
    if (!played(r)) continue;
    const highlight = r === highlightRound
      ? " style='background:rgba(245,197,66,.08)'" : '';
    html += `<tr${highlight}><td class='player-col'>R${r + 1}</td>`;
    for (let seat = 0; seat < names.length; seat++) {
      const s = scoreAt(r, seat);
      html += (s === null || s === undefined)
        ? "<td style='color:var(--muted)'>·</td>"
        : `<td>${s > 0 ? '+' : ''}${s}</td>`;
    }
    html += '</tr>';
  }

  html += '</tbody>';
  return html;
}
```

- [ ] **Step 4: Run the full suite**

```bash
npm test 2>&1 | tail -8
```

Expected: `pass 267`, `fail 0`.

- [ ] **Step 5: Flip the totals rule from a top border to a bottom border**

The gold rule used to be the floor under the rounds; it is now the divider under the totals. In `styles/theme.css` line 109, replace:

```css
  .totals-row td { font-size: 20px; font-weight: 800; border-top: 2px solid var(--gold-dim); border-bottom: none; padding-top: 14px; }
```

with:

```css
  .totals-row td { font-size: 20px; font-weight: 800; border-bottom: 2px solid var(--gold-dim); padding-bottom: 14px; }
```

And in the mobile block at line 295, replace `.totals-row td { padding-top: 12px; }` with:

```css
    .totals-row td { padding-bottom: 12px; }
```

- [ ] **Step 6: Commit**

```bash
git add js/scoreboard.js test/scoreboard.test.js styles/theme.css
git commit -m "Put scoreboard totals under the names and the latest round first"
```

---

### Task 3: Pirate powers tick and the wager field

**Files:**
- Modify: `index.html` — setup markup (~line 36), rules markup (~line 109), state (~line 125), scoring wrapper (~line 146), els list (~line 166), `startGame` (~line 208), `showGame` (~line 227), entry grid (~line 301), `renderScoreboard` (~line 377), `renderGraph` (~line 397), `newGame` (~line 472), boot (~line 489)
- Modify: `styles/theme.css` — append wager styles after the `.bonus-hint` rule (line 152) and to the mobile block (after line 306)

**Interfaces:**
- Consumes: `roundScore(..., wager)` from Task 1.
- Produces: `state.piratePowers` (boolean) and `cell.wager` (number) in the persisted game state; `cellScore(roundNumber, cell)` as the single in-page scoring helper.

- [ ] **Step 1: Add the setup checkbox**

In `index.html`, after the `bonusOnlyIfHit` label block (ends line 39 with `</label>`), insert:

```html
      <label class="fld" style="flex-direction:row;align-items:center;gap:8px;">
        <input type="checkbox" id="piratePowers" style="width:auto;">
        Pirate powers
      </label>
```

Add `"piratePowers"` and `"pirateRules"` to the `els` id list (line 166-171), at the end of the first array entry line:

```js
  ["playerName","addPlayer","playersList","clearPlayers","numRounds","bonusOnlyIfHit","piratePowers","pirateRules","startGame",
```

- [ ] **Step 2: Carry the flag through state, persistence and setup**

In the `state` initialiser (line 125-132), add the field and correct the cell comment:

```js
  var state = {
    players: [],        // [{name}]
    numRounds: 10,
    bonusOnlyIfHit: true, // only count bonus points when the bid is hit exactly
    piratePowers: false,  // 2021 pirate abilities: adds Rascal's wager field
    started: false,
    current: 0,         // current round index (0-based)
    // rounds[r][p] = {bid, won, bonus, wager}
    rounds: []
  };
```

In `els.startGame.onclick` (line 208), after the `bonusOnlyIfHit` line add the flag, and give new cells a wager:

```js
    state.bonusOnlyIfHit = els.bonusOnlyIfHit.checked;
    state.piratePowers = els.piratePowers.checked;
    if (!state.started) {
      state.rounds = [];
      for (var r = 0; r < state.numRounds; r++) {
        state.rounds.push(state.players.map(function () {
          return { bid: 0, won: 0, bonus: 0, wager: 0, entered: false };
        }));
      }
```

In `els.newGame.onclick` (line 472), preserve the flag across a fresh game and reset the checkbox:

```js
    state = { players: keepPlayers, numRounds: state.numRounds, bonusOnlyIfHit: state.bonusOnlyIfHit, piratePowers: state.piratePowers, started: false, current: 0, rounds: [] };
```

and after the existing `els.bonusOnlyIfHit.checked = !!state.bonusOnlyIfHit;` in that handler add:

```js
    els.piratePowers.checked = !!state.piratePowers;
```

In the boot block (line 488-490), after `els.bonusOnlyIfHit.checked = !!state.bonusOnlyIfHit;` add:

```js
  els.piratePowers.checked = !!state.piratePowers;
```

A game saved before this change has no `piratePowers` key, so `!!undefined` is `false` — the tick is off and no wager field appears, which is the intended read.

- [ ] **Step 3: Route every score through one helper that passes the wager**

Replace the wrapper at lines 146-151 with:

```js
  // ---------- scoring ----------
  // roundScore lives in js/scoring.js, shared with the simulator. This wrapper
  // supplies the bonus rule from state and Rascal's wager from the cell, so
  // every caller in this page scores a cell the same way.
  function cellScore(roundNumber, cell) {
    return score(roundNumber, cell.bid, cell.won, cell.bonus, state.bonusOnlyIfHit, cell.wager);
  }
```

Then update its four call sites — there are exactly four, and none of them may be missed or a wagered round will score differently in different places:

`totals()` (line 158):

```js
        if (cell && cell.entered) t += cellScore(r + 1, cell);
```

`updatePreview` (line 328):

```js
    var s = cellScore(roundNumber, cell);
```

`renderScoreboard`'s `scoreAt` (line 383):

```js
        return (cell && cell.entered) ? cellScore(r + 1, cell) : null;
```

`renderGraph`'s `scoreAt` (line 398):

```js
        return (cell && cell.entered) ? cellScore(r + 1, cell) : null;
```

Verify none are left:

```bash
grep -n "roundScore(" index.html
```

Expected: no matches at all.

- [ ] **Step 4: Add the wager field to the entry card**

In `index.html`, immediately after `fields.appendChild(bonusFld);` (line 302) and before `div.appendChild(fields);`, insert:

```js
      // Wager (Rascal the Rogue) -- only under pirate powers, and applied
      // whatever the bid did, so it is deliberately not part of the bonus.
      if (state.piratePowers) {
        var wagerFld = document.createElement("div");
        wagerFld.className = "fld wager-fld";
        wagerFld.innerHTML = "Wager<span class='bonus-hint'> (Rascal)</span>";
        var wagerRow = document.createElement("div");
        wagerRow.className = "wager-row";
        WAGERS.forEach(function (v) {
          var wb = document.createElement("button");
          wb.type = "button";
          wb.className = "wager-opt" + ((+cell.wager || 0) === v ? " active" : "");
          wb.textContent = v > 0 ? "+" + v : "" + v;
          wb.onclick = function () {
            cell.wager = v;
            cell.entered = true;
            var opts = wagerRow.querySelectorAll(".wager-opt");
            for (var i = 0; i < opts.length; i++) opts[i].classList.remove("active");
            wb.classList.add("active");
            commit();
          };
          wagerRow.appendChild(wb);
        });
        wagerFld.appendChild(wagerRow);
        fields.appendChild(wagerFld);
      }
```

Declare the presets next to `BONUS_PRESETS` (line 424):

```js
  var BONUS_PRESETS = [0, 10, 20, 30, 40, 50];
  var WAGERS = [-20, -10, 0, 10, 20];
```

`WAGERS` is read inside `renderRound`, which runs after the whole IIFE body has been evaluated, so a `var` declared further down the closure is in scope. `commit` is a hoisted function declaration in the same block.

- [ ] **Step 5: Add the pirate rules block**

In `index.html`, after the closing `</details>` of the existing "Scoring rules" block (line 109), insert:

```html
  <details class="rules card hidden" id="pirateRules">
    <summary>Pirate powers (2021 edition)</summary>
    <ul>
      <li><b>Rascal the Rogue</b> — wager 0, 10 or 20 points on winning the trick he is played into. Won: add it. Lost: subtract it. Record it in the <b>Wager</b> field, which counts <b>whether or not the bid was hit</b> — it is a bet, not a capture bonus.</li>
      <li><b>Harry the Giant</b> — once every bid is in, change your own bid by 1 either way. Nothing extra to record: just edit the <b>Bid</b> stepper.</li>
      <li><b>Juanita Jade</b> — look through the cards nobody was dealt and take one. No scoring effect.</li>
      <li><b>Rosie D. Laney</b> — choose which player leads the next trick. No scoring effect.</li>
      <li><b>Bendt the Bandit</b> — plays as a number card of a suit you choose. No scoring effect.</li>
    </ul>
  </details>
```

Reveal it with the tick. In `showGame` (line 227-233), add one line:

```js
  function showGame() {
    els.setup.classList.add("hidden");
    els.game.classList.remove("hidden");
    els.scoreboardCard.classList.remove("hidden");
    els.pirateRules.classList.toggle("hidden", !state.piratePowers);
    renderRound();
    renderScoreboard();
  }
```

- [ ] **Step 6: Style the wager chips**

In `styles/theme.css`, after the `.bonus-hint` rule (line 152), add:

```css
  .wager-row { display: flex; gap: 6px; }
  .wager-opt {
    background: #0a1925; border: 1px solid var(--line); color: var(--ink);
    border-radius: 9px; min-height: 46px; min-width: 54px; padding: 0 8px;
    font-size: 15px; font-weight: 700;
  }
  .wager-opt:hover { border-color: var(--gold); }
  .wager-opt.active { background: var(--gold); color: #1a1206; border-color: var(--gold); }
```

Five chips will not fit beside Bid / Won / Bonus on a phone, so give the wager its own line there. In the mobile block, replace line 300:

```css
    .entry-fields { gap: 10px; flex-wrap: wrap; align-items: flex-end; }
```

and after `.bonus-hint { display: none; }` (line 306) add:

```css
    .wager-fld { flex: 1 0 100%; }
    .wager-opt { min-height: 40px; min-width: 0; flex: 1; padding: 0 4px; font-size: 13px; }
```

- [ ] **Step 7: Verify in the browser**

```bash
npm test 2>&1 | tail -5
```

Expected: `pass 267`, `fail 0` — this task changes no module under test, so the suite must be unmoved from Task 2.

Then start the preview (`preview_start` with name `skull-king`, port 8123) and open `http://localhost:8123/index.html`. Check, in order:

1. Tick off (default): the entry card shows Bid / Won / Bonus only, and no "Pirate powers" rules block appears.
2. Tick on, two players, start: each card shows a Wager row of `−20 −10 0 +10 +20`, and the rules block is visible.
3. Bid 1, Won 1, Bonus 0, Wager −20 → the preview reads `0` (20 − 20).
4. Bid 1, Won 0, Bonus +30, Wager −20, with "Bonus only if bid is hit" on → preview reads `−30` (−10 bonus-forfeited −20). **This is the case the whole design turns on.**
5. Reload the page mid-game: the wager chips come back selected as they were.
6. `resize_window` to the mobile preset (375px) and confirm the wager row sits on its own line under Bid / Won / Bonus.

- [ ] **Step 8: Commit**

```bash
git add index.html styles/theme.css
git commit -m "Add a pirate powers tick with Rascal's wager to the scorer"
```

---

### Task 4: Sign toggle in the bonus picker

**Files:**
- Modify: `index.html` — bonus modal markup (lines 85-97), els list (line 171), bonus picker JS (lines 423-457)
- Modify: `styles/theme.css` — after the `.bonus-for` rule (line 178)

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: nothing later tasks depend on.

- [ ] **Step 1: Add the toggle markup**

In `index.html`, inside the bonus modal, between `<div class="bonus-for" id="bonusFor"></div>` (line 91) and `<div class="bonus-grid" id="bonusGrid"></div>` (line 92), insert:

```html
      <div class="bonus-sign">
        <button type="button" class="sign-opt active" id="bonusPlus">+</button>
        <button type="button" class="sign-opt" id="bonusMinus">−</button>
      </div>
```

Add the two ids to the `els` list (line 171):

```js
   "bonusModal","closeBonus","bonusFor","bonusGrid","bonusCustom","bonusCustomSave","bonusPlus","bonusMinus"]
```

- [ ] **Step 2: Rewrite the picker JS**

Replace `index.html` lines 423-457 — from `// ---------- bonus picker modal ----------` down to and including the `els.bonusCustomSave.onclick` line — with:

```js
  // ---------- bonus picker modal ----------
  // Chips carry a magnitude; the +/- toggle carries the sign. A penalty is then
  // two taps at worst, and one when a value is already on the sheet.
  var BONUS_PRESETS = [0, 10, 20, 30, 40, 50];
  var WAGERS = [-20, -10, 0, 10, 20];
  var bonusApply = null;   // callback(value) for the bonus being edited
  var bonusNeg = false;    // is the picker in minus mode?
  var bonusCurrent = 0;    // the value shown, signed

  function signed(v) { return v > 0 ? "+" + v : "" + v; }

  function renderBonusGrid() {
    var mag = Math.abs(bonusCurrent);
    els.bonusGrid.innerHTML = "";
    BONUS_PRESETS.forEach(function (v) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "bonus-opt" + (v === mag ? " active" : "");
      b.textContent = signed(bonusNeg ? -v : v);
      b.onclick = function () { applyBonus(bonusNeg ? -v : v); };
      els.bonusGrid.appendChild(b);
    });
    // "…" tile to type a custom amount. It used to be a "+", which now reads as
    // the sign toggle.
    var more = document.createElement("button");
    more.type = "button";
    more.className = "bonus-opt more" + (BONUS_PRESETS.indexOf(mag) === -1 ? " active" : "");
    more.textContent = "…";
    more.onclick = function () { els.bonusCustom.focus(); els.bonusCustom.select(); };
    els.bonusGrid.appendChild(more);
  }

  function setBonusSign(neg) {
    bonusNeg = !!neg;
    els.bonusPlus.classList.toggle("active", !bonusNeg);
    els.bonusMinus.classList.toggle("active", bonusNeg);
  }

  function flipBonusSign(neg) {
    if (bonusNeg === !!neg) return;
    setBonusSign(neg);
    bonusCurrent = bonusNeg ? -Math.abs(bonusCurrent) : Math.abs(bonusCurrent);
    if (els.bonusCustom.value !== "") {
      var c = Math.abs(+els.bonusCustom.value || 0);
      els.bonusCustom.value = bonusNeg ? -c : c;
    }
    renderBonusGrid();
    // A value already on the sheet flips in this one tap; the modal stays open
    // so the magnitude can still be changed.
    if (bonusCurrent !== 0) applyBonus(bonusCurrent, true);
  }

  function openBonusModal(playerName, current, apply) {
    bonusApply = apply;
    bonusCurrent = +current || 0;
    els.bonusFor.textContent = playerName;
    setBonusSign(bonusCurrent < 0);
    renderBonusGrid();
    els.bonusCustom.value = (BONUS_PRESETS.indexOf(Math.abs(bonusCurrent)) === -1) ? bonusCurrent : "";
    els.bonusModal.classList.remove("hidden");
  }

  function applyBonus(v, keepOpen) {
    bonusCurrent = +v || 0;
    if (bonusApply) bonusApply(bonusCurrent);
    if (!keepOpen) closeBonus();
  }

  function closeBonus() { els.bonusModal.classList.add("hidden"); bonusApply = null; }
  els.closeBonus.onclick = closeBonus;
  els.bonusPlus.onclick = function () { flipBonusSign(false); };
  els.bonusMinus.onclick = function () { flipBonusSign(true); };
  els.bonusCustomSave.onclick = function () { applyBonus(els.bonusCustom.value); };
```

This moves the `WAGERS` declaration from Task 3 Step 4 into this block — keep exactly one declaration of it. If Task 3 put it above `BONUS_PRESETS`, delete that line now.

- [ ] **Step 3: Style the toggle**

In `styles/theme.css`, after the `.bonus-for` rule (line 178), add:

```css
  .bonus-sign { display: flex; gap: 10px; margin-bottom: 12px; }
  .bonus-sign .sign-opt {
    flex: 1; background: var(--surface2); border: 1px solid var(--line); color: var(--ink);
    min-height: 44px; font-size: 20px; font-weight: 800;
  }
  .bonus-sign .sign-opt:hover { border-color: var(--gold); }
  .bonus-sign .sign-opt.active { background: var(--gold); color: #1a1206; border-color: var(--gold); }
```

- [ ] **Step 4: Verify in the browser**

```bash
npm test 2>&1 | tail -5
```

Expected: `pass 267`, `fail 0` — unchanged again, since no tested module moved.

Then, in the preview:

1. Open a player's Bonus picker: `+` is active and chips read `+10 … +50`.
2. Tap `−`: chips read `−10 … −50` and the entry-card button shows the negated value if one was set.
3. Tap `−30`: the picker closes and the card button reads `−30`; the round preview drops by 30.
4. Reopen it: `−` is active and the `30` chip is highlighted.
5. Type `-45` into the custom field, press Set: the button reads `−45` and reopening highlights `…`.
6. Escape and the backdrop still close the picker.

- [ ] **Step 5: Commit**

```bash
git add index.html styles/theme.css
git commit -m "Give the bonus picker a sign toggle so penalties are one tap"
```

---

### Task 5: Cache bump, docs, and a full pass in the browser

**Files:**
- Modify: `skull_king-sw.js:25`
- Modify: `index.html` — the bonus rules bullet (line 107)
- Modify: `README.md` — "Scorer features" list and "The score graph" neighbourhood

**Interfaces:**
- Consumes: everything above.
- Produces: nothing.

- [ ] **Step 1: Bump the service worker cache**

No files were added, so `ASSETS` is unchanged — but `index.html`, `styles/theme.css`, `js/scoring.js` and `js/scoreboard.js` all changed, and installed clients hold copies. In `skull_king-sw.js` line 25:

```js
const CACHE = 'skull-king-v10';
```

- [ ] **Step 2: Update the in-page rules bullet**

In `index.html`, replace the bonus bullet (line 107) with:

```html
      <li><b>Bonus</b> (14s captured, Skull King / Pirates / Mermaid captures) is added on top — tap a player's <b>Bonus</b> to pick a preset, flip the <b>+ / −</b> toggle for a penalty, or type a custom amount. With <b>Bonus only if bid is hit</b> enabled, bonus points count only when the player hits their bid exactly.</li>
```

- [ ] **Step 3: Update the README**

In `README.md`, under "Scorer features", replace the bonus bullet and add two:

```markdown
- Bonus picker (presets 0–50, a +/− toggle for penalties, or a custom amount)
- Optional "bonus only if bid is hit" scoring rule
- Optional **pirate powers** (2021 edition): a per-player wager field for Rascal
  the Rogue, plus a table reference for all five pirate abilities. The wager is
  a bet on a trick, not a capture bonus, so it scores whether or not the bid was
  hit — which is why it is its own field
- Scoreboard with totals under the player names and the latest round first;
  rounds nobody has played yet are not shown
```

- [ ] **Step 4: Full manual pass**

In the preview, play a three-round game with two players and pirate powers on:

1. Round 1: P1 bid 1 / won 1 / wager +20; P2 bid 0 / won 1. Save & Next.
2. Scoreboard shows **Total** directly under the names, then a single `R1` row — no `R2` or `R3`.
3. Round 2: score both, Save & Next. `R2` now sits **above** `R1`.
4. Give P2 a `−20` bonus in round 3 and save: the totals row updates and the crown moves if the lead changed.
5. Open the score graph: it plots the same totals as the table, wagers included.
6. Reload: the game, tick, wagers and negative bonus all come back.
7. Open `http://localhost:8123/play.html`, play one round against a bot, and confirm the simulator's scoreboard shows the same new layout — it shares `scoreTableHtml`.

- [ ] **Step 5: Commit**

```bash
git add skull_king-sw.js index.html README.md
git commit -m "Bump the service worker cache and document pirate powers"
```

---

## Notes for the implementer

- **The four `cellScore` call sites in Task 3 Step 3 are the risky edit.** Miss one and the scoreboard, the graph, the running totals and the live preview will disagree with each other on any round with a wager. The `grep` in that step is the check.
- **`WAGERS` must be declared exactly once.** Task 3 introduces it, Task 4 rewrites the block it lives in. Follow Task 4's note.
- **Don't add `wager` to `play.html`.** The simulator has no pirate abilities; it calls `roundScore` with five arguments and must keep scoring exactly as it does today. It picks up the scoreboard layout for free and nothing else.
- **UI wiring has no automated tests here**, matching the rest of the project. The browser steps are the verification, so run them rather than assuming.
