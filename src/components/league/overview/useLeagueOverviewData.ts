import { useCallback, useEffect, useState } from 'react';

import type { StandingsData } from '@/components/league/standings/standingsFormat';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

import {
  parseRoundSnapshot,
  type LeagueOverviewSnapshot,
  type SnapshotState,
} from './overviewSnapshot';

// Page data that has been shown. Opening the tab again shows it at once, then reads fresh data.
const shownOverviews = new WeakSet<LeagueOverviewSnapshot>();

interface LeagueOverviewDataOptions {
  leagueId: string;
  currentUserId: string | undefined;
  currentMemberId: string | undefined;
  initialOverview: LeagueOverviewSnapshot | null;
}

/** The viewer's round and the league ladder: what came with the page first, the API after that. */
export function useLeagueOverviewData({
  leagueId,
  currentUserId,
  currentMemberId,
  initialOverview,
}: LeagueOverviewDataOptions) {
  const [state, setState] = useState<SnapshotState>(() =>
    initialOverview ? { status: 'ready', snapshot: initialOverview.round } : { status: 'loading' }
  );
  // The ladder comes from the Standings read model, so it matches the Standings tab exactly.
  const [standings, setStandings] = useState<StandingsData | null>(
    initialOverview?.standings ?? null
  );
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    if (!currentUserId) {
      setState({ status: 'signed-out' });
      setStandings(null);
      return;
    }
    if (initialOverview && !shownOverviews.has(initialOverview)) {
      shownOverviews.add(initialOverview);
      setState({ status: 'ready', snapshot: initialOverview.round });
      setStandings(initialOverview.standings);
      return;
    }

    let cancelled = false;
    const leaguePath = `/api/leagues/${encodeURIComponent(leagueId)}`;
    setState((current) => {
      if (current.status === 'failed') return { ...current, retrying: true };
      return initialOverview ? current : { status: 'loading' };
    });
    authenticatedFetch(`${leaguePath}/matchups`, {}, currentUserId)
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as unknown;
        const snapshot = response.ok ? parseRoundSnapshot(payload, currentMemberId) : null;
        if (!cancelled)
          setState(
            snapshot ? { status: 'ready', snapshot } : { status: 'failed', retrying: false }
          );
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'failed', retrying: false });
      });
    authenticatedFetch(`${leaguePath}/standings`, {}, currentUserId)
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: StandingsData;
        } | null;
        const data =
          response.ok && payload?.success && Array.isArray(payload.data?.teams)
            ? payload.data
            : null;
        if (!cancelled) setStandings(data ?? null);
      })
      .catch(() => {
        if (!cancelled) setStandings(null);
      });
    return () => {
      cancelled = true;
    };
  }, [leagueId, currentUserId, currentMemberId, initialOverview, attempt]);

  return { state, standings, retry };
}
