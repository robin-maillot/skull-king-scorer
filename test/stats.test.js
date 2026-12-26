import test from 'node:test';
import assert from 'node:assert/strict';
import { playerStats, awards } from '../js/stats.js';

const cell = (bid, won, score, bonus = 0) => ({ bid, won, bonus, score });

const game = (names, rounds, over = {}) => ({
  mode: 'scorer', completed: true,
  players: names.map((name) => ({ name })),
  options: { bonusOnlyIfHit: true },
  rounds,
  totals: names.map((_, p) => rounds.reduce((n, row) => n + (row[p] ? row[p].score : 0), 0)),
  ...over
});

const two = game(['Ann', 'Bo'], [
  [cell(1, 1, 30, 10), cell(0, 1, -10)],
  [cell(0, 0, 20), cell(2, 1, -10, 20)]
]);

const byName = (list, name) => list.find((p) => p.name === name);

test('per player totals, accuracy and zero bids', () => {
  const ann = byName(playerStats([two]), 'Ann');
  assert.equal(ann.games, 1);
  assert.equal(ann.wins, 1);
  assert.equal(ann.winRate, 1);
  assert.equal(ann.average, 50);
  assert.equal(ann.best, 50);
  assert.equal(ann.perRound, 25);
  assert.equal(ann.accuracy, 1);
  assert.deepEqual([ann.zeroHits, ann.zeroBids], [1, 1]);
  assert.equal(ann.streak, 2);
  assert.equal(ann.bestRound, 30);
  assert.equal(ann.bonus, 10);
});

test('a bonus forfeited by a missed bid is not counted', () => {
  assert.equal(byName(playerStats([two]), 'Bo').bonus, 0);
});

test('names are one person whatever the case, shown as last written', () => {
  const later = game(['ann ', 'Bo'], [[cell(0, 0, 10), cell(0, 0, 10)]]);
  const stats = playerStats([two, later]);
  assert.equal(stats.length, 2);
  assert.equal(byName(stats, 'ann').games, 2);
  assert.equal(byName(stats, 'ann').wins, 2, 'a tie for first is a win for both');
});

test('ranked by wins, then win rate, then points per round', () => {
  assert.deepEqual(playerStats([two]).map((p) => p.name), ['Ann', 'Bo']);
});

test('unfinished games are left out', () => {
  assert.deepEqual(playerStats([{ ...two, completed: false }]), []);
});

test('bots are kept apart by difficulty and can be hidden, as can a mode', () => {
  const bots = game(['You', 'Jack'], [[cell(0, 0, 10), cell(0, 1, -10)]], {
    mode: 'bots',
    players: [{ name: 'You', isHuman: true }, { name: 'Jack', isHuman: false, tier: 'hard' }]
  });
  const all = playerStats([two, bots]);
  assert.equal(byName(all, 'Jack').bot, 'hard');
  assert.equal(playerStats([two, bots], { includeBots: false }).some((p) => p.bot), false);
  assert.equal(playerStats([two, bots], { mode: 'scorer' }).length, 2);
});

test('the nemesis is whoever most often finishes above you', () => {
  assert.equal(byName(playerStats([two, two]), 'Bo').nemesis, 'Ann');
  assert.equal(byName(playerStats([two, two]), 'Ann').nemesis, null);
});

test('titles go to the leader, and only when there is something to lead', () => {
  const titles = awards(playerStats([two]));
  const holder = (id) => titles.find((a) => a.id === id)?.names;
  assert.deepEqual(holder('treasure'), ['Ann']);
  assert.deepEqual(holder('plank'), ['Bo']);
  assert.equal(holder('sharpshooter'), undefined, 'two rounds prove nothing');
  assert.deepEqual(awards([]), []);
});
