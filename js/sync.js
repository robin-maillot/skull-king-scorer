/* Sends the game history to a Google Sheet through an Apps Script web app
 * (apps-script/Code.gs). DOM-free; storage and fetch are handed in.
 *
 * History is always written locally first, so this only ever copies. A game is
 * pending until the sheet has confirmed the version of it held here, which is
 * what makes playing offline and pushing later work.
 *
 * Every device sends to the one sheet named in config.js.
 */

import { loadGames } from './history.js';
import { SHEET_URL } from './config.js';

const SENT_KEY = 'skullKingSheetSent';
const BATCH = 20;

/* What this sheet has confirmed, as id -> the `at` it was sent with. */
function sentTo(storage, url) {
  try {
    const saved = JSON.parse(storage.getItem(SENT_KEY));
    return saved && saved.url === url ? saved.ids : {};
  } catch (e) {
    return {};
  }
}

export function pendingGames(storage, url = SHEET_URL) {
  if (!url) return [];
  const sent = sentTo(storage, url);
  return loadGames(storage).filter((g) => sent[g.id] !== g.at);
}

export async function pushPending({ storage, fetch, url = SHEET_URL }) {
  let pushed = 0;
  const waiting = pendingGames(storage, url);
  for (let i = 0; i < waiting.length; i += BATCH) {
    const games = waiting.slice(i, i + BATCH);
    let reply;
    try {
      /* text/plain keeps this a "simple" request: Apps Script cannot answer
       * the preflight that application/json would trigger. */
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ games })
      });
      reply = await response.json();
    } catch (e) {
      return { pushed, error: 'Could not reach the sheet.' };
    }
    if (!reply || !reply.ok) {
      return { pushed, error: `The sheet refused: ${(reply && reply.error) || 'no reason given'}` };
    }

    const sent = sentTo(storage, url);
    for (const game of games) {
      if (reply.saved.includes(game.id)) { sent[game.id] = game.at; pushed++; }
    }
    storage.setItem(SENT_KEY, JSON.stringify({ url, ids: sent }));
  }
  return { pushed };
}
