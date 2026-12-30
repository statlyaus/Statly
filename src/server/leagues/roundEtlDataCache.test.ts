import { describe, expect, it, vi } from 'vitest';

import {
  createRoundEtlDataCache,
  getCurrentRoundEtlDataCache,
  readWithRoundEtlDataCache,
  withRoundEtlDataCache,
  type CachedRoundEtlData,
} from './roundEtlDataCache';

const okResult: CachedRoundEtlData = {
  statsResult: { ok: true, stats: [] },
  matchesResult: { ok: true, matches: [] },
  playerIdByEtlId: new Map(),
};

describe('roundEtlDataCache', () => {
  it('memoizes successful reads per season and round across callers', async () => {
    const cache = createRoundEtlDataCache();
    const loader = vi.fn(async () => okResult);

    const first = await readWithRoundEtlDataCache(2026, 5, loader, cache);
    const second = await readWithRoundEtlDataCache(2026, 5, loader, cache);
    const otherRound = await readWithRoundEtlDataCache(2026, 6, loader, cache);

    expect(first).toBe(okResult);
    expect(second).toBe(okResult);
    expect(otherRound).toBe(okResult);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('scopes memoization automatically inside withRoundEtlDataCache', async () => {
    const loader = vi.fn(async () => okResult);

    expect(getCurrentRoundEtlDataCache()).toBeUndefined();

    await withRoundEtlDataCache(async () => {
      expect(getCurrentRoundEtlDataCache()).toBeInstanceOf(Map);
      await readWithRoundEtlDataCache(2026, 5, loader);
      await readWithRoundEtlDataCache(2026, 5, loader);
    });

    expect(getCurrentRoundEtlDataCache()).toBeUndefined();
    expect(loader).toHaveBeenCalledTimes(1);

    // A new sweep gets a fresh cache.
    await withRoundEtlDataCache(async () => {
      await readWithRoundEtlDataCache(2026, 5, loader);
    });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('evicts non-ok results so transient Firestore failures are retried', async () => {
    const cache = createRoundEtlDataCache();
    const failedResult: CachedRoundEtlData = {
      statsResult: { ok: false, error: new Error('firestore unavailable') },
      matchesResult: { ok: true, matches: [] },
      playerIdByEtlId: new Map(),
    };
    const loader = vi.fn<() => Promise<CachedRoundEtlData>>();
    loader.mockResolvedValueOnce(failedResult).mockResolvedValueOnce(okResult);

    await expect(readWithRoundEtlDataCache(2026, 5, loader, cache)).resolves.toBe(failedResult);
    await expect(readWithRoundEtlDataCache(2026, 5, loader, cache)).resolves.toBe(okResult);
    await expect(readWithRoundEtlDataCache(2026, 5, loader, cache)).resolves.toBe(okResult);

    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('evicts rejected promises and calls loader directly when cache is omitted', async () => {
    const cache = createRoundEtlDataCache();
    const loader = vi.fn<() => Promise<CachedRoundEtlData>>();
    loader
      .mockRejectedValueOnce(new Error('network reset'))
      .mockResolvedValueOnce(okResult)
      .mockResolvedValueOnce(okResult);

    await expect(readWithRoundEtlDataCache(2026, 5, loader, cache)).rejects.toThrow(
      'network reset'
    );
    await expect(readWithRoundEtlDataCache(2026, 5, loader, cache)).resolves.toBe(okResult);
    await expect(readWithRoundEtlDataCache(2026, 5, loader)).resolves.toBe(okResult);

    expect(loader).toHaveBeenCalledTimes(3);
  });
});
