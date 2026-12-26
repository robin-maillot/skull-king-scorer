import test from 'node:test';
import assert from 'node:assert/strict';
import { saveGame } from '../js/history.js';
import { pendingGames, pushPending } from '../js/sync.js';
import { SHEET_URL } from '../js/config.js';

const URL_A = 'https://script.google.com/macros/s/AAA/exec';
const URL_B = 'https://script.google.com/macros/s/BBB/exec';

function memory() {
  const data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); }
  };
}

/* A sheet that accepts everything, and remembers what it was sent. */
function sheet() {
  const calls = [];
  const fetch = async (url, init) => {
    const { games } = JSON.parse(init.body);
    calls.push({ url, init, ids: games.map((g) => g.id) });
    return { ok: true, json: async () => ({ ok: true, saved: games.map((g) => g.id) }) };
  };
  return { calls, fetch };
}

function storeWith(...ids) {
  const store = memory();
  for (const id of ids) saveGame(store, { id, at: '1' });
  return store;
}

test('the built-in URL is empty or an Apps Script web app', () => {
  assert.match(SHEET_URL, /^$|^https:\/\/script\.google\.com\/.+\/exec$/);
});

test('nothing is sent while the site has no sheet', async () => {
  const s = sheet();
  const store = storeWith('a');
  assert.equal((await pushPending({ storage: store, fetch: s.fetch, url: '' })).pushed, 0);
  assert.equal(s.calls.length, 0);
  assert.equal(pendingGames(store, '').length, 0);
});

test('a push sends each game once, and again after it changes', async () => {
  const store = storeWith('a', 'b');
  const s = sheet();
  assert.equal((await pushPending({ storage: store, fetch: s.fetch, url: URL_A })).pushed, 2);
  assert.equal(pendingGames(store, URL_A).length, 0);
  await pushPending({ storage: store, fetch: s.fetch, url: URL_A });
  assert.equal(s.calls.length, 1);

  saveGame(store, { id: 'a', at: '2' });
  await pushPending({ storage: store, fetch: s.fetch, url: URL_A });
  assert.deepEqual(s.calls[1].ids, ['a']);
  /* text/plain keeps the browser from preflighting, which Apps Script cannot answer */
  assert.match(s.calls[0].init.headers['Content-Type'], /^text\/plain/);
});

test('offline, or refused, games stay pending and the reason is reported', async () => {
  const store = storeWith('a');
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  assert.match((await pushPending({ storage: store, fetch: offline, url: URL_A })).error, /reach/);
  const refused = async () => ({ ok: true, json: async () => ({ ok: false, error: 'boom' }) });
  assert.match((await pushPending({ storage: store, fetch: refused, url: URL_A })).error, /boom/);
  const signIn = async () => ({ ok: true, json: async () => { throw new SyntaxError('<'); } });
  assert.ok((await pushPending({ storage: store, fetch: signIn, url: URL_A })).error);
  assert.equal(pendingGames(store, URL_A).length, 1);
});

test('a long backlog goes in batches', async () => {
  const store = storeWith(...Array.from({ length: 45 }, (_, i) => `g${i}`));
  const s = sheet();
  assert.equal((await pushPending({ storage: store, fetch: s.fetch, url: URL_A })).pushed, 45);
  assert.deepEqual(s.calls.map((c) => c.ids.length), [20, 20, 5]);
});

test('moving to a different sheet makes every game pending again', async () => {
  const store = storeWith('a');
  await pushPending({ storage: store, fetch: sheet().fetch, url: URL_A });
  assert.equal(pendingGames(store, URL_B).length, 1);
});
