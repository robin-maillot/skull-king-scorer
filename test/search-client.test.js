import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearchClient } from '../js/search-client.js';
import { num, viewFor } from './helpers.js';
import { card } from '../js/deck.js';

/* A stand-in for a Web Worker: records what it was sent and lets the test
 * decide what comes back. */
function fakeWorker({ reply, fail } = {}) {
  const w = {
    sent: [],
    terminated: false,
    onmessage: null,
    onerror: null,
    postMessage(msg) {
      w.sent.push(msg);
      if (fail) { setTimeout(() => w.onerror(new Error('worker died')), 0); return; }
      if (reply === 'never') return;
      setTimeout(() => w.onmessage({ data: reply(msg) }), 0);
    },
    terminate() { w.terminated = true; }
  };
  return w;
}

const request = () => ({
  view: viewFor({ seatCount: 2, round: 2, toAct: 0, handSizes: [2, 2] }),
  hand: [num('green', 9), card('escape')],
  seat: 0
});

test('a successful reply resolves with the worker result', async () => {
  const worker = fakeWorker({
    reply: (msg) => ({ id: msg.id, ok: true, result: { cardId: 'green-9' } })
  });
  const client = createSearchClient({ makeWorker: () => worker });
  const play = await client.play(request());
  assert.deepEqual(play, { cardId: 'green-9' });
  assert.equal(worker.sent.length, 1);
  assert.equal(worker.sent[0].kind, 'play');
  assert.ok(worker.sent[0].payload.rollouts > 0);
  assert.ok(Number.isInteger(worker.sent[0].payload.seed), 'a seed is sent for reproducibility');
});

test('a bid request is routed as a bid', async () => {
  const worker = fakeWorker({ reply: (msg) => ({ id: msg.id, ok: true, result: 2 }) });
  const client = createSearchClient({ makeWorker: () => worker });
  assert.equal(await client.bid(request()), 2);
  assert.equal(worker.sent[0].kind, 'bid');
});

test('an error reply resolves to null so the caller falls back', async () => {
  const worker = fakeWorker({
    reply: (msg) => ({ id: msg.id, ok: false, error: 'search exploded' })
  });
  const client = createSearchClient({ makeWorker: () => worker });
  assert.equal(await client.play(request()), null);
});

test('a worker that never answers times out to null', async () => {
  const client = createSearchClient({
    makeWorker: () => fakeWorker({ reply: 'never' }), timeoutMs: 20
  });
  assert.equal(await client.play(request()), null);
});

test('a worker that cannot be created degrades quietly', async () => {
  let attempts = 0;
  const client = createSearchClient({
    makeWorker: () => { attempts++; throw new Error('Worker is not defined'); }
  });
  assert.equal(await client.play(request()), null);
  assert.equal(await client.play(request()), null);
  assert.equal(attempts, 1, 'a broken worker is not retried on every turn');
});

test('a worker that dies resolves everything in flight to null', async () => {
  const client = createSearchClient({ makeWorker: () => fakeWorker({ fail: true }) });
  const results = await Promise.all([client.play(request()), client.play(request())]);
  assert.deepEqual(results, [null, null]);
});

test('concurrent requests are matched to their own replies', async () => {
  const worker = fakeWorker({
    reply: (msg) => ({ id: msg.id, ok: true, result: { cardId: `card-${msg.id}` } })
  });
  const client = createSearchClient({ makeWorker: () => worker });
  const [a, b, c] = await Promise.all([
    client.play(request()), client.play(request()), client.play(request())
  ]);
  const ids = [a.cardId, b.cardId, c.cardId];
  assert.equal(new Set(ids).size, 3, `each reply went to its own caller: ${ids.join()}`);
});

test('a stale reply after a timeout is ignored rather than crashing', async () => {
  let deliver = null;
  const worker = fakeWorker({ reply: 'never' });
  worker.postMessage = (msg) => {
    worker.sent.push(msg);
    deliver = () => worker.onmessage({ data: { id: msg.id, ok: true, result: 'late' } });
  };
  const client = createSearchClient({ makeWorker: () => worker, timeoutMs: 10 });
  assert.equal(await client.play(request()), null);
  deliver();   // must not throw
});

test('disposing terminates the worker', () => {
  const worker = fakeWorker({ reply: (msg) => ({ id: msg.id, ok: true, result: 1 }) });
  const client = createSearchClient({ makeWorker: () => worker });
  client.bid(request());
  client.dispose();
  assert.equal(worker.terminated, true);
});
