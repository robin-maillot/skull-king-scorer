/* Card movement.
 *
 * Two effects: a card arriving on the table from wherever it was played, and a
 * completed trick sweeping to the winner.
 *
 * Both animate the REAL elements. An earlier version flew clones and hid the
 * destination until the clone landed, which broke as soon as a re-render
 * rebuilt the table mid-flight: the fresh element was visible by default, so
 * the card showed twice, once in flight and once already landed. Animating the
 * real node has no such bookkeeping -- if a render replaces the node, its
 * animation goes with it.
 *
 * Rules that matter more than the effects:
 *
 *  - Motion NEVER gates the game. Nothing here is awaited by the runner, so a
 *    dropped or unsupported animation cannot stall a match.
 *  - `prefers-reduced-motion` disables all of it.
 *  - Duration comes from the existing Bot speed setting. Instant means
 *    genuinely instant: no animation at all.
 */

import { flipDelta } from '../layout.js';

const reduceMotion = () =>
  typeof matchMedia === 'function'
  && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Bot pace (ms) -> animation duration (ms). Instant stays instant. */
export function durationFor(paceMs) {
  if (!paceMs) return 0;
  return paceMs >= 900 ? 320 : 220;
}

const EASING = 'cubic-bezier(.22,.61,.36,1)';

export function createMotion({ durationMs }) {
  const enabled = () => durationMs > 0 && !reduceMotion();
  let running = [];

  const track = (anim) => {
    if (!anim) return;
    running.push(anim);
    const drop = () => { running = running.filter((a) => a !== anim); };
    anim.addEventListener('finish', drop);
    anim.addEventListener('cancel', drop);
  };

  const animate = (node, keyframes, options) => {
    if (typeof node.animate !== 'function') return null;
    const anim = node.animate(keyframes, { easing: EASING, fill: 'both', ...options });
    track(anim);
    return anim;
  };

  return {
    /* Cancel anything in flight: the state has moved on. */
    clear() {
      for (const anim of running) anim.cancel();
      running = [];
    },

    /* Slide a card from where it was played to where it now sits.
     * `node` is the element already in its final position. */
    playCard({ node, sourceRect }) {
      if (!enabled() || !node || !sourceRect || !sourceRect.width) return;
      const targetRect = node.getBoundingClientRect();
      if (!targetRect.width) return;

      const { dx, dy, scale } = flipDelta(sourceRect, targetRect);
      /* Nothing to animate if it did not actually move. */
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      animate(node, [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.85 },
        { transform: 'none', opacity: 1 }
      ], { duration: durationMs });
    },

    /* Sweep the finished trick into the winner's seat. The cards are left
     * faded where they land -- the next render rebuilds the table anyway, and
     * until then "taken away" is exactly the right thing to show. */
    sweepTrick({ nodes, winnerRect }) {
      if (!enabled() || !winnerRect || !nodes || !nodes.length) return;
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (!rect.width) continue;
        const dx = winnerRect.left + winnerRect.width / 2 - (rect.left + rect.width / 2);
        const dy = winnerRect.top + winnerRect.height / 2 - (rect.top + rect.height / 2);
        animate(node, [
          { transform: 'none', opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: 0 }
        ], { duration: Math.round(durationMs * 1.2) });
      }
    }
  };
}
