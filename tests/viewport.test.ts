/**
 * Viewport classification drives the whole mobile layout, and it is pure, so it
 * is cheap to pin down. The rule that matters: a phone held upright rotates the
 * shell to its long edge, because many users keep the OS rotation lock on and an
 * "please rotate" overlay would trap them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyViewport,
  EXIT_ZONE,
  inExitCorner,
  isRotated,
  longEdge,
  MIN_VIEW_ZOOM,
  shellSize,
  shellTransform,
  shortEdge,
  TARGET_VIEW_HEIGHT,
  viewZoom,
} from '../src/frontend/src/lib/ui/viewport';

test('a phone held upright rotates to its long edge', () => {
  const info = classifyViewport(390, 844); // iPhone-ish, portrait
  assert.equal(info.isPhone, true);
  assert.equal(info.isPortrait, true);
  assert.equal(info.mode, 'rotated');
  assert.equal(isRotated(info), true);

  const size = shellSize(info);
  assert.equal(size.width, 844, 'the logical width must be the long edge');
  assert.equal(size.height, 390, 'and the logical height the short edge');
});

test('a phone already turned sideways is not rotated again', () => {
  const info = classifyViewport(844, 390);
  assert.equal(info.isPhone, true);
  assert.equal(info.isPortrait, false);
  assert.equal(info.mode, 'landscape');
  assert.deepEqual(shellSize(info), { width: 844, height: 390 });
});

test('a desktop screen is never rotated, even when the window is tall', () => {
  // A narrow but tall window on a big monitor: short edge is well over the phone
  // threshold, so it must keep the normal layout.
  const info = classifyViewport(900, 1400);
  assert.equal(info.isPhone, false);
  assert.equal(info.mode, 'landscape');
  assert.deepEqual(shellSize(info), { width: 900, height: 1400 });
});

test('the rotation transform puts the box back on screen', () => {
  const info = classifyViewport(390, 844);
  // Rotating clockwise about the top-left corner drops the box into x in
  // [-short, 0], so it is translated right by the *short* edge (390), not the
  // long one. Using the long edge shifted everything off the right of the
  // screen by long - short = 454px.
  assert.equal(shellTransform(info), 'translate(390px, 0) rotate(90deg)');
  // Landscape needs no transform at all.
  assert.equal(shellTransform(classifyViewport(844, 390)), undefined);
});

test('the logical shell box is the device footprint once turned', () => {
  // The box is laid out long x short and then turned 90 degrees, so its
  // on-screen footprint is short x long - exactly the device. If the box and the
  // canvas disagree, everything drawn inside is stretched: the wheels come out
  // as ellipses.
  for (const [w, h] of [[390, 844], [375, 667], [412, 915]] as const) {
    const info = classifyViewport(w, h);
    assert.equal(info.mode, 'rotated');
    const size = shellSize(info);
    assert.equal(size.width, h, 'logical width must be the long edge');
    assert.equal(size.height, w, 'logical height must be the short edge');
  }
});

test('the edge helpers are symmetric', () => {
  assert.equal(longEdge(390, 844), 844);
  assert.equal(longEdge(844, 390), 844);
  assert.equal(shortEdge(390, 844), 390);
  assert.equal(shortEdge(844, 390), 390);
});

test('a 4:3 tablet in portrait is tall enough to count as portrait but is not a phone', () => {
  // 1024x1366 iPad: the short edge is 1024, above the phone threshold, so it
  // keeps the normal layout rather than being rotated.
  const info = classifyViewport(1024, 1366);
  assert.equal(info.isPhone, false);
  assert.equal(info.isPortrait, true);
  assert.equal(info.mode, 'landscape');
});

test('a short canvas zooms out so the phone sees a comparable slice of course', () => {
  // A rotated phone's logical height is its short edge, ~390. Unzoomed it would
  // show only 390 world units, roughly a third of what a desktop shows.
  const phone = viewZoom(390);
  assert.ok(phone < 1, 'a short viewport must zoom out');
  assert.ok(phone >= MIN_VIEW_ZOOM, 'and never below the floor');
  // The point of the zoom: more course across than the raw canvas height.
  assert.ok(390 / phone > 390 * 1.4, `zoom ${phone} only widened the view to ${(390 / phone).toFixed(0)}`);

  // A viewport shorter than the floor allows still bottoms out there.
  assert.equal(viewZoom(200), MIN_VIEW_ZOOM);

  // Mid-size viewport: partial zoom-out.
  const mid = viewZoom(560);
  assert.ok(mid > MIN_VIEW_ZOOM && mid < 1);
  assert.ok(Math.abs(560 / mid - TARGET_VIEW_HEIGHT) < .01, 'it should land on the target view height');
});

test('a desktop canvas is left at zoom 1', () => {
  assert.equal(viewZoom(1080), 1);
  assert.equal(viewZoom(2160), 1, 'a tall window must not zoom in');
});

test('a zero-height canvas does not divide by zero', () => {
  // Phaser reports height 0 on the very first resize, before it has measured.
  assert.equal(viewZoom(0), 1);
});

test('the exit corner is reachable in landscape', () => {
  const info = classifyViewport(1280, 720);
  // Top-right corner of the screen.
  assert.equal(inExitCorner(1280 - 10, 10, info), true);
  // The rest of the screen is gesture territory.
  assert.equal(inExitCorner(200, 200, info), false);
  assert.equal(inExitCorner(1280 - 10, 200, info), false, 'right edge but not the top strip');
  assert.equal(inExitCorner(200, 10, info), false, 'top strip but not the right edge');
});

test('the exit corner follows the rotation on a portrait phone', () => {
  // 390 wide x 844 tall, portrait: the shell is rotated, so the logical top-right
  // corner (the exit button) is drawn at the device's bottom-right.
  const info = classifyViewport(390, 844);
  assert.equal(info.mode, 'rotated');

  // The rotated logical top-right corner, in device coordinates.
  assert.equal(inExitCorner(390 - 10, 844 - 10, info), true, 'bottom-right of the device');
  // The device's physical top-right is the logical *bottom*-right: gesture area.
  assert.equal(inExitCorner(390 - 10, 10, info), false);
  // The centre is always gesture area.
  assert.equal(inExitCorner(195, 422, info), false);
});

test('the exit zone boundary is exact', () => {
  const info = classifyViewport(1280, 720);
  assert.equal(inExitCorner(1280 - EXIT_ZONE, EXIT_ZONE - 1, info), false, 'boundary is exclusive');
  assert.equal(inExitCorner(1280 - EXIT_ZONE + 1, EXIT_ZONE - 1, info), true);
});
