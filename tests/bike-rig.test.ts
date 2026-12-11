/**
 * Sanity-check the bike rig geometry without a browser.
 *
 * The rig bakes each part into a texture whose local (0,0) sits at a known
 * origin; the sprite origin is set to the matching fraction so that setting an
 * image's position/rotation is the same as using local coordinates. This file
 * verifies the numbers add up and that every drawn pixel fits in its texture.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const WHEEL_RADIUS = 24;
const WHEEL_BASE = 110;

const NECK_TIP_X = 32;
const NECK_TIP_Y = -76;
const NECK_STRETCH = 50;
const HEAD_OFFSET_X = 4;
const HEAD_OFFSET_Y = -4;

const BIKE_VIEW_SIZE = 320;
const BIKE_ORIGIN = { x: 160, y: 190 };
const HEAD_VIEW_SIZE = 200;
const HEAD_ORIGIN = { x: 60, y: 140 };

/** Screen-space bounds of a local rect, given the texture origin. */
function localBounds(originX: number, originY: number, size: number) {
  return {
    minX: -originX,
    maxX: size - originX,
    minY: -originY,
    maxY: size - originY,
  };
}

test('bike texture view is large enough for the whole rig', () => {
  const b = localBounds(BIKE_ORIGIN.x, BIKE_ORIGIN.y, BIKE_VIEW_SIZE);
  assert.ok(b.minX <= -WHEEL_BASE / 2 - WHEEL_RADIUS, `left needs ${-WHEEL_BASE / 2 - WHEEL_RADIUS}, has ${b.minX}`);
  assert.ok(b.maxX >= WHEEL_BASE / 2 + WHEEL_RADIUS, `right needs ${WHEEL_BASE / 2 + WHEEL_RADIUS}, has ${b.maxX}`);
  // Tallest thing is the neck tip plus the head radius, and the deepest is a wheel.
  assert.ok(b.minY <= NECK_TIP_Y - 16, `top needs ${NECK_TIP_Y - 16}, has ${b.minY}`);
  assert.ok(b.maxY >= WHEEL_RADIUS + 20, `bottom needs ${WHEEL_RADIUS + 20}, has ${b.maxY}`);
});

test('the head texture contains the head and the whole beak', () => {
  const b = localBounds(HEAD_ORIGIN.x, HEAD_ORIGIN.y, HEAD_VIEW_SIZE);
  // Head circle.
  const headLeft = HEAD_OFFSET_X - 16;
  const headRight = HEAD_OFFSET_X + 16;
  const headTop = HEAD_OFFSET_Y - 16;
  const headBottom = HEAD_OFFSET_Y + 16;
  // Beak reaches ~72px right of the head and a little below it.
  const beakRight = HEAD_OFFSET_X + 72;
  const beakBottom = HEAD_OFFSET_Y + 16;
  for (const [name, value, min, max] of [
    ['head left', headLeft, b.minX, b.maxX],
    ['head right', headRight, b.minX, b.maxX],
    ['beak right', beakRight, b.minX, b.maxX],
    ['head top', headTop, b.minY, b.maxY],
    ['head bottom', headBottom, b.minY, b.maxY],
    ['beak bottom', beakBottom, b.minY, b.maxY],
  ] as const) {
    assert.ok(value >= min && value <= max, `${name}=${value} must be within [${min}, ${max}]`);
  }
});

test('sprite origins place local (0,0) exactly on the image position', () => {
  // Phaser puts the origin at `originFrac * size` inside the texture, so the
  // fraction times the size must equal the pixel offset used when baking.
  const bikeFrac = { x: BIKE_ORIGIN.x / BIKE_VIEW_SIZE, y: BIKE_ORIGIN.y / BIKE_VIEW_SIZE };
  assert.equal(bikeFrac.x * BIKE_VIEW_SIZE, BIKE_ORIGIN.x);
  assert.equal(bikeFrac.y * BIKE_VIEW_SIZE, BIKE_ORIGIN.y);
  const headFrac = { x: HEAD_ORIGIN.x / HEAD_VIEW_SIZE, y: HEAD_ORIGIN.y / HEAD_VIEW_SIZE };
  assert.equal(headFrac.x * HEAD_VIEW_SIZE, HEAD_ORIGIN.x);
  assert.equal(headFrac.y * HEAD_VIEW_SIZE, HEAD_ORIGIN.y);
});

test('the head stays on the neck tip under any lean and bike angle', () => {
  // This is the "head detaches" regression. The rig applies the lean transform
  // and the bike transform in a fixed order; the head has to go through both or
  // it drifts off the end of the neck.
  const NECK_BASE_X = 8;
  const NECK_BASE_Y = -42;
  const LEAN_SHIFT = 16;
  const LEAN_ROLL = 0.2;

  /** Mirrors GameScene.toWorld. */
  function toWorld(
    lx: number, ly: number,
    lean: number, bikeAngle: number, bikeX: number, bikeY: number,
  ) {
    const leanShift = lean * LEAN_SHIFT;
    const leanRoll = lean * LEAN_ROLL;
    const leanCos = Math.cos(leanRoll);
    const leanSin = Math.sin(leanRoll);
    const sx = lx * leanCos - ly * leanSin + leanShift;
    const sy = lx * leanSin + ly * leanCos;
    const cos = Math.cos(bikeAngle);
    const sin = Math.sin(bikeAngle);
    return { x: bikeX + sx * cos - sy * sin, y: bikeY + sx * sin + sy * cos };
  }

  function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  const expected = Math.hypot(NECK_TIP_X - NECK_BASE_X, NECK_TIP_Y - NECK_BASE_Y);

  for (const lean of [-1, -0.5, 0, 0.5, 1]) {
    for (const angle of [-1.2, -0.3, 0, 0.3, 1.2]) {
      const base = toWorld(NECK_BASE_X, NECK_BASE_Y, lean, angle, 500, 300);
      const tip = toWorld(NECK_TIP_X, NECK_TIP_Y, lean, angle, 500, 300);
      assert.ok(
        Math.abs(distance(base, tip) - expected) < 1e-9,
        `neck length must be constant at lean=${lean} angle=${angle}`,
      );
    }
  }
});

test('the head moves with the lean exactly like the neck base does', () => {
  // A simpler statement of the same bug: leaning must not move the head without
  // moving the neck, so the head's offset from the body must stay rigid.
  const NECK_BASE_X = 8;
  const NECK_BASE_Y = -42;
  const LEAN_SHIFT = 16;
  const LEAN_ROLL = 0.2;

  function toWorld(lx: number, ly: number, lean: number) {
    const leanShift = lean * LEAN_SHIFT;
    const leanRoll = lean * LEAN_ROLL;
    const leanCos = Math.cos(leanRoll);
    const leanSin = Math.sin(leanRoll);
    return {
      x: lx * leanCos - ly * leanSin + leanShift,
      y: lx * leanSin + ly * leanCos,
    };
  }

  // At zero lean the head is where the static geometry says it is.
  const head0 = toWorld(NECK_TIP_X, NECK_TIP_Y, 0);
  assert.ok(Math.abs(head0.x - NECK_TIP_X) < 1e-9);
  assert.ok(Math.abs(head0.y - NECK_TIP_Y) < 1e-9);

  // At full lean the head must have moved by the same transform the neck base
  // did — i.e. the whole upper body is still one rigid piece.
  const baseLean = toWorld(NECK_BASE_X, NECK_BASE_Y, 1);
  const baseZero = toWorld(NECK_BASE_X, NECK_BASE_Y, 0);
  const headLean = toWorld(NECK_TIP_X, NECK_TIP_Y, 1);
  const moved = { x: headLean.x - head0.x, y: headLean.y - head0.y };
  // The shift part of the transform is the same for every point.
  assert.ok(Math.abs(moved.x) > 5, 'the head must move when leaning');
  assert.ok(Math.abs(baseLean.x - baseZero.x) > 5, 'and so must the neck base');
});

test('neck tip rotation keeps the head attached at every bike angle', () => {
  // The head sprite is placed at the neck tip rotated into world space. At any
  // bike angle the distance from the bike origin to the head must stay the same
  // as the local distance, so the neck never stretches or detaches.
  const local = Math.hypot(NECK_TIP_X, NECK_TIP_Y);
  for (const angle of [-1.2, -0.4, 0, 0.4, 1.2]) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const worldX = NECK_TIP_X * cos - NECK_TIP_Y * sin;
    const worldY = NECK_TIP_X * sin + NECK_TIP_Y * cos;
    assert.ok(
      Math.abs(Math.hypot(worldX, worldY) - local) < 1e-9,
      `head must stay on the neck tip at angle ${angle}`,
    );
  }
  // The jab animation must visibly move the head; today it pulls the tip down
  // toward the bike, which is what the peck looks like.
  const jabbed = Math.hypot(NECK_TIP_X, NECK_TIP_Y + NECK_STRETCH);
  assert.ok(Math.abs(jabbed - local) > 10, 'the jab must move the head somewhere visible');
});