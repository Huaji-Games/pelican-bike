/** Smooth coastal-to-forest blend centered on the course midpoint. */
export function forestBlend(progress: number): number {
  const t = Math.max(0, Math.min(1, (progress - 0.45) / 0.1));
  return t * t * (3 - 2 * t);
}
