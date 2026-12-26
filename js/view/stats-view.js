/* The Hall of Fame page. Names are typed by players, so everything goes in as
 * text, never as markup. */

import { loadGames } from '../history.js';
import { playerStats, awards } from '../stats.js';

const el = (id) => document.getElementById(id);

function node(tag, text, className) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (className) n.className = className;
  return n;
}

function tile(value, label, note) {
  const t = node('div', undefined, 'tile');
  t.append(node('b', value), node('div', label));
  if (note) t.append(node('span', note));
  return t;
}

const percent = (v) => `${Math.round(v * 100)}%`;
const whole = (v) => String(Math.round(v));
const label = (p) => (p.bot ? `🤖 ${p.name} (${p.bot})` : p.name);
const idOf = (p) => `${p.bot || ''}:${p.name.toLowerCase()}`;

let games = [];
try { games = loadGames(localStorage); } catch (e) { /* storage blocked */ }
let selected = null;

function renderBoard(stats) {
  const table = node('table');
  const head = table.createTHead().insertRow();
  for (const h of ['#', 'Pirate', 'Games', 'Wins', 'Win %', 'Pts / round', 'Bids hit']) {
    head.append(node('th', h));
  }
  const body = table.createTBody();
  stats.forEach((p, i) => {
    const row = body.insertRow();
    row.setAttribute('aria-selected', String(idOf(p) === selected));
    row.onclick = () => { selected = idOf(p); render(); };
    row.append(node('td', ['👑', '🥈', '🥉'][i] || String(i + 1)));
    const name = node('td');
    name.append(node('button', label(p)));
    row.append(name);
    for (const v of [p.games, p.wins, percent(p.winRate), p.perRound.toFixed(1), percent(p.accuracy)]) {
      row.append(node('td', String(v)));
    }
  });
  el('board').replaceChildren(...(stats.length ? [table] : []));
}

function renderPerson(p) {
  el('personCard').classList.toggle('hidden', !p);
  if (!p) return;
  el('personName').textContent = label(p);
  el('person').replaceChildren(
    tile(whole(p.average), 'Average score', `best ${p.best} · worst ${p.worst}`),
    tile(percent(p.accuracy), 'Bids hit', `${p.hits} of ${p.rounds} rounds`),
    tile(`${p.zeroHits}/${p.zeroBids}`, 'Zero bids pulled off'),
    tile(p.averageBid.toFixed(1), 'Average bid',
      p.optimism > 0.05 ? 'asks for more than they get'
        : p.optimism < -0.05 ? 'takes more than they ask' : 'asks for what they get'),
    tile(String(p.streak), 'Longest hit streak'),
    tile(String(p.bonus), 'Bonus points'),
    tile(String(p.bestRound ?? '—'), 'Best round', `worst ${p.worstRound ?? '—'}`),
    tile(p.nemesis || '—', 'Nemesis', p.nemesis ? 'finishes above them most' : 'none yet')
  );
}

function render() {
  const stats = playerStats(games, {
    mode: el('mode').value,
    includeBots: el('includeBots').checked
  });
  renderBoard(stats);
  el('empty').classList.toggle('hidden', stats.length > 0);

  const titles = awards(stats);
  el('titlesCard').classList.toggle('hidden', !titles.length);
  el('titles').replaceChildren(...titles.map((a) =>
    tile(`${a.icon} ${a.title}`, a.names.join(' & '), `${a.about}: ${a.value}`)));

  renderPerson(stats.find((p) => idOf(p) === selected));
}

el('mode').onchange = render;
el('includeBots').onchange = render;
render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./skull_king-sw.js').catch(() => {});
  });
}
