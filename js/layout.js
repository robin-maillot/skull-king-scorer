/* Geometry for the round table and the fanned hand.
 *
 * Pure maths, no DOM: this is the part that can actually be wrong, so it lives
 * here where it can be tested in Node. The view modules under js/view/ turn
 * these numbers into elements.
 *
 * Coordinates are percentages of the felt, and follow screen conventions:
 * x grows right, y grows DOWN. So the bottom of the felt is the largest y.
 */

/* Outer ring: where the seats sit. Inner ring: where played cards land, always
 * between its own seat and the centre. */
const SEAT_RX = 38;
const SEAT_RY = 42;
/* Cards sit well inside the seat ring. The gap is not cosmetic: at 0.5 a card
 * overlapped its own seat label on a 375px screen. The layout tests pin the
 * constraint down, and 0.34 is comfortably under the 0.35 ceiling they allow
 * for the tightest case (six seats on a 375px screen). */
const CARD_RING = 0.34;

/* Cards lean toward the centre, but never so far that one reads upside down. */
export const MAX_TILT = 18;
const TILT_PER_DEGREE = 0.2;

/* Angle of a seat, in degrees, for the parametrisation
 * (50 + rx*cos, 50 + ry*sin).
 *
 * Seat 0 is the human seat at 90 degrees, which is the bottom of the felt
 * because y grows downward. Increasing the angle from there moves toward the
 * left of the screen, which is clockwise on a clock face -- 6 o'clock is
 * followed by 7 and 8 on the lower left -- so seats run clockwise and match the
 * turn order, which passes to seat + 1. */
function seatAngle(seat, seatCount) {
  return 90 + seat * (360 / seatCount);
}

/* Signed offset of a seat from the bottom of the felt, in (-180, 180]. */
function offsetFromBottom(seat, seatCount) {
  let delta = seat * (360 / seatCount);
  if (delta > 180) delta -= 360;
  return delta;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function onRing(seat, seatCount, scale) {
  const rad = seatAngle(seat, seatCount) * Math.PI / 180;
  return {
    x: 50 + Math.cos(rad) * SEAT_RX * scale,
    y: 50 + Math.sin(rad) * SEAT_RY * scale
  };
}

/* Where each seat sits, seat 0 first (the human, at the bottom). */
export function seatPositions(seatCount) {
  return Array.from({ length: seatCount }, (_, seat) => ({
    ...onRing(seat, seatCount, 1),
    angle: seatAngle(seat, seatCount)
  }));
}

/* Where a seat's played card lands, and how far it leans. */
export function playedPosition(seat, seatCount) {
  const delta = offsetFromBottom(seat, seatCount);
  return {
    ...onRing(seat, seatCount, CARD_RING),
    tilt: clamp(delta * TILT_PER_DEGREE, -MAX_TILT, MAX_TILT)
  };
}

/* Per-card offsets for a fanned hand, in pixels relative to the fan's centre.
 *
 * The step shrinks so a full ten-card hand still fits a narrow screen, and the
 * outermost cards rotate to +/- maxSpread however many there are. Outer cards
 * also sit slightly lower, which is what makes it read as a fan rather than a
 * sheared row. */
export function fanTransforms(count, { maxWidth, cardWidth, baseStep, maxSpread, arcDrop = 4 }) {
  if (count <= 0) return [];
  if (count === 1) return [{ x: 0, y: 0, rot: 0 }];

  const fitStep = (maxWidth - cardWidth) / (count - 1);
  const step = Math.max(1, Math.min(baseStep, fitStep));
  const mid = (count - 1) / 2;
  const rotPerCard = maxSpread / mid;

  return Array.from({ length: count }, (_, i) => {
    const from = i - mid;
    return {
      x: from * step,
      y: Math.abs(from) * arcDrop,
      rot: from * rotPerCard
    };
  });
}

/* Offset and scale that put an element back where it came from, so it can be
 * animated forward to where it actually is (a FLIP).
 *
 * Animating the real element beats flying a clone: renders rebuild the table
 * from scratch, and a clone outliving its render showed the card twice -- once
 * in flight and once already landed. */
export function flipDelta(sourceRect, targetRect) {
  return {
    dx: sourceRect.left - targetRect.left,
    dy: sourceRect.top - targetRect.top,
    scale: targetRect.width ? sourceRect.width / targetRect.width : 1
  };
}
