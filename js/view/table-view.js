/* Renders the round felt: seats around the outside, played cards on an inner
 * ring in front of their own seat.
 *
 * Positions come from js/layout.js; this module only turns them into elements.
 */

import { seatPositions, playedPosition } from '../layout.js';
import { escapeHtml, colorFor } from '../scoreboard.js';
import { cardNode } from './card-view.js';

/* Render every seat.
 *
 * `seats` is the match config: [{ name, tier, isHuman }].
 * `view` MUST be a publicView, not raw engine state -- it is what masks bids
 * until play begins, so the felt cannot leak them one at a time.
 *
 * Returns a map of seat index -> element, so motion can measure them. */
export function renderSeats(feltEl, { seats, view, tierLabels }) {
  feltEl.querySelectorAll('.seat').forEach((n) => n.remove());
  const positions = seatPositions(seats.length);
  const nodes = new Map();

  seats.forEach((seat, i) => {
    const pos = positions[i];
    const node = document.createElement('div');
    node.className = 'seat'
      + (view.toAct === i ? ' to-act' : '')
      + (seat.isHuman ? ' is-you' : '');
    node.style.left = `${pos.x}%`;
    node.style.top = `${pos.y}%`;
    node.style.setProperty('--seat-colour', colorFor(i));
    node.dataset.seat = String(i);

    /* While bidding, a bid is either not made yet or made but hidden -- never a
     * number. Tricks won are omitted then too, so the line stays one line. */
    const bid = view.bids[i];
    const line = bid === null
      ? (view.bidsIn[i] ? 'bid locked' : 'bidding…')
      : `bid <b>${bid}</b> · won ${view.tricksWon[i]}`;

    node.innerHTML =
      `<span class="seat-name">${escapeHtml(seat.name)}</span>`
      + `<span class="seat-line">${line}</span>`
      + (seat.isHuman ? '' : `<span class="seat-tier">${tierLabels[seat.tier] || ''}</span>`);

    feltEl.appendChild(node);
    nodes.set(i, node);
  });

  return nodes;
}

/* Render the cards currently on the table. Pass `plays` from state.trick, or
 * from state.lastTrick when showing the completed trick. */
export function renderPlayed(feltEl, { plays, seatCount, winner = null, seats }) {
  feltEl.querySelectorAll('.played').forEach((n) => n.remove());

  for (const played of plays) {
    const pos = playedPosition(played.seat, seatCount);
    const slot = document.createElement('div');
    slot.className = 'played' + (winner === played.seat ? ' winning' : '');
    slot.style.left = `${pos.x}%`;
    slot.style.top = `${pos.y}%`;
    slot.style.setProperty('--tilt', `${pos.tilt}deg`);
    slot.dataset.seat = String(played.seat);

    slot.appendChild(cardNode(played.card, { size: 'felt' }));
    if (played.tigressAs) {
      const note = document.createElement('span');
      note.className = 'as-note';
      note.textContent = `as ${played.tigressAs}`;
      slot.appendChild(note);
    }
    feltEl.appendChild(slot);
  }
}

/* The centre label: which trick of how many. */
export function renderCentre(feltEl, text) {
  let centre = feltEl.querySelector('.felt-centre');
  if (!centre) {
    centre = document.createElement('div');
    centre.className = 'felt-centre';
    feltEl.appendChild(centre);
  }
  centre.textContent = text;
}

/* Where a played card ended up, so motion can fly a card to it. */
export function playedSlotFor(feltEl, seat) {
  return feltEl.querySelector(`.played[data-seat="${seat}"]`);
}
