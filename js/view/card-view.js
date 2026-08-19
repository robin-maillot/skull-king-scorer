/* Builds card elements.
 *
 * Unlike the rest of js/, modules under js/view/ touch the DOM. They stay thin:
 * anything that can be arithmetically wrong lives in js/layout.js instead.
 */

import { isNumber, cardLabel } from '../deck.js';

/* Suit and special emblems. Emoji render differently across platforms, which is
 * accepted: they cost nothing, work offline, and match the app's existing use. */
const SUIT_GLYPH = {
  green: '🦜',
  yellow: '🗺️',
  purple: '💎',
  black: '🏴‍☠️'
};

const SPECIAL_GLYPH = {
  skullking: '☠️',
  pirate: '🏴‍☠️',
  mermaid: '🧜‍♀️',
  tigress: '🐯',
  escape: '🏳️',
  kraken: '🦑',
  whale: '🐋',
  shrimp: '🦐'
};

export function glyphFor(card) {
  return isNumber(card) ? SUIT_GLYPH[card.suit] : SPECIAL_GLYPH[card.k];
}

/* One card element.
 *
 * size: 'hand' | 'felt' | 'mini' -- dimensions live in CSS, not here.
 * extra: additional class names (playable, illegal, chosen, ...).
 */
export function cardNode(card, { size = 'hand', extra = '' } = {}) {
  const node = document.createElement('div');
  const kindClass = isNumber(card) ? `suit-${card.suit}` : `kind-${card.k}`;
  node.className = `card-face size-${size} ${kindClass} ${extra}`.trim();
  node.dataset.cardId = card.id;

  const glyph = glyphFor(card);
  const wash = `<span class="wash" aria-hidden="true">${glyph}</span>`;

  if (isNumber(card)) {
    node.innerHTML = wash
      + `<span class="corner" aria-hidden="true">${glyph}</span>`
      + `<span class="rank">${card.rank}</span>`;
    node.setAttribute('aria-label',
      `${card.rank} of ${card.suit === 'black' ? 'trump' : card.suit}`);
  } else {
    /* Specials get the same corner mark as numbers. In a fanned hand the
     * neighbouring card covers everything but the left edge, so the corner is
     * the only part guaranteed to stay visible -- the centred emblem and the
     * name strip can both be clipped. */
    node.innerHTML = wash
      + `<span class="corner" aria-hidden="true">${glyph}</span>`
      + `<span class="emblem" aria-hidden="true">${glyph}</span>`
      + `<span class="spname">${cardLabel(card)}</span>`;
    node.setAttribute('aria-label', cardLabel(card));
  }
  return node;
}
