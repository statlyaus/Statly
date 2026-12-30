'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { Player } from '@/types/players';
import type { MatchLog } from '@/types/matchLogs';
import type { PlayerMatchRecord } from '@/server/players/playerMatchesReadModel';
import { fetchApi } from '@/lib/api';
import { ClubSquare } from '@/components/ui/ClubSquare';
import PlayerSummaryCard from './PlayerSummaryCard';
import MatchLogTable from '../matchLogs/MatchLogTable';
import { PlayerLeagueAvailabilityPanel } from './PlayerLeagueAvailabilityPanel';
import { LeagueSocialDiscussButton } from '../league/LeagueSocialDiscussButton';
import { Spinner } from '../ui/Spinner';
import { alertStyles, badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import {
  buildCoverageLabel,
  categoryProfile,
  getInjuryLabel,
  hasAggregateStats,
  readMatchCategory,
  readMatchStatlyValue,
  toMatchLog,
} from './playerDetailHelpers';
import { PlayerDecisionDashboard } from './PlayerDecisionDashboard';

const PlayerChart = dynamic(() => import('./PlayerChart'), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 items-center justify-center border border-border bg-card">
      <Spinner label="Loading the chart" />
    </div>
  ),
});

type PlayerDetailProps = {
  player: Player;
};

export const PlayerDetail = ({ player }: PlayerDetailProps): ReactElement => {
  const [matchLogs, setMatchLogs] = useState<MatchLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const aggregateStatsAvailable = hasAggregateStats(player);
  const coverageLabel = buildCoverageLabel(player, matchLogs.length);
  const chartData = useMemo(
    () =>
      matchLogs.map((log) => ({
        season: log.season,
        round: log.round,
        totalValue: readMatchStatlyValue(log),
        opposition: log.opponent,
        categories: Object.fromEntries(
          categoryProfile.flatMap((category) => {
            const value = readMatchCategory(log, category.key);
            return typeof value === 'number' && Number.isFinite(value)
              ? [[category.key, value] as const]
              : [];
          })
        ),
      })),
    [matchLogs]
  );

  useEffect(() => {
    const controller = new AbortController();

    const loadMatches = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = (await fetchApi(`players/${player.id}/matches`, {
          signal: controller.signal,
        })) as { data: PlayerMatchRecord[] };
        if (controller.signal.aborted) return;
        setMatchLogs(response.data.map(toMatchLog));
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setError('Failed to load match history.');
        console.error(err);
      }
      setLoading(false);
    };

    void loadMatches();
    return () => controller.abort();
  }, [player.id, attempt]);

  const reloadMatches = () => setAttempt((current) => current + 1);

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto grid w-full max-w-[var(--app-shell-max-width)] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:px-8 xl:grid-cols-[minmax(0,1fr)_430px]">
        <div className="min-w-0 space-y-5">
          <nav
            aria-label="Player page"
            className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-border bg-card px-4 py-1.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Link href="/players" className={buttonStyles({ size: 'sm' })}>
                Players
              </Link>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{player.name}</p>
                <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                  {player.team ? <ClubSquare club={player.team} /> : <span>AFL</span>}
                  <span aria-hidden="true">·</span>
                  <span>{coverageLabel}</span>
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted-foreground">
              <LeagueSocialDiscussButton
                context={{
                  type: 'player',
                  id: String(player.id),
                  title: player.name,
                  subtitle: [player.team, player.position].filter(Boolean).join(' · ') || undefined,
                  metadata: {
                    ...(player.team ? { club: player.team } : {}),
                    ...(player.position ? { position: player.position } : {}),
                  },
                }}
              />
              <span className={badgeStyles({ caps: false })}>
                {loading
                  ? 'Loading match data'
                  : matchLogs.length > 0
                    ? 'Per-game averages'
                    : 'No match data'}
              </span>
              {getInjuryLabel(player) ? (
                <span className={badgeStyles({ tone: 'warning', caps: false })}>Injury flag</span>
              ) : null}
            </div>
          </nav>

          <PlayerSummaryCard player={player} />

          {error ? (
            <div
              role="alert"
              className={`flex flex-wrap items-center justify-between gap-3 p-5 text-sm ${alertStyles({ tone: 'error' })}`}
            >
              {error}
              <button type="button" onClick={reloadMatches} className={buttonStyles()}>
                Try again
              </button>
            </div>
          ) : (
            <>
              <section className="min-w-0">
                {loading ? (
                  <div className="flex h-64 items-center justify-center border border-border bg-card">
                    <Spinner label="Loading the chart" />
                  </div>
                ) : (
                  <PlayerChart
                    matchData={chartData}
                    playerName={player.name}
                    seasonGames={player.games}
                    hasAggregateStats={aggregateStatsAvailable}
                  />
                )}
              </section>

              <section className="min-w-0">
                {loading ? (
                  <div className="flex h-64 items-center justify-center border border-border bg-card">
                    <Spinner label="Loading the match log" />
                  </div>
                ) : (
                  <MatchLogTable
                    matchLogs={matchLogs}
                    playerName={player.name}
                    onRefresh={reloadMatches}
                  />
                )}
              </section>
            </>
          )}

          <PlayerDecisionDashboard player={player} matchLogs={matchLogs} loading={loading} />
        </div>

        <aside className="flex min-w-0 flex-col xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-hidden">
          <PlayerLeagueAvailabilityPanel playerId={player.id} />
        </aside>
      </div>
    </div>
  );
};
