/** A simple per-key sliding window used to keep socket events bounded. */
export interface WindowLimit {
  max: number;
  windowMs: number;
}

export class SlidingWindowLimiter {
  private hits: number[] = [];

  constructor(private readonly limit: WindowLimit, private readonly now: () => number = Date.now) {}

  allow(): boolean {
    const now = this.now();
    const cutoff = now - this.limit.windowMs;
    let keep = 0;
    while (keep < this.hits.length && this.hits[keep] <= cutoff) keep += 1;
    if (keep > 0) this.hits.splice(0, keep);
    if (this.hits.length >= this.limit.max) return false;
    this.hits.push(now);
    return true;
  }
}

/**
 * The defaults are deliberately generous for a single player but strict enough
 * that a scripted socket cannot spin the room manager or the physics queue.
 */
export const defaultRateLimits = {
  create: { max: 4, windowMs: 10_000 },
  join: { max: 8, windowMs: 10_000 },
  lifecycle: { max: 30, windowMs: 10_000 },
  input: { max: 120, windowMs: 1_000 },
} satisfies Record<string, WindowLimit>;

export type RateLimitName = keyof typeof defaultRateLimits;
export type RateLimitOverrides = Partial<Record<RateLimitName, Partial<WindowLimit>>>;

export function resolveRateLimit(
  name: RateLimitName,
  overrides: RateLimitOverrides | undefined,
): WindowLimit {
  return { ...defaultRateLimits[name], ...overrides?.[name] };
}
