/* Every game played, kept for stats. DOM-free; storage is handed in.
 *
 * A record holds the results (players, options, per-round cells, totals), which
 * is all most stats need. A bot match also holds a replay: the hands dealt each
 * round plus every bid and card play, from which the engine rebuilds every state
 * the match went through. That is a few KB a game, where storing the states
 * themselves would fill localStorage within a handful of games.
 *
 * The deals are stored as well as the seed, so a later change to the deck or the
 * shuffle cannot rewrite what was dealt. A change to how tricks resolve or score
 * would still show in a replay; `replay.engine` records what played it, and the
 * results beside it are what actually happened.
 */

import { buildDeck } from './deck.js';
import { STATE_VERSION, startMatch, applyAction, advanceRound, totalsOf } from './engine.js';
import { roundScore } from './scoring.js';

export const HISTORY_KEY = 'skullKingHistory';
const HISTORY_VERSION = 1;

/* ---------- logging a bot match as it is played ---------- */

export function newLog() {
  return { deals: [], actions: [] };
}

/* Safe to call with any state: it only records a round while nobody has played
 * a card from it. */
export function logDeal(log, state) {
  if (state.phase !== 'bidding') return;
  log.deals[state.round - 1] = state.hands.map((hand) => hand.map((c) => c.id));
}

export function logAction(log, action) {
  log.actions.push({ ...action });
}

/* Every state of a recorded bot match, in order, or null without a replay. */
export function replayGame(record) {
  if (!record.replay) return null;
  const { deals, actions } = record.replay;
  const cards = new Map(buildDeck(record.options).map((c) => [c.id, c]));
  const dealt = (state) => ({
    ...state,
    hands: deals[state.round - 1].map((ids) => ids.map((id) => cards.get(id)))
  });

  let state = dealt(startMatch({
    ...record.options,
    seed: record.seed,
    seatCount: record.players.length
  }));
  const states = [state];
  const nextRound = () => {
    const next = advanceRound(state);
    state = next.done ? next : dealt(next);
    states.push(state);
  };

  for (const action of actions) {
    if (state.phase === 'roundEnd') nextRound();
    state = applyAction(state, action);
    states.push(state);
  }
  if (record.completed && state.phase === 'roundEnd') nextRound();
  return states;
}

/* ---------- records ---------- */

export function newGameId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function botRecord({ id, at, config, state, log, completed }) {
  /* A match resumed from a save made before history existed has no beginning
   * to replay from. */
  const whole = !!log && log.deals.length === state.round
    && Array.from(log.deals).every(Boolean);
  return {
    id, at, completed,
    mode: 'bots',
    players: config.seats.map((s) => ({ name: s.name, isHuman: !!s.isHuman, tier: s.tier })),
    options: {
      rounds: config.rounds,
      bonusOnlyIfHit: config.bonusOnlyIfHit,
      seaCreatures: !!config.seaCreatures,
      highSeas: !!config.highSeas
    },
    seed: config.seed,
    rounds: state.history.map((row) => row.map((cell) => ({ ...cell }))),
    totals: totalsOf(state),
    replay: whole ? { engine: STATE_VERSION, deals: log.deals, actions: log.actions } : null
  };
}

/* `game` is the scorer page's own state. */
export function scorerRecord({ id, at, game, completed }) {
  const { players, numRounds, bonusOnlyIfHit, piratePowers } = game;
  const rounds = game.rounds
    .map((row, r) => players.map((_, p) => {
      const cell = row[p];
      if (!cell || !cell.entered) return null;
      const bid = +cell.bid || 0;
      const won = +cell.won || 0;
      const bonus = +cell.bonus || 0;
      const wager = piratePowers ? +cell.wager || 0 : 0;
      const score = roundScore(r + 1, bid, won, bonus, bonusOnlyIfHit, wager);
      return { bid, won, bonus, wager, score };
    }))
    .filter((row) => row.some(Boolean));
  return {
    id, at, completed,
    mode: 'scorer',
    players: players.map((p) => ({ name: p.name })),
    options: { rounds: numRounds, bonusOnlyIfHit: !!bonusOnlyIfHit, piratePowers: !!piratePowers },
    rounds,
    totals: players.map((_, p) =>
      rounds.reduce((sum, row) => sum + (row[p] ? row[p].score : 0), 0))
  };
}

/* ---------- storage ---------- */

/* null when there is something stored that cannot be read. */
function read(storage) {
  try {
    const raw = storage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const games = JSON.parse(raw).games;
    return Array.isArray(games) ? games : null;
  } catch (e) {
    return null;
  }
}

const wrap = (games) => JSON.stringify({ version: HISTORY_VERSION, games });

export function loadGames(storage) {
  return read(storage) || [];
}

/* Add a game, or replace the one with the same id. False means it was not
 * stored; existing history is never discarded to make room. */
export function saveGame(storage, record) {
  const games = read(storage);
  if (!games) return false;
  const i = games.findIndex((g) => g.id === record.id);
  if (i === -1) games.push(record);
  else games[i] = record;
  try {
    storage.setItem(HISTORY_KEY, wrap(games));
    return true;
  } catch (e) {
    return false;
  }
}

/* Unreadable history is exported as it is, so it can still be rescued. */
export function exportJson(storage) {
  const games = read(storage);
  return games ? wrap(games) : storage.getItem(HISTORY_KEY);
}

/* ---------- archiving from the pages ---------- */

/* Both return false only when a game worth keeping could not be stored. */

export function archiveBotMatch(storage, { id, config, state, log }) {
  if (!state.history.length) return true;
  return saveGame(storage, botRecord({
    id: id || newGameId(), at: new Date().toISOString(),
    config, state, log, completed: state.done
  }));
}

/* Gives the game an id if it has none, so archiving it again updates the same
 * record. A game sent over from the bots is already in the history. */
export function archiveScorerGame(storage, game) {
  if (game.fromBots || !game.rounds) return true;
  game.id = game.id || newGameId();
  const record = scorerRecord({
    id: game.id, at: new Date().toISOString(), game, completed: !!game.finished
  });
  return record.rounds.length ? saveGame(storage, record) : true;
}
