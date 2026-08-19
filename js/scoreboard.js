/* Scoreboard table and cumulative score graph, shared by the scorer and the
 * simulator so the two cannot drift apart.
 *
 * The builders are pure string functions -- testable in Node, with no DOM --
 * and the two render* helpers are thin wrappers that set innerHTML.
 *
 * Callers supply numbers, not game state: `scoreAt(round, seat)` returns the
 * score for a played round or null for one not yet played.
 */

export const PALETTE = [
  '#f5c542', '#3fcf8e', '#e8553b', '#5aa9e6', '#c77dff',
  '#ff9f1c', '#2ec4b6', '#ff5d8f', '#9bf6ff', '#bdb2ff'
];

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

  let html = "<thead><tr><th class='player-col'>Round</th>";
  for (const name of names) html += `<th>${escapeHtml(name)}</th>`;
  html += '</tr></thead><tbody>';

  for (let r = 0; r < rounds; r++) {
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

  html += "<tr class='totals-row'><td class='player-col lbl'>Total</td>";
  for (let seat = 0; seat < names.length; seat++) {
    const leader = totals[seat] === best && best !== 0;
    html += `<td class='${leader ? 'pos-1' : ''}'>${totals[seat]}</td>`;
  }
  html += '</tr></tbody>';
  return html;
}

/* An SVG line chart of the cumulative series. Returns '' when there is
 * nothing to draw. */
export function graphSvg({ series, lastRound, width = 700, height = 380 }) {
  if (lastRound < 0) return '';

  const m = { top: 20, right: 24, bottom: 34, left: 44 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;
  const nPts = lastRound + 2;

  const values = series.reduce((all, s) => all.concat(s), []);
  let minV = Math.min(...values);
  let maxV = Math.max(...values);
  if (minV === maxV) { maxV += 1; minV -= 1; }
  const pad = (maxV - minV) * 0.1 || 1;
  minV -= pad;
  maxV += pad;

  const x = (i) => m.left + (nPts <= 1 ? 0 : (i / (nPts - 1)) * plotW);
  const y = (v) => m.top + plotH - ((v - minV) / (maxV - minV)) * plotH;

  let svg = `<svg viewBox='0 0 ${width} ${height}' width='100%' style='max-width:100%;height:auto;'>`;

  const yTicks = 5;
  for (let t = 0; t <= yTicks; t++) {
    const v = minV + (t / yTicks) * (maxV - minV);
    const yy = y(v).toFixed(1);
    svg += `<line class='grid' x1='${m.left}' y1='${yy}' x2='${width - m.right}' y2='${yy}'/>`;
    svg += `<text class='axis-text' x='${m.left - 8}' y='${(y(v) + 4).toFixed(1)}' text-anchor='end'>${Math.round(v)}</text>`;
  }

  if (minV < 0 && maxV > 0) {
    const y0 = y(0).toFixed(1);
    svg += `<line class='zero-line' x1='${m.left}' y1='${y0}' x2='${width - m.right}' y2='${y0}'/>`;
  }

  for (let i = 0; i < nPts; i++) {
    svg += `<text class='axis-text' x='${x(i).toFixed(1)}' y='${height - 12}' text-anchor='middle'>${i === 0 ? '0' : 'R' + i}</text>`;
  }

  series.forEach((points, seat) => {
    const col = colorFor(seat);
    const d = points
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(' ');
    svg += `<path class='line' d='${d}' stroke='${col}'/>`;
    points.forEach((v, i) => {
      svg += `<circle class='dot' cx='${x(i).toFixed(1)}' cy='${y(v).toFixed(1)}' r='3.5' fill='${col}'/>`;
    });
  });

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

export function renderScoreTable(el, opts) {
  el.innerHTML = scoreTableHtml(opts);
}

export function renderGraph({ wrapEl, legendEl, series, lastRound, names, totals, emptyMessage }) {
  const svg = graphSvg({ series, lastRound });
  wrapEl.innerHTML = svg || `<div class='chart-empty'>${escapeHtml(emptyMessage || 'No scores yet.')}</div>`;
  legendEl.innerHTML = '';
  if (!svg) return;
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
