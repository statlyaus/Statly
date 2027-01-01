import { useCallback, useEffect, useRef, useState } from 'react';

import { useLiveRefresh } from '@/components/league/matchups/useLiveRefresh';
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
  // Only the latest request may update the page.
  const latestRequestRef = useRef(0);

  /** A background refresh keeps what is on screen while it loads and if it fails. */
  const load = useCallback(
    ({ background = false }: { background?: boolean } = {}) => {
      const requestId = ++latestRequestRef.current;
      const isLatest = () => requestId === latestRequestRef.current;
      const leaguePath = `/api/leagues/${encodeURIComponent(leagueId)}`;
      const showRound = (snapshot: ReturnType<typeof parseRoundSnapshot>) => {
        if (!isLatest() || (background && !snapshot)) return;
        setState(snapshot ? { status: 'ready', snapshot } : { status: 'failed', retrying: false });
      };
      const showStandings = (data: StandingsData | null) => {
        if (isLatest() && (data || !background)) setStandings(data);
      };
      authenticatedFetch(`${leaguePath}/matchups`, {}, currentUserId)
        .then(async (response) => {
          const payload = (await response.json().catch(() => null)) as unknown;
          showRound(response.ok ? parseRoundSnapshot(payload, currentMemberId) : null);
        })
        .catch(() => showRound(null));
      authenticatedFetch(`${leaguePath}/standings`, {}, currentUserId)
        .then(async (response) => {
          const payload = (await response.json().catch(() => null)) as {
            success?: boolean;
            data?: StandingsData;
          } | null;
          const data = payload?.data;
          showStandings(
            response.ok && payload?.success && Array.isArray(data?.teams) ? data : null
          );
        })
        .catch(() => showStandings(null));
    },
    [leagueId, currentUserId, currentMemberId]
  );
  const retry = useCallback(() => {
    setState((current) => (current.status === 'failed' ? { ...current, retrying: true } : current));
    load();
  }, [load]);

  useEffect(() => {
    // Whatever was asked for before belongs to another league or coach.
    latestRequestRef.current += 1;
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
    if (!initialOverview) setState({ status: 'loading' });
    load();
  }, [currentUserId, initialOverview, load]);

  const isLive =
    Boolean(standings?.liveRound) ||
    (state.status === 'ready' && state.snapshot.matchup?.status === 'LIVE');
  // A page opened before the round starts turns live by itself; nothing is requested until then.
  // A bye stays SCHEDULED for good.
  const matchup = state.status === 'ready' ? state.snapshot.matchup : null;
  const startsAt = matchup?.status === 'SCHEDULED' && !matchup.byeMember ? matchup.startsAt : null;
  useLiveRefresh((isLive || startsAt !== null) && Boolean(currentUserId), () => {
    if (isLive || (startsAt !== null && Date.now() >= Date.parse(startsAt))) {
      load({ background: true });
    }
  });

  return { state, standings, retry };
}
