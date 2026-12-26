/* The history controls at the foot of both pages: push to the sheet and
 * export. */

import { HISTORY_KEY, loadGames, exportJson } from '../history.js';
import { pendingGames, pushPending } from '../sync.js';
import { SHEET_URL } from '../config.js';

const games = (n) => `${n} game${n === 1 ? '' : 's'}`;

function button(label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn-ghost btn-sm';
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function exportFile() {
  const url = URL.createObjectURL(
    new Blob([exportJson(localStorage)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `skull-king-history-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Returns changed(), to call after a game has been saved. */
export function setupHistoryBar(root) {
  let busy = false;
  let again = false;

  const pushButton = button('', () => push());
  const exportButton = button('', exportFile);
  const status = document.createElement('div');
  status.className = 'sync-status';
  status.setAttribute('role', 'status');
  root.append(pushButton, exportButton, status);
  if (SHEET_URL) {
    const notice = document.createElement('div');
    notice.className = 'sync-status';
    notice.textContent = 'Games, including player names, are sent to the site owner\u2019s Google Sheet.';
    root.append(notice);
  }

  function refresh(message) {
    let stored = null;
    let count = 0;
    let waiting = 0;
    try {
      stored = localStorage.getItem(HISTORY_KEY);
      count = loadGames(localStorage).length;
      waiting = pendingGames(localStorage).length;
    } catch (e) { /* storage blocked: there is no history to show */ }

    pushButton.classList.toggle('hidden', !waiting);
    pushButton.textContent = `⬆ Push ${games(waiting)}`;
    pushButton.disabled = busy;
    exportButton.classList.toggle('hidden', !stored);
    exportButton.textContent = count ? `⬇ Export history (${count})` : '⬇ Export history';
    status.textContent = message
      || (busy ? 'Syncing…' : waiting ? `${games(waiting)} not in the sheet yet.` : '');
  }

  async function push() {
    if (busy) { again = true; return; }
    busy = true;
    refresh();
    let error = '';
    try {
      do {
        again = false;
        ({ error = '' } = await pushPending({ storage: localStorage, fetch: (...a) => fetch(...a) }));
      } while (again && !error);
    } catch (e) {
      error = 'Could not sync.';
    }
    busy = false;
    refresh(error && `${error} Your games are safe on this device.`);
  }

  /* Automatic pushes stay quiet when there is no connection to try. */
  function changed() {
    if (navigator.onLine === false) refresh();
    else push();
  }

  window.addEventListener('online', changed);
  changed();
  return { changed };
}
