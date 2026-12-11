/**
 * Pure viewport geometry for the mobile layout. No runes here, so this module
 * can be imported from tests and from plain TypeScript.
 *
 * Phones are almost always held in portrait, and many users keep the OS rotation
 * lock on, so a "please rotate your phone" overlay would simply trap them. The
 * game is therefore laid out in landscape itself: on a phone held upright the
 * whole game shell is rotated 90 degrees and sized to the long edge, so the
 * rider always gets the widest possible view of the course without touching a
 * setting.
 *
 * Everything is derived from the live viewport rather than a user agent: a small
 * window on a desktop should not be treated as a phone.
 */

/** Anything whose short edge is below this (CSS px) is a touch-first device. */
const PHONE_MAX_SHORT_EDGE = 820;
/** A phone is treated as portrait when it is at least this much taller. */
const PORTRAIT_RATIO = 1.05;

export type ViewportMode =
  /** Normal landscape / desktop layout, nothing rotated. */
  | 'landscape'
  /** Phone held upright: the shell is rotated and sized to the long edge. */
  | 'rotated';

export interface ViewportInfo {
  mode: ViewportMode;
  /** CSS pixels of the live viewport. */
  width: number;
  height: number;
  /** True for a small touch screen (drives the big-text mobile HUD). */
  isPhone: boolean;
  /** True while the device is physically portrait. */
  isPortrait: boolean;
}

export const longEdge = (width: number, height: number): number => Math.max(width, height);
export const shortEdge = (width: number, height: number): number => Math.min(width, height);

export function classifyViewport(width: number, height: number): ViewportInfo {
  const isPhone = shortEdge(width, height) <= PHONE_MAX_SHORT_EDGE;
  const isPortrait = height > width * PORTRAIT_RATIO;
  // Only a phone held upright is rotated. A tall desktop window keeps the normal
  // layout: turning a mouse-driven screen would be disorienting and gains
  // nothing, because the canvas already resizes to the window.
  const mode: ViewportMode = isPhone && isPortrait ? 'rotated' : 'landscape';
  return { mode, width, height, isPhone, isPortrait };
}

/** Logical (post-rotation) size of the shell, in CSS pixels. */
export function shellSize(info: ViewportInfo): { width: number; height: number } {
  if (info.mode === 'rotated') {
    return { width: longEdge(info.width, info.height), height: shortEdge(info.width, info.height) };
  }
  return { width: info.width, height: info.height };
}

/**
 * CSS transform for the rotated shell, or `undefined` in landscape.
 *
 * The shell is laid out at `long edge x short edge` with its top-left at the
 * origin, then turned clockwise about that corner. For a point `(x, y)` the
 * rotation maps to `(-y, x)`, so the box lands in `x in [-H, 0]` where `H` is the
 * short edge - it slides off the left of the screen. Translating right by `H`
 * puts it back at `x in [0, H]`, which is exactly the device width.
 *
 * Using the viewport height (the long edge) instead of the short edge overshoots
 * by `long - short`, pushing the whole scene off the right of the screen.
 */
export function shellTransform(info: ViewportInfo): string | undefined {
  if (info.mode !== 'rotated') return undefined;
  const { height } = shellSize(info);
  return `translate(${height}px, 0) rotate(90deg)`;
}

/** True when the layout is being rendered sideways. */
export const isRotated = (info: ViewportInfo): boolean => info.mode === 'rotated';

/**
 * How much course the camera should show vertically, in world units.
 *
 * A desktop canvas is roughly 1080 tall, so it naturally shows about this much.
 * A phone in the rotated mobile layout is only ~390 logical pixels tall, and
 * without a zoom the camera would show just 390 world units - about a third of
 * the track ahead, with the bike filling a quarter of the screen.
 */
export const TARGET_VIEW_HEIGHT = 700;

/** Never zoom out further than this, or the course turns into a thumbnail. */
export const MIN_VIEW_ZOOM = 0.5;

/**
 * Camera zoom for a given canvas height.
 *
 * Zoom scales the world, so dividing the canvas height by the target height
 * gives the fraction to shrink by. Values above 1 are clamped away: a tall window
 * must keep the tight desktop framing rather than zooming in.
 */
export function viewZoom(canvasHeight: number): number {
  if (canvasHeight <= 0) return 1;
  return Math.min(1, Math.max(MIN_VIEW_ZOOM, canvasHeight / TARGET_VIEW_HEIGHT));
}

/** Size of the HUD exit button's reserved corner, in CSS pixels. */
export const EXIT_ZONE = 64;

/**
 * Is a touch at device (x, y) landing on the HUD exit button?
 *
 * The gesture surface is full-bleed, so this is what keeps the exit button
 * reachable on a phone: a rider must always be able to leave a match. The button
 * is laid out in the *logical* frame (top-right of the shell); when the shell is
 * rotated the logical frame is turned 90 degrees relative to the touch
 * coordinates, so the corner has to be mapped back before testing.
 *
 * The rotation maps logical `(lx, ly)` to device `(short - ly, lx)`, which
 * inverts to `lx = deviceY`, `ly = short - deviceX`.
 */
export function inExitCorner(
  deviceX: number,
  deviceY: number,
  info: ViewportInfo,
  zone = EXIT_ZONE,
): boolean {
  if (info.mode !== 'rotated') {
    return deviceX > info.width - zone && deviceY < zone;
  }
  const long = longEdge(info.width, info.height);
  const short = shortEdge(info.width, info.height);
  return deviceY > long - zone && short - deviceX < zone;
}
