import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/* Just enough of Google's runtime to run the script. Like Sheets, it drops the
 * leading apostrophe that marks a value as plain text. */
function load() {
  const tabs = {};
  const opened = [];
  const tab = () => {
    const rows = [];
    return {
      rows,
      appendRow: (row) => rows.push(row.map((v) => {
        if (typeof v !== 'string') return v;
        assert.equal(v[0], "'", `unescaped text reached the sheet: ${v.slice(0, 30)}`);
        return v.slice(1);
      })),
      getLastRow: () => rows.length,
      getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()) }),
      deleteRow: (n) => rows.splice(n - 1, 1)
    };
  };
  const context = {
    SpreadsheetApp: {
      openById: (id) => {
        opened.push(id);
        return {
          getSheetByName: (n) => tabs[n] || null,
          insertSheet: (n) => (tabs[n] = tab())
        };
      }
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ setMimeType: () => text })
    }
  };
  vm.runInNewContext(readFileSync('apps-script/Code.gs', 'utf8'), context);
  const post = (games) =>
    JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ games }) } }));
  return { tabs, opened, post };
}

const game = (over) => ({
  id: 'a-1', at: '2026-12-26T10:00:00.000Z', mode: 'scorer', completed: true,
  players: [{ name: '=HYPERLINK("x")' }, { name: 'Bo' }],
  options: { rounds: 1 },
  rounds: [[{ bid: 1, won: 1, bonus: 0, wager: 0, score: 20 },
            { bid: 0, won: 0, bonus: 0, wager: 0, score: 10 }]],
  totals: [20, 10],
  ...over
});

test('a game becomes one row, plus a row per player per round', () => {
  const { tabs, post } = load();
  assert.deepEqual(post([game()]), { ok: true, saved: ['a-1'] });
  assert.equal(tabs.Games.rows.length, 2);
  assert.equal(tabs.Rounds.rows.length, 3);
  assert.equal(tabs.Games.rows[1][6], '=HYPERLINK("x")', 'winner, kept as text');
});

test('games go to the named sheet, however the script was created', () => {
  const { opened, post } = load();
  post([game()]);
  assert.deepEqual(opened, ['1_j2aOCIzcS7zsUt1tWQJ2pZ_1IqsUYYYEaNYyY8nfII']);
});

test('pushing a game again replaces its rows', () => {
  const { tabs, post } = load();
  post([game(), game({ id: 'b-2' })]);
  post([game({ totals: [99, 10] })]);
  assert.equal(tabs.Games.rows.length, 3);
  assert.equal(tabs.Rounds.rows.length, 5);
});

test('a large record is split across cells and rebuilds exactly', () => {
  const { tabs, post } = load();
  const big = game({ replay: { actions: Array(5000).fill({ type: 'BID', seat: 0, bid: -1 }) } });
  post([big]);
  const cells = tabs.Games.rows[1].slice(9);
  assert.ok(cells.length > 1);
  assert.ok(cells.every((c) => c.length <= 50000));
  assert.deepEqual(JSON.parse(cells.join('')), big);
});

test('a bad request answers with an error rather than throwing', () => {
  const { post } = load();
  assert.equal(post(null).ok, false);
});
