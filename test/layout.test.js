import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seatPositions, playedPosition, fanTransforms, flipDelta, MAX_TILT
} from '../js/layout.js';

/* Screen coordinates: x grows right, y grows DOWN. So the bottom of the felt is
 * the largest y, and clockwise on screen means bottom -> left -> top -> right. */

test('the human seat sits at the bottom of the felt', () => {
  for (const seats of [2, 3, 4, 5, 6]) {
    const [you] = seatPositions(seats);
    assert.ok(Math.abs(you.x - 50) < 0.01, `${seats} seats: x=${you.x}`);
    assert.ok(you.y > 50, `${seats} seats: human should be below centre, got y=${you.y}`);
  }
});

test('seats run clockwise from the human seat', () => {
  // The cross product of successive spokes gives the direction of travel. In
  // screen coordinates y grows downward, which flips the usual convention: a
  // POSITIVE cross product is a clockwise turn on screen.
  const cross = (a, b) => (a.x - 50) * (b.y - 50) - (a.y - 50) * (b.x - 50);
  for (const seats of [3, 4, 5, 6]) {
    const p = seatPositions(seats);
    for (let i = 0; i < seats; i++) {
      const a = p[i], b = p[(i + 1) % seats];
      assert.ok(cross(a, b) > 0,
        `${seats} seats, ${i} -> ${(i + 1) % seats} should turn clockwise, cross=${cross(a, b).toFixed(2)}`);
    }
  }
});

test('clockwise from the bottom means the next seat is to your left', () => {
  // Sanity check on the convention: on a clock face, 6 o'clock is followed by
  // 7 and 8, which are on the lower left.
  const [you, next] = seatPositions(4);
  assert.ok(you.y > 50, 'you are at the bottom');
  assert.ok(next.x < 50, `seat 1 should be left of centre, got x=${next.x}`);
});

test('every seat is inside the felt and distinct', () => {
  for (const seats of [2, 3, 4, 5, 6]) {
    const p = seatPositions(seats);
    assert.equal(p.length, seats);
    for (const s of p) {
      assert.ok(s.x >= 0 && s.x <= 100, `x out of range: ${s.x}`);
      assert.ok(s.y >= 0 && s.y <= 100, `y out of range: ${s.y}`);
    }
    const keys = new Set(p.map((s) => `${s.x.toFixed(2)},${s.y.toFixed(2)}`));
    assert.equal(keys.size, seats, 'no two seats share a spot');
  }
});

test('a played card sits between its seat and the centre', () => {
  for (const seats of [2, 4, 6]) {
    const positions = seatPositions(seats);
    for (let seat = 0; seat < seats; seat++) {
      const s = positions[seat];
      const c = playedPosition(seat, seats);
      const distSeat = Math.hypot(s.x - 50, s.y - 50);
      const distCard = Math.hypot(c.x - 50, c.y - 50);
      assert.ok(distCard < distSeat,
        `${seats} seats, seat ${seat}: card (${distCard.toFixed(1)}) should be inside seat (${distSeat.toFixed(1)})`);
      assert.ok(distCard > 0, 'and not on top of the centre');
    }
  }
});

test('a played card lies on the same spoke as its seat', () => {
  // The card and its seat must share a direction from the centre, so the card
  // is in front of its own player. Compared as vectors rather than by sign,
  // because a seat on the vertical axis has an x offset that is float noise.
  for (const seats of [2, 3, 4, 5, 6]) {
    for (let seat = 0; seat < seats; seat++) {
      const s = seatPositions(seats)[seat];
      const c = playedPosition(seat, seats);
      const sv = { x: s.x - 50, y: s.y - 50 };
      const cv = { x: c.x - 50, y: c.y - 50 };
      const cross = sv.x * cv.y - sv.y * cv.x;
      const dot = sv.x * cv.x + sv.y * cv.y;
      assert.ok(Math.abs(cross) < 1e-6,
        `${seats} seats, seat ${seat}: card is off the spoke (cross=${cross})`);
      assert.ok(dot > 0,
        `${seats} seats, seat ${seat}: card is on the far side of the centre`);
    }
  }
});

test('card tilt is capped so nothing appears upside down', () => {
  for (const seats of [2, 3, 4, 5, 6]) {
    for (let seat = 0; seat < seats; seat++) {
      const { tilt } = playedPosition(seat, seats);
      assert.ok(Math.abs(tilt) <= MAX_TILT,
        `${seats} seats, seat ${seat}: tilt ${tilt} exceeds ±${MAX_TILT}`);
    }
  }
});

test("the human's own card is upright", () => {
  assert.equal(playedPosition(0, 5).tilt, 0);
});

const fanOpts = { maxWidth: 340, cardWidth: 62, baseStep: 44, maxSpread: 8 };

test('a single card is centred and unrotated', () => {
  const [only] = fanTransforms(1, fanOpts);
  assert.equal(only.x, 0);
  assert.equal(only.rot, 0);
  assert.equal(only.y, 0);
});

test('the fan is symmetric about its centre', () => {
  const t = fanTransforms(5, fanOpts);
  assert.equal(t.length, 5);
  assert.ok(Math.abs(t[0].x + t[4].x) < 0.001, 'outer x mirror');
  assert.ok(Math.abs(t[1].x + t[3].x) < 0.001, 'inner x mirror');
  assert.ok(Math.abs(t[0].rot + t[4].rot) < 0.001, 'rotation mirror');
  assert.equal(t[2].x, 0, 'the middle card is centred');
  assert.equal(t[2].rot, 0);
});

test('cards march left to right', () => {
  const t = fanTransforms(7, fanOpts);
  for (let i = 1; i < t.length; i++) {
    assert.ok(t[i].x > t[i - 1].x, `card ${i} should sit right of ${i - 1}`);
  }
});

test('outer cards sit lower, making an arc', () => {
  const t = fanTransforms(7, fanOpts);
  assert.ok(t[0].y > t[3].y, 'leftmost drops below the middle');
  assert.ok(t[6].y > t[3].y, 'rightmost drops below the middle');
  assert.ok(Math.abs(t[0].y - t[6].y) < 0.001, 'and the arc is symmetric');
});

test('a ten-card hand is squeezed to fit a narrow screen', () => {
  const narrow = { maxWidth: 340, cardWidth: 62, baseStep: 44, maxSpread: 8 };
  const t = fanTransforms(10, narrow);
  const width = (t[9].x - t[0].x) + narrow.cardWidth;
  assert.ok(width <= narrow.maxWidth + 0.001,
    `fan is ${width.toFixed(1)}px wide, must fit ${narrow.maxWidth}`);
  const step = t[1].x - t[0].x;
  assert.ok(step < narrow.baseStep, `step ${step.toFixed(1)} should shrink below ${narrow.baseStep}`);
  assert.ok(step > 0, 'but stay positive so cards do not stack');
});

test('a small hand keeps the comfortable base step', () => {
  const t = fanTransforms(3, fanOpts);
  assert.ok(Math.abs((t[1].x - t[0].x) - fanOpts.baseStep) < 0.001);
});

test('rotation never exceeds the cap', () => {
  for (const count of [2, 5, 10, 14]) {
    for (const t of fanTransforms(count, fanOpts)) {
      assert.ok(Math.abs(t.rot) <= fanOpts.maxSpread + 0.001,
        `count ${count}: rot ${t.rot} exceeds ${fanOpts.maxSpread}`);
    }
  }
});

test('zero cards produces no transforms', () => {
  assert.deepEqual(fanTransforms(0, fanOpts), []);
});

/* The felt has to hold both seat labels and played cards without the cards
 * covering the labels. Cards overlapping EACH OTHER in the middle is fine and
 * even desirable -- real cards do -- but a card over a name makes the table
 * unreadable, so that case is pinned down here rather than left to the eye. */

const rectFor = (pos, feltW, feltH, w, h, tiltDeg = 0) => {
  const rad = Math.abs(tiltDeg) * Math.PI / 180;
  const halfW = (w / 2) * Math.cos(rad) + (h / 2) * Math.sin(rad);
  const halfH = (h / 2) * Math.cos(rad) + (w / 2) * Math.sin(rad);
  const cx = (pos.x / 100) * feltW;
  const cy = (pos.y / 100) * feltH;
  return { left: cx - halfW, right: cx + halfW, top: cy - halfH, bottom: cy + halfH };
};

const overlaps = (a, b) =>
  !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);

/* Measured from the running page: the narrow case is the tight one. */
const SCREENS = [
  /* Seat boxes are sized to fit the longest bot name without truncating
   * ("Henry Every"), which is what makes the narrow case tight. */
  { name: 'narrow 375px', feltW: 327, feltH: 400, card: [40, 56], seat: [84, 50] },
  { name: 'desktop', feltW: 640, feltH: 360, card: [48, 68], seat: [92, 50] }
];

test('a played card never covers a seat label', () => {
  for (const s of SCREENS) {
    for (const seats of [2, 3, 4, 5, 6]) {
      const seatRects = seatPositions(seats).map((p) =>
        rectFor(p, s.feltW, s.feltH, s.seat[0], s.seat[1]));
      for (let seat = 0; seat < seats; seat++) {
        const pos = playedPosition(seat, seats);
        const cardRect = rectFor(pos, s.feltW, s.feltH, s.card[0], s.card[1], pos.tilt);
        seatRects.forEach((seatRect, other) => {
          assert.ok(!overlaps(cardRect, seatRect),
            `${s.name}, ${seats} seats: card for seat ${seat} covers seat ${other}'s label`);
        });
      }
    }
  }
});

test('seat labels stay within the felt', () => {
  for (const s of SCREENS) {
    for (const seats of [2, 3, 4, 5, 6]) {
      seatPositions(seats).forEach((p, i) => {
        const r = rectFor(p, s.feltW, s.feltH, s.seat[0], s.seat[1]);
        assert.ok(r.left >= -4 && r.right <= s.feltW + 4,
          `${s.name}, ${seats} seats: seat ${i} spills horizontally (${r.left.toFixed(0)}..${r.right.toFixed(0)} of ${s.feltW})`);
        assert.ok(r.top >= -4 && r.bottom <= s.feltH + 4,
          `${s.name}, ${seats} seats: seat ${i} spills vertically (${r.top.toFixed(0)}..${r.bottom.toFixed(0)} of ${s.feltH})`);
      });
    }
  }
});

/* Card movement animates the real element from where the card came from to
 * where it now sits (a FLIP), rather than flying a clone. Clones duplicated the
 * card whenever a re-render rebuilt the table underneath a running animation,
 * so the delta maths lives here where it can be checked. */

test('a flip delta moves the element back to its source', () => {
  const source = { left: 10, top: 20, width: 60, height: 84 };
  const target = { left: 110, top: 220, width: 40, height: 56 };
  const d = flipDelta(source, target);
  assert.equal(d.dx, -100, 'x offset back to the source');
  assert.equal(d.dy, -200, 'y offset back to the source');
  assert.ok(Math.abs(d.scale - 1.5) < 1e-9, 'and scaled to the source size');
});

test('a flip delta is identity when nothing moved', () => {
  const rect = { left: 5, top: 5, width: 40, height: 56 };
  const d = flipDelta(rect, rect);
  assert.equal(d.dx, 0);
  assert.equal(d.dy, 0);
  assert.equal(d.scale, 1);
});

test('a flip delta survives a zero-sized target without dividing by zero', () => {
  const d = flipDelta({ left: 0, top: 0, width: 60, height: 84 },
                      { left: 0, top: 0, width: 0, height: 0 });
  assert.ok(Number.isFinite(d.scale), `scale was ${d.scale}`);
  assert.equal(d.scale, 1, 'falls back to no scaling');
});
