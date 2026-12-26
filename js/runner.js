/* The turn loop.
 *
 * The only orchestrator in the system, and the only place that knows both the
 * engine and the players exist. Its one idea: the human is just another agent
 * whose decision resolves when they tap a card, so there is a single loop with
 * no special case for the human seat.
 *
 * Everything external is injected -- pacing, persistence, reporting -- which
 * is why this runs unchanged in Node tests with no DOM and no timers.
 */

import { applyAction, advanceRound, publicView, legalMovesFor } from './engine.js';

/* A guaranteed-legal action, used when an agent misbehaves. A bot bug must
 * never be able to deadlock a match. */
function fallbackAction(state, seat) {
  if (state.phase === 'bidding') return { type: 'BID', seat, bid: 0 };
  const legal = legalMovesFor(state, seat);
  return { type: 'PLAY', seat, cardId: legal[0].id, tigressAs: 'escape' };
}

/* An agent whose decision is supplied from outside -- the human seat.
 * decide() parks a promise; submit() resolves it.
 *
 * onWait fires the moment the promise is parked. The loop only renders after
 * an action is applied, so without this the UI would never learn that it is
 * the human's turn and would never show its controls. */
export function makeHumanAgent({ onWait } = {}) {
  let resolve = null;
  return {
    isHuman: true,
    pending: () => resolve !== null,
    decide(view, hand) {
      const promise = new Promise((res) => { resolve = res; });
      if (onWait) onWait(view, hand);
      return promise;
    },
    /* Returns false when nothing is waiting, so a stray tap is simply dropped. */
    submit(action) {
      if (!resolve) return false;
      const done = resolve;
      resolve = null;
      done(action);
      return true;
    }
  };
}

export function createRunner({
  agents,
  onUpdate = () => {},
  onRoundEnd = () => {},
  onError = () => {},
  onAction = () => {},
  save = () => {},
  sleep = () => Promise.resolve(),
  paceMs = 0
}) {
  let state = null;
  let stopped = false;

  const commit = (next) => {
    state = next;
    save(state);
    onUpdate(state);
  };

  /* Reported before the commit, so a save made by it already includes the
   * action. */
  const apply = (action) => {
    const next = applyAction(state, action);
    onAction(action);
    commit(next);
  };

  async function run(initial) {
    stopped = false;
    state = initial;
    save(state);
    onUpdate(state);

    while (!stopped && !state.done) {
      if (state.phase === 'roundEnd') {
        await onRoundEnd(state);
        if (stopped) break;
        commit(advanceRound(state));
        continue;
      }

      const seat = state.toAct;
      const agent = agents[seat];

      let action;
      try {
        action = await agent.decide(publicView(state), state.hands[seat].slice());
      } catch (e) {
        onError(e);
        action = fallbackAction(state, seat);
      }
      if (stopped) break;

      try {
        apply(action);
      } catch (e) {
        onError(e);
        apply(fallbackAction(state, seat));
      }

      if (!agent.isHuman && paceMs > 0) await sleep(paceMs);
    }

    return state;
  }

  return {
    run,
    stop() { stopped = true; },
    current() { return state; }
  };
}
