/* Seeded pseudo-random numbers.
 *
 * Deals are seeded so a match can be replayed exactly -- that is what makes
 * the engine and the bots testable, and it is what "Rematch (same seed)"
 * uses. Math.random is only ever used to pick a fresh seed.
 */

/* mulberry32: small, fast, good enough for shuffling a card deck. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Fisher-Yates on a copy. */
export function shuffle(items, rng) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomSeed() {
  return Math.floor(Math.random() * 0xFFFFFFFF);
}
