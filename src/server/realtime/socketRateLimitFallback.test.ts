import { describe, expect, it } from 'vitest';

import { BoundedRateLimitFallback } from './socketRateLimitFallback';

describe('BoundedRateLimitFallback', () => {
  it('tracks sliding window counts and drops expired timestamps', () => {
    const limiter = new BoundedRateLimitFallback({ maxEntries: 100 });
    const windowMs = 60_000;

    expect(limiter.record('1.2.3.4', 1_000, windowMs)).toBe(1);
    expect(limiter.record('1.2.3.4', 2_000, windowMs)).toBe(2);
    expect(limiter.record('1.2.3.4', 61_500, windowMs)).toBe(2);
    expect(limiter.record('1.2.3.4', 125_000, windowMs)).toBe(1);
  });

  it('prunes expired keys when the window advances', () => {
    const limiter = new BoundedRateLimitFallback({ maxEntries: 100 });
    const windowMs = 10_000;

    limiter.record('10.0.0.1', 1_000, windowMs);
    limiter.record('10.0.0.2', 2_000, windowMs);
    expect(limiter.size).toBe(2);

    limiter.record('10.0.0.3', 20_000, windowMs);
    expect(limiter.size).toBe(1);
  });

  it('evicts the stalest entries when maxEntries is exceeded', () => {
    const limiter = new BoundedRateLimitFallback({ maxEntries: 2 });
    const windowMs = 60_000;

    limiter.record('ip-1', 1_000, windowMs);
    limiter.record('ip-2', 2_000, windowMs);
    // Touch ip-1 so ip-2 becomes the stalest key.
    expect(limiter.record('ip-1', 3_000, windowMs)).toBe(2);
    limiter.record('ip-3', 4_000, windowMs);

    expect(limiter.size).toBe(2);
    // ip-1 retained its earlier hits; ip-2 was evicted and starts fresh at 1.
    expect(limiter.record('ip-1', 5_000, windowMs)).toBe(3);
    expect(limiter.record('ip-2', 6_000, windowMs)).toBe(1);
  });

  it('clears all tracked entries', () => {
    const limiter = new BoundedRateLimitFallback();
    limiter.record('ip-1', 1_000, 60_000);
    expect(limiter.size).toBe(1);

    limiter.clear();
    expect(limiter.size).toBe(0);
  });
});
