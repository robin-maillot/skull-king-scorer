/* Scoreboard table and cumulative score graph, shared by the scorer and the
 * simulator so the two cannot drift apart.
 *
 * The builders are pure string functions -- testable in Node, with no DOM --
 * and the two render* helpers are thin wrappers that set innerHTML.
 *
 * Callers supply numbers, not game state: `scoreAt(round, seat)` returns the
 * score for a played round or null for one not yet played.
 */

/* Eight hues in fixed order, validated against the dark chart surface for
 * lightness band, chroma floor, colour-vision-deficiency separation and
 * contrast. Worst adjacent CVD pair is dE 8.4 against a target of 8.
 *
 * This replaced a brighter palette whose purple and blue were dE 3.5 apart
 * under deuteranopia -- effectively one colour for roughly one man in twelve.
 * Do not re-order or substitute a hue without re-validating: adjacency is what
 * the separation guarantee is about. */
export const PALETTE = [
  '#3987e5',  /* blue    */
  '#d95926',  /* orange  */
  '#199e70',  /* aqua    */
  '#c98500',  /* yellow  */
  '#d55181',  /* magenta */
  '#008300',  /* green   */
  '#9085e9',  /* violet  */
  '#e66767'   /* red     */
];

/* Colour follows the seat, never its rank, so filtering or sorting never
 * repaints anyone. Past eight it cycles -- the scorer accepts any number of
 * names, and a ninth distinct hue would fail the separation checks. */
export function colorFor(i) {
  return PALETTE[i % PALETTE.length];
}

const HTML_ESCAPES = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
};

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/* Running totals per seat: [0, afterRound1, afterRound2, ...] up to the last
 * round with any data. Unplayed rounds carry the previous total forward. */
export function cumulativeSeries({ seats, rounds, scoreAt }) {
  let lastRound = -1;
  for (let r = 0; r < rounds; r++) {
    for (let seat = 0; seat < seats; seat++) {
      if (scoreAt(r, seat) !== null && scoreAt(r, seat) !== undefined) { lastRound = r; break; }
    }
  }

  const series = [];
  for (let seat = 0; seat < seats; seat++) {
    const points = [0];
    let running = 0;
    for (let r = 0; r <= lastRound; r++) {
      const s = scoreAt(r, seat);
      if (s !== null && s !== undefined) running += s;
      points.push(running);
    }
    series.push(points);
  }
  return { lastRound, series };
}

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

/* Round tick steps.
 *
 * Picks a step from the 1 / 2 / 2.5 / 5 family scaled by a power of ten, then
 * extends the domain outward to whole multiples of it. This is what turns an
 * axis reading -46, 16, 79, 141, 204, 266 into one reading -100 to 300 in
 * hundreds, and it replaces the old 10% padding, which existed only to keep
 * lines off the edges -- rounding outward does that too. */
export function niceTicks(min, max, target = 5) {
  /* A flat game has no range of its own; give it one so the line has somewhere
   * to sit. */
  if (!(max > min)) { min -= 1; max += 1; }

  const raw = (max - min) / Math.max(1, target);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const fromFamily = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  /* Scores are whole points, so fractional ticks would be noise. */
  const step = Math.max(1, fromFamily);

  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  /* Half a step of slack absorbs floating-point drift on the last tick. */
  for (let v = lo; v <= hi + step / 2; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return { lo, hi, step, ticks };
}

/* Push overlapping labels down until each clears the one above by minGap.
 * Returns a new array sorted top to bottom; the input is untouched. */
export function stackLabels(entries, minGap) {
  const out = entries.map((e) => ({ ...e })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < out.length; i++) {
    if (out[i].y - out[i - 1].y < minGap) out[i].y = out[i - 1].y + minGap;
  }
  return out;
}

/* Two geometries rather than one scaled one.
 *
 * The SVG stretches to its container, so a 700-wide viewBox on a 340px screen
 * renders every label at half size. The compact geometry keeps text close to
 * 1:1 by shrinking the coordinate space instead of the type. */
const CHART = {
  wide:    { width: 700, height: 380, margin: { top: 20, right: 118, bottom: 42, left: 48 }, labelGap: 14 },
  compact: { width: 380, height: 320, margin: { top: 14, right: 96, bottom: 34, left: 30 }, labelGap: 12 }
};

/* Below this container width the compact geometry reads better. */
export const COMPACT_BELOW = 520;

/* An SVG line chart of the cumulative series. Returns '' when there is
 * nothing to draw.
 *
 * Lines are straight on purpose: scores exist only at round boundaries, so a
 * smoothed curve would draw scores that never happened. */
export function graphSvg({
  series, lastRound, names = [], totals = [], compact = false,
  width, height
}) {
  if (lastRound < 0) return '';

  const geo = compact ? CHART.compact : CHART.wide;
  width = width || geo.width;
  height = height || geo.height;
  const m = geo.margin;
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;
  const nPts = lastRound + 2;

  const values = series.reduce((all, s) => all.concat(s), []);
  const { lo, hi, ticks } = niceTicks(Math.min(...values), Math.max(...values));

  const x = (i) => m.left + (nPts <= 1 ? 0 : (i / (nPts - 1)) * plotW);
  const y = (v) => m.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const best = totals.length ? Math.max(...totals) : null;

  let svg = `<svg class='chart${compact ? ' chart-compact' : ''}' viewBox='0 0 ${width} ${height}'`
    + ` width='100%' style='max-width:100%;height:auto;'`
    + ` role='img' data-plot-left='${m.left}' data-plot-right='${m.left + plotW}'>`;

  /* Grid: recessive, except zero. Crossing zero is the thing worth seeing. */
  for (const v of ticks) {
    const yy = y(v).toFixed(1);
    const cls = v === 0 ? 'zero-line' : 'grid';
    svg += `<line class='${cls}' x1='${m.left}' y1='${yy}' x2='${m.left + plotW}' y2='${yy}'/>`;
    svg += `<text class='tick-text' x='${m.left - 8}' y='${(y(v) + 3.5).toFixed(1)}' text-anchor='end'>${v}</text>`;
  }

  /* Round axis: first, last, and every other one between, so it never crowds. */
  for (let i = 0; i < nPts; i++) {
    if (i !== 0 && i !== nPts - 1 && i % 2) continue;
    svg += `<text class='tick-text' x='${x(i).toFixed(1)}' y='${height - (compact ? 12 : 20)}' text-anchor='middle'>${i === 0 ? 'start' : i}</text>`;
  }
  if (!compact) {
    svg += `<text class='axis-label' x='${(m.left + plotW / 2).toFixed(1)}' y='${height - 5}' text-anchor='middle'>round</text>`;
  }

  /* Lines. */
  series.forEach((points, seat) => {
    const d = points
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(' ');
    const leading = best !== null && totals[seat] === best;
    svg += `<path class='line${leading ? ' line-lead' : ''}' d='${d}' stroke='${colorFor(seat)}'/>`;
  });

  /* One marker per line, at its final score, ringed so it reads where lines
   * cross. Never a marker on every point. */
  series.forEach((points, seat) => {
    const last = points.length - 1;
    svg += `<circle class='dot-end' cx='${x(last).toFixed(1)}' cy='${y(points[last]).toFixed(1)}' r='4' fill='${colorFor(seat)}'/>`;
  });

  /* Direct labels, so colour is never the only way to tell who is who. */
  const labels = stackLabels(series.map((points, seat) => ({
    seat, y: y(points[points.length - 1])
  })), geo.labelGap);
  for (const { seat, y: ly } of labels) {
    const name = escapeHtml(names[seat] === undefined ? `P${seat + 1}` : names[seat]);
    /* On the compact chart the total would run off the edge, and the legend
     * directly below the chart already carries every total. */
    const total = compact || totals[seat] === undefined
      ? '' : ` <tspan class='end-total'>${totals[seat]}</tspan>`;
    svg += `<text class='end-label' x='${m.left + plotW + 8}' y='${(ly + 3.5).toFixed(1)}' fill='${colorFor(seat)}'>`
      + `${name}${total}</text>`;
  }

  /* Hover columns: invisible hit targets, one per point, wider than any mark. */
  svg += `<line class='crosshair' x1='0' y1='${m.top}' x2='0' y2='${m.top + plotH}' style='display:none'/>`;
  const colW = nPts > 1 ? plotW / (nPts - 1) : plotW;
  for (let i = 0; i < nPts; i++) {
    const cx = x(i);
    svg += `<rect class='hover-col' data-hover-col='${i}' data-cx='${cx.toFixed(1)}'`
      + ` x='${(cx - colW / 2).toFixed(1)}' y='${m.top}' width='${colW.toFixed(1)}' height='${plotH}'`
      + ` fill='transparent'/>`;
  }

  return svg + '</svg>';
}

/* Legend entries, strongest first. Colour follows the seat so it matches the
 * lines even after sorting. */
export function legendItems({ names, totals }) {
  return names
    .map((name, seat) => ({ name, total: totals[seat], color: colorFor(seat) }))
    .sort((a, b) => b.total - a.total);
}

/* ---------- DOM wrappers ---------- */

/* Crosshair and tooltip.
 *
 * An addition, never the only route to the numbers: the scoreboard table shows
 * every score already, which is what keeps the chart from being hover-only.
 * Pointer and touch both work -- a tap counts as a pointer event. */
export function attachGraphHover({ wrapEl, series, names = [], totals = [] }) {
  const svg = wrapEl.querySelector('svg');
  if (!svg) return;
  const crosshair = svg.querySelector('.crosshair');
  const columns = [...svg.querySelectorAll('[data-hover-col]')];
  if (!crosshair || !columns.length) return;

  let tip = wrapEl.querySelector('.chart-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    wrapEl.appendChild(tip);
  }

  const hide = () => {
    crosshair.style.display = 'none';
    tip.classList.remove('shown');
  };

  const show = (col) => {
    const i = Number(col.dataset.hoverCol);
    const cx = Number(col.dataset.cx);
    crosshair.setAttribute('x1', cx);
    crosshair.setAttribute('x2', cx);
    crosshair.style.display = '';

    const rows = series
      .map((points, seat) => ({ seat, value: points[i] }))
      .sort((a, b) => b.value - a.value)
      .map(({ seat, value }) =>
        `<span class='tip-row'><span class='tip-swatch' style='background:${colorFor(seat)}'></span>`
        + `<span class='tip-name'>${escapeHtml(names[seat] === undefined ? 'P' + (seat + 1) : names[seat])}</span>`
        + `<span class='tip-value'>${value}</span></span>`)
      .join('');

    tip.innerHTML = `<div class='tip-head'>${i === 0 ? 'Start' : 'After round ' + i}</div>${rows}`;
    tip.classList.add('shown');

    /* Keep the tooltip beside the crosshair but inside the plot: the right
     * gutter belongs to the end labels, and covering them defeats the point. */
    const rect = svg.getBoundingClientRect();
    const scale = rect.width / svg.viewBox.baseVal.width;
    const plotLeft = Number(svg.dataset.plotLeft || 0) * scale;
    const plotRight = Number(svg.dataset.plotRight || svg.viewBox.baseVal.width) * scale;
    const px = cx * scale;

    tip.style.right = 'auto';
    tip.style.left = '0px';
    const tipW = tip.offsetWidth;
    const wanted = px + 12 + tipW <= plotRight ? px + 12 : px - 12 - tipW;
    const maxLeft = Math.max(plotLeft, plotRight - tipW);
    tip.style.left = `${Math.round(Math.min(Math.max(wanted, 0), maxLeft))}px`;
  };

  for (const col of columns) {
    col.addEventListener('pointerenter', () => show(col));
    col.addEventListener('pointerdown', () => show(col));
  }
  svg.addEventListener('pointerleave', hide);
  hide();
}

export function renderScoreTable(el, opts) {
  el.innerHTML = scoreTableHtml(opts);
}

export function renderGraph({ wrapEl, legendEl, series, lastRound, names, totals, emptyMessage }) {
  /* The graph is usually rendered while its modal is still hidden, where
   * clientWidth is 0 -- so fall back to the viewport, which is what the CSS
   * breakpoint keys off anyway. */
  const available = wrapEl.clientWidth
    || (typeof window === 'object' ? window.innerWidth : 0)
    || CHART.wide.width;
  const compact = available < COMPACT_BELOW;
  const svg = graphSvg({ series, lastRound, names, totals, compact });
  wrapEl.innerHTML = svg || `<div class='chart-empty'>${escapeHtml(emptyMessage || 'No scores yet.')}</div>`;
  legendEl.innerHTML = '';
  if (!svg) return;
  attachGraphHover({ wrapEl, series, names, totals });
  for (const item of legendItems({ names, totals })) {
    const row = document.createElement('div');
    row.className = 'item';
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = item.color;
    const label = document.createElement('span');
    label.textContent = `${item.name} (${item.total})`;
    row.appendChild(swatch);
    row.appendChild(label);
    legendEl.appendChild(row);
  }
}
