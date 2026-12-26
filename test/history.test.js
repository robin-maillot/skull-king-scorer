import test from 'node:test';
import assert from 'node:assert/strict';
import { startMatch, legalMovesFor, totalsOf } from '../js/engine.js';
import { createRunner } from '../js/runner.js';
import {
  HISTORY_KEY, newLog, logDeal, logAction, replayGame,
  botRecord, scorerRecord, saveGame, loadGames, exportJson,
  archiveBotMatch, archiveScorerGame
} from '../js/history.js';

/* The slice of localStorage the module uses. */
function memory(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); }
  };
}

const config = {
  seats: [
    { name: 'You', isHuman: true },
    { name: 'Anne', tier: 'easy', isHuman: false },
    { name: 'Jack', tier: 'hard', isHuman: false }
  ],
  rounds: 3, bonusOnlyIfHit: true, seaCreatures: true, highSeas: true,
  paceMs: 0, seed: 11
};

/* Play a whole match through the real runner, keeping every state it saved. */
async function playMatch() {
  const start = startMatch({ ...config, seatCount: 3 });
  const log = newLog();
  const states = [];
  const agent = (seat) => ({
    decide: async (view, hand) => {
      if (view.phase === 'bidding') return { type: 'BID', seat, bid: 1 };
      const legal = legalMovesFor({ hands: { [seat]: hand }, trick: view.trick }, seat);
      return { type: 'PLAY', seat, cardId: legal[0].id, tigressAs: 'escape' };
    }
  });
  const runner = createRunner({
    agents: [agent(0), agent(1), agent(2)],
    onAction: (a) => logAction(log, a),
    save: (s) => { logDeal(log, s); states.push(s); }
  });
  const final = await runner.run(start);
  return { final, log, states };
}

const record = (over) => botRecord({
  id: 'g1', at: '2026-12-26T10:00:00.000Z', config, completed: true, ...over
});

test('a bot match replays every state it went through, after a JSON round trip', async () => {
  const { final, log, states } = await playMatch();
  const saved = JSON.parse(JSON.stringify(record({ state: final, log })));
  assert.deepEqual(
    JSON.parse(JSON.stringify(replayGame(saved))),
    JSON.parse(JSON.stringify(states)));
});

test('a replay uses the recorded deal, not a re-deal from the seed', async () => {
  const { final, log } = await playMatch();
  const saved = record({ state: final, log });
  saved.seed = 999;                       /* stands in for changed deck code */
  const replay = replayGame(saved);
  assert.deepEqual(replay.at(-1).history, final.history);
});

test('a bot record carries what stats need', async () => {
  const { final, log } = await playMatch();
  const r = record({ state: final, log });
  assert.equal(r.mode, 'bots');
  assert.equal(r.completed, true);
  assert.equal(r.seed, 11);
  assert.deepEqual(r.players.map((p) => p.name), ['You', 'Anne', 'Jack']);
  assert.equal(r.players[2].tier, 'hard');
  assert.equal(r.options.highSeas, true);
  assert.deepEqual(r.totals, totalsOf(final));
  assert.equal(r.rounds.length, 3);
});

test('a match with no log keeps its results but offers no replay', async () => {
  const { final } = await playMatch();
  const r = record({ state: final, log: null });
  assert.equal(r.replay, null);
  assert.equal(replayGame(r), null);
});

test('a log that missed the start of the match is not kept as a replay', async () => {
  const { final } = await playMatch();
  const late = newLog();
  late.deals[2] = [['pirate-1']];
  assert.equal(record({ state: final, log: late }).replay, null);
});

test('a scorer record scores each entered cell, wager included', () => {
  const r = scorerRecord({
    id: 's1', at: '2026-12-26T10:00:00.000Z', completed: false,
    game: {
      players: [{ name: 'Ann' }, { name: 'Bo' }],
      numRounds: 2, bonusOnlyIfHit: true, piratePowers: true,
      rounds: [
        [{ bid: 1, won: 1, bonus: 10, wager: 20, entered: true },
         { bid: 0, won: 1, bonus: 0, wager: 0, entered: true }],
        [{ bid: 0, won: 0, bonus: 0, wager: 0, entered: false },
         { bid: 0, won: 0, bonus: 0, wager: 0, entered: false }]
      ]
    }
  });
  assert.equal(r.mode, 'scorer');
  assert.deepEqual(r.totals, [50, -10]);
  assert.equal(r.rounds.length, 1, 'unplayed rounds are left out');
  assert.equal(r.rounds[0][0].score, 50);
});

test('games accumulate, and saving the same id again replaces it', () => {
  const store = memory();
  assert.equal(saveGame(store, { id: 'a', v: 1 }), true);
  saveGame(store, { id: 'b', v: 1 });
  saveGame(store, { id: 'a', v: 2 });
  assert.deepEqual(loadGames(store), [{ id: 'a', v: 2 }, { id: 'b', v: 1 }]);
});

test('unreadable history is left alone rather than overwritten', () => {
  const store = memory({ [HISTORY_KEY]: '{oops' });
  assert.equal(saveGame(store, { id: 'a' }), false);
  assert.equal(store.data[HISTORY_KEY], '{oops');
  assert.deepEqual(loadGames(store), []);
  assert.equal(exportJson(store), '{oops', 'the export still hands it over');
});

test('a full store reports failure', () => {
  const store = memory();
  store.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(saveGame(store, { id: 'a' }), false);
});

test('the export is a versioned JSON document of every game', () => {
  const store = memory();
  saveGame(store, { id: 'a' });
  assert.deepEqual(JSON.parse(exportJson(store)), { version: 1, games: [{ id: 'a' }] });
});

const scorerGame = (over) => ({
  players: [{ name: 'Ann' }, { name: 'Bo' }],
  numRounds: 1, bonusOnlyIfHit: true,
  rounds: [[{ bid: 1, won: 1, bonus: 0, entered: true },
            { bid: 0, won: 0, bonus: 0, entered: true }]],
  ...over
});

test('archiving a scorer game twice keeps one record, updated', () => {
  const store = memory();
  const game = scorerGame();
  assert.equal(archiveScorerGame(store, game), true);
  game.finished = true;
  archiveScorerGame(store, game);
  const games = loadGames(store);
  assert.equal(games.length, 1);
  assert.equal(games[0].completed, true);
  assert.equal(games[0].id, game.id);
});

test('a scorer game with nothing entered, or sent from the bots, is not archived', () => {
  const store = memory();
  const blank = scorerGame({ rounds: [[{ entered: false }, { entered: false }]] });
  assert.equal(archiveScorerGame(store, blank), true);
  assert.equal(archiveScorerGame(store, scorerGame({ fromBots: true })), true);
  assert.deepEqual(loadGames(store), []);
});

test('a bot match is archived once a round has been played', async () => {
  const store = memory();
  const { final, log } = await playMatch();
  const unplayed = startMatch({ ...config, seatCount: 3 });
  assert.equal(archiveBotMatch(store, { id: 'x', config, state: unplayed, log: newLog() }), true);
  assert.deepEqual(loadGames(store), []);

  archiveBotMatch(store, { id: 'y', config, state: final, log });
  assert.equal(loadGames(store)[0].completed, true);
});
