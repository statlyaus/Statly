// Custom React hook for consuming live ETL data
// Place this in src/hooks/useLiveData.ts

import { useState, useEffect, useCallback, useRef } from 'react';
import { type ETLPlayerStats, type ETLMatch, type LegacyPlayerStat } from '@/lib/etlIntegration';
import type { LiveMatchData } from '@/app/api/matches/live/route';
import { isAbortError } from '@/lib/utils';

/**
 * The ETL reads live stats about every 10 minutes during a game. Nothing new for twice that means
 * the feed is behind, so the Match Centre stops calling the scores live.
 */
export const LIVE_DATA_STALE_MINUTES = 20;

interface LiveDataState {
  playerStats: LegacyPlayerStat[]; // Legacy format for compatibility
  rawPlayerStats: ETLPlayerStats[];
  liveMatches: ETLMatch[];
  isLive: boolean;
  lastUpdate: string | null;
  minutesSinceUpdate: number | null;
  /** A game is in progress but the newest stat is older than LIVE_DATA_STALE_MINUTES. */
  isStale: boolean;
  isLoading: boolean;
  error: string | null;
}

interface UseLiveDataOptions {
  enablePolling?: boolean;
  pollingInterval?: number; // in milliseconds
  transformToLegacy?: boolean;
}

export interface UseLiveDataResult extends LiveDataState {
  refresh: () => void;
}

export function useLiveData(options: UseLiveDataOptions = {}): UseLiveDataResult {
  const {
    enablePolling = true,
    pollingInterval = 30000, // 30 seconds default
    transformToLegacy = true,
  } = options;

  const [state, setState] = useState<LiveDataState>({
    playerStats: [],
    rawPlayerStats: [],
    liveMatches: [],
    isLive: false,
    lastUpdate: null,
    minutesSinceUpdate: null,
    isStale: false,
    isLoading: true,
    error: null,
  });

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  // Set once the first read settles, success or not, so only that read shows loading.
  const firstReadSettledRef = useRef(false);

  const fetchData = useCallback(async () => {
    // Abort any in-flight request before starting a new one
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      // Only a page with nothing loaded yet shows loading. A background poll keeps the scores and
      // the status on screen, and an error stays up until a read succeeds, so the live status
      // does not flicker every 30 seconds.
      if (!firstReadSettledRef.current) setState((prev) => ({ ...prev, isLoading: true }));

      // One authenticated server read backed by PostgreSQL (`afl_matches` and `player_match_stats`).
      const [{ fetchApi }, { transformToLegacyPlayerStats }] = await Promise.all([
        import('@/lib/api'),
        import('@/lib/etlIntegration'),
      ]);
      const response: unknown = await fetchApi('matches/live', { signal: controller.signal });
      const data = (response as { data?: Partial<LiveMatchData> } | null)?.data;
      if (!data || !Array.isArray(data.matches) || !Array.isArray(data.stats)) {
        throw new Error('Live match data response was not understood');
      }
      const rawStats = data.stats;
      const matches = data.matches;
      const lastUpdate = data.lastUpdate ?? null;
      const minutesSinceUpdate = lastUpdate
        ? Math.floor((Date.now() - new Date(lastUpdate).getTime()) / 60000)
        : null;
      const freshness = {
        isLive: matches.length > 0,
        lastUpdate,
        minutesSinceUpdate,
        isStale:
          matches.length > 0 &&
          minutesSinceUpdate !== null &&
          minutesSinceUpdate >= LIVE_DATA_STALE_MINUTES,
      };

      const playerStats = transformToLegacy ? transformToLegacyPlayerStats(rawStats) : [];

      if (!mountedRef.current || controller.signal.aborted) return;

      firstReadSettledRef.current = true;
      setState({
        playerStats,
        rawPlayerStats: rawStats,
        liveMatches: matches,
        isLive: freshness.isLive,
        lastUpdate: freshness.lastUpdate,
        minutesSinceUpdate: freshness.minutesSinceUpdate,
        isStale: freshness.isStale,
        isLoading: false,
        error: null,
      });
    } catch (error) {
      // A superseded request that fails late must not overwrite the newer one's result.
      if (!mountedRef.current || controller.signal.aborted || isAbortError(error)) return;
      firstReadSettledRef.current = true;
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: error instanceof Error ? error.message : 'Failed to fetch live data',
      }));
    }
  }, [transformToLegacy]);

  useEffect(() => {
    mountedRef.current = true;
    // Initial fetch
    void fetchData();

    // Set up polling if enabled
    let interval: NodeJS.Timeout | undefined;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchData();
      }
    };
    if (enablePolling) {
      interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
          return;
        }
        void fetchData();
      }, pollingInterval);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
    }

    return () => {
      mountedRef.current = false;
      if (abortRef.current) abortRef.current.abort();
      if (interval) clearInterval(interval);
      if (enablePolling && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [fetchData, enablePolling, pollingInterval]);

  const refresh = useCallback(() => {
    void fetchData();
  }, [fetchData]);

  return {
    ...state,
    refresh,
  };
}
