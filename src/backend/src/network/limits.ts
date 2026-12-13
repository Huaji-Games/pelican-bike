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

/** Sliding windows keyed by IP, shared across socket lifetimes. */
export class KeyedSlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();
  // Spoofed forwarding headers could otherwise create unbounded keys. Keep the
  // map bounded and evict the oldest bucket when the cap is reached.
  private readonly maxBuckets: number;

  constructor(
    private readonly limit: WindowLimit,
    private readonly now: () => number = Date.now,
    maxBuckets = 10_000,
  ) {
    this.maxBuckets = Math.max(1, maxBuckets);
  }

  allow(key: string): boolean {
    const now = this.now();
    const hits = this.buckets.get(key) ?? [];
    const cutoff = now - this.limit.windowMs;
    let keep = 0;
    while (keep < hits.length && hits[keep] <= cutoff) keep += 1;
    if (keep > 0) hits.splice(0, keep);
    if (hits.length >= this.limit.max) {
      this.buckets.set(key, hits);
      return false;
    }
    if (!this.buckets.has(key) && this.buckets.size >= this.maxBuckets) {
      this.evict(cutoff);
    }
    hits.push(now);
    this.buckets.set(key, hits);
    return true;
  }

  private evict(cutoff: number): void {
    for (const [key, hits] of this.buckets) {
      if (hits.length === 0 || hits[hits.length - 1] <= cutoff) this.buckets.delete(key);
    }
    let overflow = this.buckets.size - this.maxBuckets + 1;
    for (const key of this.buckets.keys()) {
      if (overflow <= 0) break;
      this.buckets.delete(key);
      overflow -= 1;
    }
  }
}

/**
 * These defaults are intentionally very generous: normal play never comes
 * close, but a scripted socket still cannot spin the room manager forever.
 * Raise them here if a legitimate client ever hits `rate_limited`.
 */
export const defaultRateLimits = {
  // 300 handshakes/s per client key. A reverse proxy that does not forward
  // X-Forwarded-For makes every rider share one key, so keep this high.
  connect: { max: 3000, windowMs: 10_000 },
  create: { max: 300, windowMs: 10_000 },
  join: { max: 600, windowMs: 10_000 },
  lifecycle: { max: 3000, windowMs: 10_000 },
  // 40 input events per frame at 60 fps.
  input: { max: 2400, windowMs: 1_000 },
} satisfies Record<string, WindowLimit>;

export type RateLimitName = keyof typeof defaultRateLimits;
export type RateLimitOverrides = Partial<Record<RateLimitName, Partial<WindowLimit>>>;

export function resolveRateLimit(
  name: RateLimitName,
  overrides: RateLimitOverrides | undefined,
): WindowLimit {
  return { ...defaultRateLimits[name], ...overrides?.[name] };
}
