import type { Biome } from '@pelicant/shared';

/**
 * Which pursuer belongs to a course. A course is one place, so this is decided
 * by the map theme once instead of fading between a tsunami and a wolf halfway
 * through the run.
 */
export function chaserAppearance(biome: Biome) {
  const forest = biome === 'forest' ? 1 : 0;
  return { wave: 1 - forest, wolf: forest, label: forest ? '凶狼' : '海啸' };
}
