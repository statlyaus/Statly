// Custom React hook for consuming live ETL data
// Place this in src/hooks/useLiveData.ts

import { useState, useEffect, useCallback, useRef } from 'react';
import { type ETLPlayerStats, type ETLMatch, type LegacyPlayerStat } from '@/lib/etlIntegration';
import type { LiveMatchData } from '@/app/api/matches/live/route';
import { isAbortError } from '@/lib/utils';

interface LiveDataState {
  playerStats: LegacyPlayerStat[]; // Legacy format for compatibility
  rawPlayerStats: ETLPlayerStats[];
  liveMatches: ETLMatch[];
  isLive: boolean;
  lastUpdate: string | null;
  minutesSinceUpdate: number | null;
  isLoading: boolean;
  error: string | null;
}

interface UseLiveDataOptions {
  enablePolling?: boolean;
  pollingInterval?: number; // in milliseconds
  transformToLegacy?: boolean;
}

export function useLiveData(options: UseLiveDataOptions = {}) {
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
    isLoading: true,
    error: null,
  });

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const fetchData = useCallback(async () => {
    try {
      // Abort any in-flight request before starting a new one
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setState((prev) => ({ ...prev, isLoading: true, error: null }));

      // One authenticated server read. The browser Firestore SDK may not read
      // `player_match_stats`, so reading it here failed for every user.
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
      const freshness = {
        isLive: matches.length > 0,
        lastUpdate,
        minutesSinceUpdate: lastUpdate
          ? Math.floor((Date.now() - new Date(lastUpdate).getTime()) / 60000)
          : null,
      };

      const playerStats = transformToLegacy ? transformToLegacyPlayerStats(rawStats) : [];

      if (!mountedRef.current || controller.signal.aborted) return;

      setState({
        playerStats,
        rawPlayerStats: rawStats,
        liveMatches: matches,
        isLive: freshness.isLive,
        lastUpdate: freshness.lastUpdate,
        minutesSinceUpdate: freshness.minutesSinceUpdate,
        isLoading: false,
        error: null,
      });
    } catch (error) {
      if (!mountedRef.current || isAbortError(error)) return;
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
