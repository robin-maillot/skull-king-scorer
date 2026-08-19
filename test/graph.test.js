import test from 'node:test';
import assert from 'node:assert/strict';
import {
  niceTicks, stackLabels, graphSvg, PALETTE, colorFor
} from '../js/scoreboard.js';

/* ---------- round ticks ---------- */

const isRoundStep = (step) => {
  const mag = Math.pow(10, Math.floor(Math.log10(step)));
  const mantissa = step / mag;
  return [1, 2, 2.5, 5, 10].some((m) => Math.abs(m - mantissa) < 1e-9);
};

test('the step always comes from the round-number family', () => {
  for (const [min, max] of [[-46, 266], [0, 7], [0, 1], [-3, 3], [0, 1000], [-870, 40]]) {
    const { step } = niceTicks(min, max, 5);
    assert.ok(isRoundStep(step), `${min}..${max} produced step ${step}`);
  }
});

test('the domain always contains the data', () => {
  for (const [min, max] of [[-46, 266], [13, 87], [-200, -10], [0, 5]]) {
    const { lo, hi } = niceTicks(min, max, 5);
    assert.ok(lo <= min, `${min}..${max}: lo ${lo} must not clip the minimum`);
    assert.ok(hi >= max, `${min}..${max}: hi ${hi} must not clip the maximum`);
  }
});

test('every tick is a whole multiple of the step', () => {
  const { step, ticks } = niceTicks(-46, 266, 5);
  for (const t of ticks) {
    assert.ok(Math.abs(t / step - Math.round(t / step)) < 1e-9,
      `${t} is not a multiple of ${step}`);
  }
});

test('the real-world case comes out in hundreds', () => {
  const { lo, hi, ticks } = niceTicks(-46, 266, 5);
  assert.equal(lo, -100);
  assert.equal(hi, 300);
  assert.deepEqual(ticks, [-100, 0, 100, 200, 300]);
});

test('zero is a tick whenever the range crosses it', () => {
  for (const [min, max] of [[-46, 266], [-5, 5], [-120, 30], [-1, 900]]) {
    const { ticks } = niceTicks(min, max, 5);
    assert.ok(ticks.includes(0), `${min}..${max} ticks ${ticks.join()} should include 0`);
  }
});

test('a positive-only game keeps a zero baseline', () => {
  const { lo, ticks } = niceTicks(0, 240, 5);
  assert.equal(lo, 0);
  assert.ok(ticks.includes(0));
});

test('a negative-only game is handled', () => {
  const { lo, hi, ticks } = niceTicks(-230, -20, 5);
  assert.ok(lo <= -230);
  assert.ok(hi >= -20);
  assert.ok(ticks.length >= 2);
});

test('a flat series still produces a usable range', () => {
  const { lo, hi, ticks } = niceTicks(0, 0, 5);
  assert.ok(hi > lo, `range collapsed: ${lo}..${hi}`);
  assert.ok(ticks.length >= 2);
  assert.ok(ticks.every((t) => Number.isFinite(t)));
});

test('ticks are ordered and never absurdly many', () => {
  for (const [min, max] of [[-46, 266], [0, 3], [-1000, 1000]]) {
    const { ticks } = niceTicks(min, max, 5);
    assert.deepEqual(ticks, ticks.slice().sort((a, b) => a - b));
    assert.ok(ticks.length <= 12, `${min}..${max} produced ${ticks.length} ticks`);
  }
});

/* ---------- label de-collision ---------- */

test('overlapping labels are pushed apart to the minimum gap', () => {
  const out = stackLabels([{ id: 'a', y: 100 }, { id: 'b', y: 102 }, { id: 'c', y: 103 }], 14);
  assert.equal(out[0].y, 100);
  assert.equal(out[1].y, 114);
  assert.equal(out[2].y, 128);
});

test('labels already far enough apart are left alone', () => {
  const input = [{ id: 'a', y: 10 }, { id: 'b', y: 60 }, { id: 'c', y: 200 }];
  assert.deepEqual(stackLabels(input, 14).map((e) => e.y), [10, 60, 200]);
});

test('labels come out sorted and monotonic whatever order they went in', () => {
  const out = stackLabels([{ id: 'z', y: 300 }, { id: 'a', y: 10 }, { id: 'm', y: 15 }], 20);
  for (let i = 1; i < out.length; i++) {
    assert.ok(out[i].y >= out[i - 1].y + 20 - 1e-9,
      `gap between ${i - 1} and ${i} is too small`);
  }
  assert.deepEqual(out.map((e) => e.id), ['a', 'm', 'z']);
});

test('every entry survives the de-collision', () => {
  const input = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, y: 50 + i }));
  const out = stackLabels(input, 14);
  assert.equal(out.length, 8);
  assert.deepEqual(new Set(out.map((e) => e.id)), new Set(input.map((e) => e.id)));
});

test('the input array is not mutated', () => {
  const input = [{ id: 'a', y: 100 }, { id: 'b', y: 101 }];
  stackLabels(input, 14);
  assert.deepEqual(input.map((e) => e.y), [100, 101]);
});

test('a single label needs no adjustment', () => {
  assert.deepEqual(stackLabels([{ id: 'a', y: 42 }], 14), [{ id: 'a', y: 42 }]);
  assert.deepEqual(stackLabels([], 14), []);
});

/* ---------- the rendered chart ---------- */

const series = [[0, 10, -10, 40], [0, -20, 20, 90], [0, 30, 60, 30]];
const names = ['Anne', 'Mary', 'Jack'];
const totals = [40, 90, 30];
const render = () => graphSvg({ series, lastRound: 2, names, totals });

test('one marker per line, not one per point', () => {
  const svg = render();
  const markers = (svg.match(/<circle/g) || []).length;
  assert.equal(markers, series.length,
    `expected ${series.length} markers, got ${markers} — a dot on every point is the old behaviour`);
});

test('each line is labelled with its own name and total', () => {
  const svg = render();
  for (const n of names) assert.ok(svg.includes(n), `${n} should be written on the chart`);
  for (const t of totals) assert.ok(svg.includes(String(t)), `${t} should be written on the chart`);
});

test('player names in labels are escaped', () => {
  const svg = graphSvg({
    series, lastRound: 2, names: ['<img src=x>', 'Mary', 'Jack'], totals
  });
  assert.ok(!svg.includes('<img'), 'no raw markup from a player name');
  assert.ok(svg.includes('&lt;img'));
});

test('y-axis labels are whole numbers, evenly spaced', () => {
  const svg = render();
  const labels = [...svg.matchAll(/class='tick-text' x='[\d.-]+' y='[\d.-]+' text-anchor='end'>(-?[\d.]+)</g)]
    .map((m) => Number(m[1]));
  assert.ok(labels.length >= 2, `expected axis labels, found ${labels.length}`);
  for (const v of labels) {
    assert.ok(Number.isInteger(v), `${v} is not a whole number`);
  }
  const gaps = labels.slice(1).map((v, i) => v - labels[i]);
  assert.ok(gaps.every((g) => Math.abs(g - gaps[0]) < 1e-9),
    `ticks are not evenly spaced: ${labels.join(', ')}`);
});

test('a step is never fractional, even for a scoreless game', () => {
  assert.ok(niceTicks(0, 0).step >= 1);
  assert.ok(niceTicks(0, 3).ticks.every(Number.isInteger));
});

test('the leader is drawn with emphasis', () => {
  const svg = render();
  assert.ok(svg.includes('line-lead'), 'the leading series should carry a lead class');
  assert.equal((svg.match(/line-lead/g) || []).length, 1, 'exactly one leader');
});

test('one path per series', () => {
  const svg = render();
  assert.equal((svg.match(/<path/g) || []).length, series.length);
});

test('nothing to draw still returns nothing', () => {
  assert.equal(graphSvg({ series: [[0], [0]], lastRound: -1, names: ['a', 'b'], totals: [0, 0] }), '');
});

test('a flat game renders without NaN', () => {
  const svg = graphSvg({
    series: [[0, 0], [0, 0]], lastRound: 0, names: ['a', 'b'], totals: [0, 0]
  });
  assert.match(svg, /^<svg/);
  assert.ok(!svg.includes('NaN'));
});

test('a game where everyone is negative renders', () => {
  const svg = graphSvg({
    series: [[0, -30, -70], [0, -10, -120]], lastRound: 1,
    names: ['a', 'b'], totals: [-70, -120]
  });
  assert.match(svg, /^<svg/);
  assert.ok(!svg.includes('NaN'));
});

test('the chart carries a hover surface for the crosshair', () => {
  const svg = render();
  assert.ok(svg.includes('data-hover-col'),
    'each round needs a hover column for the crosshair to hit');
  /* series here hold 4 points: the start plus three rounds. */
  assert.equal((svg.match(/data-hover-col/g) || []).length, 4, 'one per point including the start');
});

/* ---------- palette ---------- */

test('the palette is the validated set, in fixed order', () => {
  assert.deepEqual(PALETTE.slice(0, 8), [
    '#3987e5', '#d95926', '#199e70', '#c98500',
    '#d55181', '#008300', '#9085e9', '#e66767'
  ]);
});

test('colour follows the seat, and only repeats past the palette', () => {
  assert.equal(colorFor(0), PALETTE[0]);
  assert.equal(colorFor(7), PALETTE[7]);
  assert.equal(colorFor(8), PALETTE[0], 'documented: it cycles past eight');
});

test('the compact chart uses a smaller coordinate space so its text stays legible', () => {
  const wide = graphSvg({ series, lastRound: 2, names, totals });
  const compact = graphSvg({ series, lastRound: 2, names, totals, compact: true });
  const viewBox = (svg) => svg.match(/viewBox='0 0 ([\d.]+) ([\d.]+)'/).slice(1).map(Number);
  const [ww] = viewBox(wide);
  const [cw] = viewBox(compact);
  assert.ok(cw < ww, `compact ${cw} should be narrower than wide ${ww}`);
  /* Everything that matters is still there. */
  assert.equal((compact.match(/<path/g) || []).length, series.length);
  assert.equal((compact.match(/<circle/g) || []).length, series.length);
  for (const n of names) assert.ok(compact.includes(n));
  assert.ok(!compact.includes('NaN'));
});

test('the chart publishes its plot bounds so the tooltip can avoid the labels', () => {
  const svg = render();
  assert.match(svg, /data-plot-left='[\d.]+'/);
  assert.match(svg, /data-plot-right='[\d.]+'/);
  const left = Number(svg.match(/data-plot-left='([\d.]+)'/)[1]);
  const right = Number(svg.match(/data-plot-right='([\d.]+)'/)[1]);
  const width = Number(svg.match(/viewBox='0 0 ([\d.]+)/)[1]);
  assert.ok(left > 0 && right > left && right < width,
    `plot bounds ${left}..${right} should sit inside 0..${width}`);
});

test('the compact chart labels names only, since the legend carries the totals', () => {
  const compact = graphSvg({ series, lastRound: 2, names, totals, compact: true });
  for (const n of names) assert.ok(compact.includes(n), `${n} should still be named`);
  assert.ok(!compact.includes('end-total'),
    'totals belong to the legend on a narrow screen, where they would clip');

  const wide = graphSvg({ series, lastRound: 2, names, totals });
  assert.ok(wide.includes('end-total'), 'the wide chart has room for them');
});
