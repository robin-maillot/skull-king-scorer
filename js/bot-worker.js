/* Web Worker that runs the Hard tier's search off the UI thread.
 *
 * Loaded as a module worker:
 *   new Worker('./js/bot-worker.js', { type: 'module' })
 *
 * Protocol, driven by js/search-client.js:
 *   in   { id, kind: 'bid' | 'play', payload: { view, hand, seat, rollouts, budgetMs, seed } }
 *   out  { id, ok: true, result } | { id, ok: false, error }
 *
 * The client treats any failure as "use the heuristic", so this side only has
 * to be honest about whether it succeeded.
 */

import { searchBid, searchPlay } from './search.js';
import { makeRng } from './rng.js';

const clock = () => (typeof performance === 'object' ? performance.now() : Date.now());

self.onmessage = (event) => {
  const { id, kind, payload } = event.data || {};
  try {
    const { view, hand, seat, rollouts, budgetMs, seed } = payload;
    const args = {
      view,
      hand,
      seat,
      rollouts,
      rng: makeRng(seed),
      now: clock,
      /* A wall-clock ceiling: search stops early rather than making a phone
       * feel stuck, however many rollouts were asked for. */
      deadlineAt: clock() + budgetMs
    };
    const result = kind === 'bid' ? searchBid(args) : searchPlay(args);
    self.postMessage({ id, ok: true, result });
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e && e.message ? e.message : e) });
  }
};
