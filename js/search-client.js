/* Main-thread side of the search worker.
 *
 * Presents the { bid, play } interface bots.js expects. It never rejects and
 * never throws: a missing worker, a dead worker, a timeout, or an error reply
 * all resolve to null, which is bots.js's signal to use the heuristic instead.
 * That is the whole degradation story for the Hard tier.
 *
 * The worker is injected so this is testable without a browser.
 */

export function createSearchClient({
  makeWorker,
  rollouts = 120,
  budgetMs = 120,
  timeoutMs = 1500
}) {
  let worker = null;
  let broken = false;
  let nextId = 1;
  const pending = new Map();

  const settle = (id, value) => {
    const entry = pending.get(id);
    if (!entry) return;              /* already timed out; the reply is stale */
    pending.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(value);
  };

  const failAll = () => {
    for (const [id] of [...pending]) settle(id, null);
  };

  function ensureWorker() {
    if (broken) return null;
    if (worker) return worker;
    try {
      worker = makeWorker();
    } catch (e) {
      /* No Worker support, or the module failed to load. Do not try again --
       * retrying on every turn would stall every single decision. */
      broken = true;
      return null;
    }
    worker.onmessage = (event) => {
      const { id, ok, result } = event.data || {};
      settle(id, ok ? result : null);
    };
    worker.onerror = () => {
      broken = true;
      failAll();
    };
    return worker;
  }

  function request(kind, { view, hand, seat }) {
    const w = ensureWorker();
    if (!w) return Promise.resolve(null);

    const id = nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve(null);
      }, timeoutMs);
      pending.set(id, { resolve, timer });

      try {
        w.postMessage({
          id,
          kind,
          payload: {
            view, hand, seat, rollouts, budgetMs,
            /* Derived rather than random so a decision is reproducible. */
            seed: seat * 1009 + view.round * 37 + hand.length * 7 + view.trick.length
          }
        });
      } catch (e) {
        clearTimeout(timer);
        pending.delete(id);
        resolve(null);
      }
    });
  }

  return {
    bid: (args) => request('bid', args),
    play: (args) => request('play', args),
    dispose() {
      if (worker) worker.terminate();
      worker = null;
      failAll();
    }
  };
}
