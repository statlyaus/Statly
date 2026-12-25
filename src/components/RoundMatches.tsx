'use client';

import { useEffect, useState } from 'react';
import { fetchApi } from '@/lib/api';
import { Spinner } from './ui/Spinner';
import { ClubSquare } from './ui/ClubSquare';
import { buttonStyles } from './ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import { isAbortError } from '@/lib/utils';

type RoundMatchesProps = {
  round: number;
  season?: number;
  initialMatches?: ApiMatch[];
};

type ApiMatch = {
  id?: string;
  matchDate?: string | null;
  homeTeam: string;
  awayTeam: string;
  scoreHome: number | null;
  scoreAway: number | null;
  round: number;
  status?: 'scheduled' | 'in_progress' | 'final';
};

const STATUS_LABELS = { scheduled: 'Scheduled', in_progress: 'Live', final: 'Final' } as const;

export const RoundMatches = ({ round, season, initialMatches }: RoundMatchesProps) => {
  const [matches, setMatches] = useState<ApiMatch[]>(initialMatches ?? []);
  const [loading, setLoading] = useState(!initialMatches);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!Number.isFinite(round)) return;

    // If we have SSR data for this round, use it and skip fetching
    if (initialMatches && initialMatches.length) {
      setMatches(initialMatches);
      setLoading(false);
      setError(null);
      return;
    }

    const ac = new AbortController();
    let mounted = true;

    const getMatchData = async () => {
      try {
        setLoading(true);
        setError(null);
        const seasonQuery = season === undefined ? '' : `&season=${season}`;
        const res = await fetchApi(`matches?round=${round}${seasonQuery}`, { signal: ac.signal });
        const data = Array.isArray(res)
          ? res
          : res && typeof res === 'object' && 'data' in res && Array.isArray(res.data)
            ? res.data
            : [];
        if (mounted) setMatches(data);
      } catch (err) {
        if (isAbortError(err)) return;
        console.error('Failed to load match data for round', round, err);
        if (mounted) setError('Matches for this round did not load.');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    getMatchData();
    return () => {
      mounted = false;
      ac.abort();
    };
  }, [round, season, initialMatches, attempt]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-48">
        <Spinner label="Loading matches" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3 text-center">
        <p role="alert" className="text-destructive-text">
          {error}
        </p>
        <button
          type="button"
          onClick={() => setAttempt((count) => count + 1)}
          className={buttonStyles()}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!matches.length) {
    return (
      <p className="text-center text-muted-foreground">No matches scheduled for this round.</p>
    );
  }

  // A list of rows, not a grid of cards (Apple, Collections: text scans better in a list): home
  // team, score, away team, then the status and start time.
  return (
    <ul className="divide-y divide-border border-y border-border">
      {matches.map((match: ApiMatch) => {
        const key =
          match.id ?? `${match.homeTeam}-${match.awayTeam}-${match.matchDate ?? match.round}`;
        const hasScores = Number.isFinite(match.scoreHome) && Number.isFinite(match.scoreAway);
        return (
          <li
            key={key}
            className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 py-3"
          >
            <span className="flex min-w-0 items-center justify-end gap-2 text-right font-semibold">
              <ClubSquare club={match.homeTeam} />
            </span>
            <span className="text-center font-semibold tabular-nums">
              {hasScores ? `${match.scoreHome} – ${match.scoreAway}` : 'v'}
            </span>
            <span className="flex min-w-0 items-center gap-2 font-semibold">
              <ClubSquare club={match.awayTeam} />
            </span>
            <p className="col-span-3 text-center text-sm text-muted-foreground">
              {hasScores ? null : (
                <span>{STATUS_LABELS[match.status ?? 'scheduled'] ?? 'Scheduled'}</span>
              )}
              {hasScores || !match.matchDate ? null : ' · '}
              {match.matchDate ? (
                <span>{formatLeagueTime(match.matchDate, 'Australia/Melbourne')}</span>
              ) : null}
            </p>
          </li>
        );
      })}
    </ul>
  );
};
