import test from 'node:test';
import assert from 'node:assert/strict';
import { startMatch, legalMovesFor } from '../js/engine.js';
import { makeRng } from '../js/rng.js';
import { chooseBid, choosePlay } from '../js/bots.js';
import { createRunner, makeHumanAgent } from '../js/runner.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

/* A synchronous bot wrapped as an agent. */
const botAgent = (seat, tier = 'medium') => ({
  decide: async (view, hand) => {
    if (view.phase === 'bidding') {
      return {
        type: 'BID', seat,
        bid: chooseBid({ round: view.round, seatCount: view.seatCount, hand, tier })
      };
    }
    const rng = makeRng(seat + hand.length);
    return { type: 'PLAY', seat, ...choosePlay({ view, hand, seat, tier, rng }) };
  }
});

const match = (over = {}) =>
  startMatch({ seed: 5, seatCount: 3, rounds: 2, bonusOnlyIfHit: true, ...over });

test('a bot-only table plays a whole match to the end', async () => {
  const runner = createRunner({
    agents: [botAgent(0), botAgent(1), botAgent(2)]
  });
  const final = await runner.run(match());
  assert.equal(final.phase, 'matchEnd');
  assert.equal(final.done, true);
  assert.equal(final.history.length, 2);
});

test('every applied action is reported and saved', async () => {
  const updates = [];
  const saves = [];
  const runner = createRunner({
    agents: [botAgent(0), botAgent(1), botAgent(2)],
    onUpdate: (s) => updates.push(s.phase),
    save: (s) => saves.push(s.phase)
  });
  await runner.run(match({ rounds: 1 }));
  assert.ok(updates.length >= 4, `got ${updates.length} updates`);
  assert.equal(saves.length, updates.length, 'saved as often as reported');
  assert.equal(updates[updates.length - 1], 'matchEnd');
});

test('the loop waits for a human agent and resumes when they submit', async () => {
  const human = makeHumanAgent();
  const runner = createRunner({
    agents: [human, botAgent(1), botAgent(2)]
  });
  const initial = match({ rounds: 1 });
  const finished = runner.run(initial);

  await flush();
  assert.ok(human.pending(), 'waiting on the human');
  assert.equal(runner.current().phase, 'bidding');
  assert.equal(runner.current().toAct, 0);

  human.submit({ type: 'BID', seat: 0, bid: 0 });
  await flush();
  assert.ok(!human.pending() || runner.current().phase === 'playing');

  /* Now the human has to play their single card. */
  while (!runner.current().done) {
    await flush();
    if (human.pending()) {
      const state = runner.current();
      const legal = legalMovesFor(state, 0);
      human.submit({ type: 'PLAY', seat: 0, cardId: legal[0].id, tigressAs: 'pirate' });
    }
  }
  const final = await finished;
  assert.equal(final.phase, 'matchEnd');
});

test('a human submission for the wrong turn is refused', async () => {
  const human = makeHumanAgent();
  assert.equal(human.pending(), false);
  assert.equal(human.submit({ type: 'BID', seat: 0, bid: 0 }), false,
    'nothing is waiting, so the submission is dropped');
});

test('an agent that throws does not stall the match', async () => {
  const errors = [];
  const runner = createRunner({
    agents: [
      { decide: async () => { throw new Error('bot exploded'); } },
      botAgent(1), botAgent(2)
    ],
    onError: (e) => errors.push(e.message)
  });
  const final = await runner.run(match({ rounds: 1 }));
  assert.equal(final.phase, 'matchEnd');
  assert.ok(errors.some((m) => /exploded/.test(m)), `errors: ${errors.join(' | ')}`);
});

test('an illegal action is replaced by a legal fallback', async () => {
  const errors = [];
  const runner = createRunner({
    agents: [
      { decide: async (view) => (view.phase === 'bidding'
        ? { type: 'BID', seat: 0, bid: 99 }
        : { type: 'PLAY', seat: 0, cardId: 'no-such-card' }) },
      botAgent(1), botAgent(2)
    ],
    onError: (e) => errors.push(e.message)
  });
  const final = await runner.run(match({ rounds: 1 }));
  assert.equal(final.phase, 'matchEnd');
  assert.equal(final.history[0][0].bid, 0, 'the out-of-range bid became 0');
  assert.ok(errors.length >= 2, `expected the rejections to be reported: ${errors.join(' | ')}`);
});

test('bot turns are paced but human turns are not', async () => {
  const slept = [];
  const human = makeHumanAgent();
  const runner = createRunner({
    agents: [human, botAgent(1), botAgent(2)],
    paceMs: 250,
    sleep: (ms) => { slept.push(ms); return Promise.resolve(); }
  });
  const finished = runner.run(match({ rounds: 1 }));
  while (!runner.current().done) {
    await flush();
    if (human.pending()) {
      const state = runner.current();
      human.submit(state.phase === 'bidding'
        ? { type: 'BID', seat: 0, bid: 0 }
        : { type: 'PLAY', seat: 0, cardId: legalMovesFor(state, 0)[0].id, tigressAs: 'pirate' });
    }
  }
  await finished;
  assert.ok(slept.length > 0, 'bots were paced');
  assert.ok(slept.every((ms) => ms === 250));
  /* Three seats bid and three play; only the two bots pause each time. */
  assert.equal(slept.length, 4);
});

test('the round-end hook is awaited before the next round is dealt', async () => {
  const seen = [];
  const runner = createRunner({
    agents: [botAgent(0), botAgent(1), botAgent(2)],
    onRoundEnd: async (s) => { seen.push(s.round); }
  });
  await runner.run(match({ rounds: 3 }));
  assert.deepEqual(seen, [1, 2, 3]);
});

test('stopping the runner ends the loop early', async () => {
  const stopper = createRunner({
    agents: [botAgent(0), botAgent(1), botAgent(2)],
    onUpdate: (s) => { if (s.bids.filter((b) => b !== null).length === 2) stopper.stop(); }
  });
  const final = await stopper.run(match({ rounds: 2 }));
  assert.equal(final.done, false);
  assert.equal(final.phase, 'bidding');
  assert.ok(final.bids.filter((b) => b !== null).length >= 2);
});

test('a human agent announces when it starts waiting for input', async () => {
  const waits = [];
  const human = makeHumanAgent({ onWait: () => waits.push(true) });
  const runner = createRunner({ agents: [human, botAgent(1), botAgent(2)] });
  const finished = runner.run(match({ rounds: 1 }));

  await flush();
  assert.equal(waits.length, 1, 'the UI is told to show its bid controls');

  human.submit({ type: 'BID', seat: 0, bid: 0 });
  while (!runner.current().done) {
    await flush();
    if (human.pending()) {
      const state = runner.current();
      human.submit({ type: 'PLAY', seat: 0, cardId: legalMovesFor(state, 0)[0].id, tigressAs: 'pirate' });
    }
  }
  await finished;
  assert.equal(waits.length, 2, 'once to bid, once to play');
});

test('a human agent without an onWait hook still works', async () => {
  const human = makeHumanAgent();
  const runner = createRunner({ agents: [human, botAgent(1), botAgent(2)] });
  const finished = runner.run(match({ rounds: 1 }));
  while (!runner.current().done) {
    await flush();
    if (human.pending()) {
      const state = runner.current();
      human.submit(state.phase === 'bidding'
        ? { type: 'BID', seat: 0, bid: 0 }
        : { type: 'PLAY', seat: 0, cardId: legalMovesFor(state, 0)[0].id, tigressAs: 'pirate' });
    }
  }
  assert.equal((await finished).phase, 'matchEnd');
});
