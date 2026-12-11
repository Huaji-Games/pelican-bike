/**
 * Deterministic endless terrain. Nothing here allocates per frame: ground
 * height, chasms and background props are all pure functions of world x, so a
 * run can be replayed from its seed and tests never depend on wall time.
 */

export const VIEW_TOP = 2;
export const HORIZON = 11;
export const GROUND_BASE = 16;
export const MIN_GROUND = 14;
export const MAX_GROUND = 18;
export const FIRST_GAP = 900;

/** Cheap integer hash in [0,1). Stable across platforms. */
export function hash(value: number, salt = 0): number {
  let h = Math.imul((value | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ (salt | 0);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Gap {
  start: number;
  width: number;
}

/** One chasm every two or three chunks; width stays jumpable. */
export function gapAt(wx: number): Gap | null {
  if (wx < FIRST_GAP) return null;
  const chunk = Math.floor(wx / 620);
  const h = Math.floor(hash(chunk, 0x51ed) * 1_000_000);
  if (h % 100 >= 34) return null;
  const start = chunk * 620 + 150 + (h >>> 8) % 240;
  const width = 6 + (h >>> 16) % 5;
  return { start, width };
}

export function inGap(wx: number): boolean {
  const gap = gapAt(wx);
  return gap !== null && wx >= gap.start && wx < gap.start + gap.width;
}

/** True when the whole [wx, wx+width] span sits on solid ground. */
export function solidSpan(wx: number, width: number): boolean {
  const from = Math.floor(wx) - 3;
  const to = Math.ceil(wx + width) + 3;
  for (let x = from; x <= to; x += 1) if (inGap(x)) return false;
  return true;
}

/**
 * Float ground height in rows. Bigger is lower on screen. `null` means a
 * chasm. Sine layers are cheap and smooth, which keeps the bike glued to the
 * surface instead of stair-stepping.
 */
export function groundHeight(wx: number): number | null {
  if (inGap(wx)) return null;
  const wobble =
    Math.sin(wx * 0.019 + 0.6) * 1.15 +
    Math.sin(wx * 0.0067 + 2.4) * 0.95 +
    Math.sin(wx * 0.051 + 1.1) * 0.28;
  const row = GROUND_BASE + wobble;
  return Math.max(MIN_GROUND, Math.min(MAX_GROUND, row));
}

/** Positive slope means the ground drops away (downhill, faster). */
export function groundSlope(wx: number): number {
  const here = groundHeight(wx);
  const ahead = groundHeight(wx + 4);
  if (here === null || ahead === null) return 0;
  return (ahead - here) / 4;
}
