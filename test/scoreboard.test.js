import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml, colorFor, PALETTE, cumulativeSeries, scoreTableHtml, graphSvg, legendItems
} from '../js/scoreboard.js';

test('html special characters are escaped', () => {
  assert.equal(escapeHtml('<script>&"\''),
    '&lt;script&gt;&amp;&quot;&#39;');
  assert.equal(escapeHtml('Anne'), 'Anne');
});

test('colours cycle through the palette', () => {
  assert.equal(colorFor(0), PALETTE[0]);
  assert.equal(colorFor(PALETTE.length), PALETTE[0]);
  assert.equal(colorFor(PALETTE.length + 2), PALETTE[2]);
});

test('cumulative series start at zero and accumulate to the last played round', () => {
  //         r0   r1   r2(unplayed)
  const data = [[10, -20, null], [20, 20, null]];
  const { lastRound, series } = cumulativeSeries({
    seats: 2, rounds: 3, scoreAt: (r, seat) => data[seat][r]
  });
  assert.equal(lastRound, 1);
  assert.deepEqual(series, [[0, 10, -10], [0, 20, 40]]);
});

test('an unplayed game has no series to draw', () => {
  const { lastRound, series } = cumulativeSeries({
    seats: 2, rounds: 5, scoreAt: () => null
  });
  assert.equal(lastRound, -1);
  assert.deepEqual(series, [[0], [0]]);
});

test('a gap in the middle of a game carries the running total forward', () => {
  const { series } = cumulativeSeries({
    seats: 1, rounds: 3, scoreAt: (r) => (r === 1 ? null : 10)
  });
  assert.deepEqual(series[0], [0, 10, 10, 20]);
});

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

test('the score table escapes player names', () => {
  const html = scoreTableHtml({
    names: ['<img src=x onerror=alert(1)>'],
    rounds: 1, scoreAt: () => null, totals: [0], highlightRound: -1
  });
  assert.ok(!html.includes('<img'), 'no raw markup from a player name');
  assert.match(html, /&lt;img/);
});

test('nobody is marked as leader when every total is zero', () => {
  const html = scoreTableHtml({
    names: ['Anne', 'Mary'], rounds: 1, scoreAt: () => null,
    totals: [0, 0], highlightRound: -1
  });
  assert.ok(!html.includes('pos-1'));
});

test('the graph draws one line per player and one marker per line', () => {
  const svg = graphSvg({
    series: [[0, 10, 20], [0, -10, 5]], lastRound: 1,
    names: ['Anne', 'Mary'], totals: [20, 5]
  });
  assert.match(svg, /^<svg/);
  assert.match(svg, /<\/svg>$/);
  assert.equal((svg.match(/<path/g) || []).length, 2);
  /* One end marker each, not one per point: see test/graph.test.js. */
  assert.equal((svg.match(/<circle/g) || []).length, 2);
  assert.match(svg, /round/, 'the x axis is labelled');
});

test('the graph is empty when nothing has been played', () => {
  assert.equal(graphSvg({ series: [[0], [0]], lastRound: -1 }), '');
});

test('a flat series still produces a valid graph', () => {
  const svg = graphSvg({ series: [[0, 0], [0, 0]], lastRound: 0 });
  assert.match(svg, /^<svg/);
  assert.ok(!svg.includes('NaN'), 'no division by a zero range');
});

test('a zero line is drawn only when the range crosses zero', () => {
  assert.match(graphSvg({ series: [[0, -20, 30]], lastRound: 1 }), /zero-line/);
  assert.ok(!graphSvg({ series: [[10, 20, 30]], lastRound: 1 }).includes('zero-line'));
});

test('legend items are sorted by total, highest first', () => {
  const items = legendItems({ names: ['Anne', 'Mary', 'Jack'], totals: [10, 90, 50] });
  assert.deepEqual(items.map((i) => i.name), ['Mary', 'Jack', 'Anne']);
  assert.deepEqual(items.map((i) => i.total), [90, 50, 10]);
  assert.equal(items[0].color, colorFor(1), 'colour follows the seat, not the rank');
});
