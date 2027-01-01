'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/contexts/AuthContext';
import Alert from '@/components/ui/Alert';
import { buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import LeagueTabs from '@/components/league/LeagueTabs';
import type { LeagueOverviewSnapshot } from '@/components/league/overview/overviewSnapshot';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type {
  LeagueTradeCentreSnapshot,
  LeagueTradeDigest,
} from '@/server/leagues/trades/tradeContracts';
import type { MatchupReadModel } from '@/components/league/matchups/matchupTypes';
import type { WaiverBootstrapResponse } from '@/components/waivers/useLeagueWaivers';
import type { LeaguePlayersPreview } from '@/components/league/players/researchPreview';
import type { MyTeamData } from '@/components/league/myteam/myTeamHelpers';
import type { StandingsData } from '@/components/league/standings/standingsFormat';
import type { League, LeagueMember } from '@/types/leagues';

const LEAGUE_LOAD_ERROR = 'This league could not be loaded. Try again in a moment.';

interface Props {
  league: League | null;
  members: LeagueMember[];
  leagueId: string;
  initialUserId?: string | null;
  errorMsg?: string | null;
  initialTradeCentre?: LeagueTradeCentreSnapshot | null;
  initialTradeCentreError?: string | null;
  initialTradeDigest?: LeagueTradeDigest | null;
  initialOverview?: LeagueOverviewSnapshot | null;
  initialMatchups?: MatchupReadModel | null;
  initialStandings?: StandingsData | null;
  initialLineup?: MyTeamData | null;
  initialWaivers?: WaiverBootstrapResponse | null;
  initialPlayers?: Promise<LeaguePlayersPreview | null> | null;
  initialTab?: string;
}

export default function LeaguePageClient({
  league,
  members,
  leagueId,
  initialUserId,
  errorMsg,
  initialTradeCentre,
  initialTradeCentreError,
  initialTradeDigest,
  initialOverview,
  initialMatchups,
  initialStandings,
  initialLineup,
  initialWaivers,
  initialPlayers,
  initialTab,
}: Props) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  // The server's viewer stands in only until sign-in loads. After that, a sign-out or another account
  // (often from a second tab) means this page's data is someone else's: hide it and ask again.
  const currentUserId = user?.uid ?? (authLoading ? initialUserId : null) ?? undefined;
  const viewerChanged = Boolean(initialUserId) && currentUserId !== initialUserId;
  // The server's own refusal names no viewer either, and Retry cannot help with that.
  const signedOut = !authLoading && !currentUserId;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(errorMsg ?? null);
  const [curLeague, setCurLeague] = useState<League | null>(league);
  const [curMembers, setCurMembers] = useState<LeagueMember[]>(members);

  useEffect(() => {
    setError(errorMsg ?? null);
    setCurLeague(league);
    setCurMembers(members);
  }, [errorMsg, league, members]);

  useEffect(() => {
    if (viewerChanged) router.refresh();
  }, [currentUserId, router, viewerChanged]);

  const fetchLeagueSnapshot = useCallback(
    async (signal?: AbortSignal) => {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}`,
        signal ? { signal } : {},
        currentUserId
      );
      if (!response.ok) throw new Error(`status ${response.status}`);
      const payload = await response.json();
      return {
        league: (payload?.data?.league ?? null) as League | null,
        members: (payload?.data?.members ?? []) as LeagueMember[],
      };
    },
    [currentUserId, leagueId]
  );

  // Optional: client refresh if server failed
  useEffect(() => {
    if (curLeague || error) return;
    let mounted = true;
    const controller = new AbortController();
    (async () => {
      try {
        setLoading(true);
        const snapshot = await fetchLeagueSnapshot(controller.signal);
        if (mounted) {
          setCurLeague(snapshot.league);
          setCurMembers(snapshot.members);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('League could not be loaded', err);
        if (mounted) setError(LEAGUE_LOAD_ERROR);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
      controller.abort();
    };
  }, [curLeague, error, fetchLeagueSnapshot]);

  if (loading || (viewerChanged && !signedOut)) {
    return (
      <div className="flex justify-center items-center h-64">
        <Spinner label="Loading the league" />
      </div>
    );
  }

  const retryFetch = async () => {
    try {
      setLoading(true);
      setError(null);
      const snapshot = await fetchLeagueSnapshot();
      setCurLeague(snapshot.league);
      setCurMembers(snapshot.members);
    } catch (err) {
      console.error('League could not be loaded', err);
      setError(LEAGUE_LOAD_ERROR);
    } finally {
      setLoading(false);
    }
  };

  const handleMembersChange = (nextMembers: LeagueMember[]) => {
    setCurMembers(nextMembers);
    setCurLeague((current) =>
      current
        ? {
            ...current,
            currentTeams: nextMembers.length,
          }
        : current
    );
  };

  if (signedOut) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6">
        <Alert type="warning" title="You are signed out">
          Sign in to view this league.
        </Alert>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6">
        <Alert
          type="error"
          title="Failed to load league"
          actions={
            <button
              type="button"
              onClick={() => void retryFetch()}
              disabled={loading}
              className={buttonStyles({ variant: 'primary', className: 'mt-2' })}
            >
              {loading ? 'Retrying…' : 'Retry'}
            </button>
          }
        >
          {error}
        </Alert>
      </div>
    );
  }

  if (!curLeague) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6">
        <Alert
          type="warning"
          title="League not found"
          actions={
            <button
              type="button"
              onClick={() => void retryFetch()}
              disabled={loading}
              className={buttonStyles({ variant: 'primary', className: 'mt-2' })}
            >
              {loading ? 'Retrying…' : 'Retry'}
            </button>
          }
        >
          We couldn&apos;t find this league. It may have been removed or you might not have access.
        </Alert>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted px-4 py-3 text-foreground sm:px-6 md:py-6 lg:px-8">
      <div className="mx-auto max-w-[var(--app-shell-max-width)]">
        <LeagueTabs
          league={curLeague}
          members={curMembers}
          currentUserId={currentUserId}
          onMembersChange={handleMembersChange}
          initialTradeCentre={initialTradeCentre}
          initialTradeCentreError={initialTradeCentreError}
          initialTradeDigest={initialTradeDigest}
          initialOverview={initialOverview}
          initialMatchups={initialMatchups}
          initialStandings={initialStandings}
          initialLineup={initialLineup}
          initialWaivers={initialWaivers}
          initialPlayers={initialPlayers}
          initialTab={initialTab}
        />
      </div>
    </div>
  );
}
