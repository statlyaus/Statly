/**
 * Bounded, self-pruning in-memory sliding-window rate limiter used by the Socket.IO server when
 * Redis is unavailable. Caps memory growth during Redis outages by removing expired IP entries and
 * evicting the oldest entries when the map reaches `maxEntries`.
 */
export interface BoundedRateLimitFallbackOptions {
  /** Maximum distinct client keys retained simultaneously. */
  maxEntries?: number;
}

const DEFAULT_MAX_ENTRIES = 10_000;

export class BoundedRateLimitFallback {
  private readonly entries = new Map<string, number[]>();
  private readonly maxEntries: number;
  private lastPrunedAt = 0;

  constructor(options: BoundedRateLimitFallbackOptions = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
  }

  /**
   * Records a request timestamp for `key` within `windowMs` and returns the request count in the
   * current sliding window.
   */
  record(key: string, now: number, windowMs: number): number {
    if (now - this.lastPrunedAt >= windowMs) {
      this.prune(now, windowMs);
    }

    const existing = this.entries.get(key);
    const recent = existing ? existing.filter((time) => now - time < windowMs) : [];
    recent.push(now);

    // Refresh insertion order so eviction drops the stalest keys first.
    if (existing) {
      this.entries.delete(key);
    }
    this.entries.set(key, recent);

    if (this.entries.size > this.maxEntries) {
      this.prune(now, windowMs);
      while (this.entries.size > this.maxEntries) {
        const oldestKey = this.entries.keys().next().value;
        if (oldestKey === undefined) break;
        this.entries.delete(oldestKey);
      }
    }

    return recent.length;
  }

  /** Drops entries whose timestamps have all fallen outside `windowMs`. */
  prune(now: number, windowMs: number): number {
    this.lastPrunedAt = now;
    let removed = 0;
    for (const [key, timestamps] of this.entries) {
      const recent = timestamps.filter((time) => now - time < windowMs);
      if (recent.length === 0) {
        this.entries.delete(key);
        removed += 1;
      } else if (recent.length !== timestamps.length) {
        this.entries.set(key, recent);
      }
    }
    return removed;
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}
