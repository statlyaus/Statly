import { AsyncLocalStorage } from 'node:async_hooks';

import type { ETLRoundMatchesResult, ETLRoundPlayerStatsResult } from '@/lib/etlIntegration';

export interface CachedRoundEtlData {
  statsResult: ETLRoundPlayerStatsResult;
  matchesResult: ETLRoundMatchesResult;
  /** Reviewed Footywire links of the stat rows: ETL player id to Statly player id. */
  playerIdByEtlId: ReadonlyMap<string, string>;
}

/**
 * Per-run memoization map keyed by `${season}:${round}` so scheduled scoring sweeps across N
 * active leagues read PostgreSQL `AflMatch` and `PlayerMatchStat` once per AFL round instead of
 * N times. Failed reads are evicted so transient errors do not poison subsequent leagues.
 */
export type RoundEtlDataCache = Map<string, Promise<CachedRoundEtlData>>;

const roundEtlDataCacheStorage = new AsyncLocalStorage<RoundEtlDataCache>();

export function createRoundEtlDataCache(): RoundEtlDataCache {
  return new Map();
}

export function getCurrentRoundEtlDataCache(): RoundEtlDataCache | undefined {
  return roundEtlDataCacheStorage.getStore();
}

export function withRoundEtlDataCache<T>(
  work: () => Promise<T>,
  cache: RoundEtlDataCache = getCurrentRoundEtlDataCache() ?? createRoundEtlDataCache()
): Promise<T> {
  return roundEtlDataCacheStorage.run(cache, work);
}

export function readWithRoundEtlDataCache(
  season: number,
  round: number,
  loader: () => Promise<CachedRoundEtlData>,
  cache: RoundEtlDataCache | undefined = getCurrentRoundEtlDataCache()
): Promise<CachedRoundEtlData> {
  if (!cache) return loader();

  const key = `${season}:${round}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const pending = loader().then((result) => {
    if (!result.statsResult.ok || !result.matchesResult.ok) {
      cache.delete(key);
    }
    return result;
  });
  pending.catch(() => {
    cache.delete(key);
  });
  cache.set(key, pending);
  return pending;
}
