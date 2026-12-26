/* Skull King history backend. Paste into an Apps Script project and deploy as a
 * web app; the steps are in the README.
 *
 * "Games" holds one row per game, ending with the whole record as JSON split
 * over as many cells as it needs. "Rounds" holds one row per player per round,
 * ready for pivot tables. A game sent again replaces its rows.
 */

// The part of the sheet's URL between /d/ and /edit.
var SHEET_ID = '1_j2aOCIzcS7zsUt1tWQJ2pZ_1IqsUYYYEaNYyY8nfII';

var CELL = 45000; // a cell holds at most 50,000 characters

var GAMES = ['id', 'at', 'mode', 'completed', 'players', 'totals', 'winners', 'rounds', 'options', 'record'];
var ROUNDS = ['id', 'at', 'mode', 'completed', 'round', 'player', 'isHuman', 'tier',
  'bid', 'won', 'bonus', 'wager', 'score'];

function doGet() {
  return reply({ ok: true, service: 'skull-king-history' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    var games = JSON.parse(e.postData.contents).games;
    var book = SpreadsheetApp.openById(SHEET_ID);
    var gameTab = tab(book, 'Games', GAMES);
    var roundTab = tab(book, 'Rounds', ROUNDS);
    var saved = games.map(function (game) {
      remove(gameTab, game.id);
      remove(roundTab, game.id);
      add(gameTab, gameRow(game));
      roundRows(game).forEach(function (row) { add(roundTab, row); });
      return game.id;
    });
    return reply({ ok: true, saved: saved });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

function tab(book, name, header) {
  var sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (sheet.getLastRow() === 0) add(sheet, header);
  return sheet;
}

/* A leading apostrophe stores text as text, so a player called "=1+1" is a name
 * and not a formula. */
function add(sheet, row) {
  sheet.appendRow(row.map(function (v) {
    return typeof v === 'string' ? "'" + v : v;
  }));
}

function remove(sheet, id) {
  var values = sheet.getDataRange().getValues();
  for (var i = values.length - 1; i > 0; i--) {
    if (String(values[i][0]) === id) sheet.deleteRow(i + 1);
  }
}

function gameRow(game) {
  var names = game.players.map(function (p) { return p.name; });
  var best = Math.max.apply(null, game.totals);
  var winners = names.filter(function (_, i) { return game.totals[i] === best; });
  var row = [game.id, game.at, game.mode, game.completed, names.join(', '),
    game.totals.join(', '), winners.join(', '), game.rounds.length, JSON.stringify(game.options)];
  var json = JSON.stringify(game);
  for (var i = 0; i < json.length; i += CELL) row.push(json.slice(i, i + CELL));
  return row;
}

function roundRows(game) {
  var rows = [];
  game.rounds.forEach(function (cells, r) {
    cells.forEach(function (cell, p) {
      if (!cell) return;
      var player = game.players[p];
      rows.push([game.id, game.at, game.mode, game.completed, r + 1, player.name,
        game.mode === 'bots' ? player.isHuman : true, player.tier || '',
        cell.bid, cell.won, cell.bonus, cell.wager || 0, cell.score]);
    });
  });
  return rows;
}
