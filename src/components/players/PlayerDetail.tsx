'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { Player } from '@/types/players';
import type { MatchLog } from '@/types/matchLogs';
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
  normalizeMatchLogsResponse,
  readMatchCategory,
  readMatchStatlyValue,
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
    if (!player || !player.id) {
      setLoading(false);
      return;
    }

    const getMatchLogs = async () => {
      try {
        setLoading(true);
        const data = await fetchApi(`players/${player.id}/matches`);
        const matches = normalizeMatchLogsResponse(data);

        // Transform API data to match MatchLog interface
        const processedMatches: MatchLog[] = matches.map((match) => {
          const categories = (match.categories ?? {}) as Record<string, unknown>;
          const stats = (match.stats ?? {}) as Record<string, unknown>;
          const readMatchNumber = (...keys: string[]): number | undefined => {
            for (const key of keys) {
              const value = match[key] ?? categories[key] ?? stats[key];
              if (typeof value === 'number' && Number.isFinite(value)) return value;
            }
            return undefined;
          };

          const rawCategoryZ = match.categoryZScores;
          const categoryZScores =
            rawCategoryZ && typeof rawCategoryZ === 'object' && !Array.isArray(rawCategoryZ)
              ? Object.fromEntries(
                  Object.entries(rawCategoryZ as Record<string, unknown>).filter(
                    (entry): entry is [string, number] =>
                      typeof entry[1] === 'number' && Number.isFinite(entry[1])
                  )
                )
              : undefined;
          const statlyZScore =
            typeof match.statlyZScore === 'number' && Number.isFinite(match.statlyZScore)
              ? match.statlyZScore
              : typeof match.totalValue === 'number' && Number.isFinite(match.totalValue)
                ? match.totalValue
                : null;

          return {
            season: match.season as number,
            round: match.round as number,
            opponent: (match.opponent as string) || (match.opposition as string) || '',
            goals: readMatchNumber('goals'),
            disposals: readMatchNumber('disposals'),
            marks: readMatchNumber('marks'),
            tackles: readMatchNumber('tackles'),
            clearances: readMatchNumber('clearances'),
            metresGained: readMatchNumber('metresGained', 'metres_gained'),
            inside50s: readMatchNumber('inside50s', 'inside_50s'),
            rebound50s: readMatchNumber('rebound50s', 'rebound_50s'),
            hitouts: readMatchNumber('hitouts'),
            intercepts: readMatchNumber('intercepts'),
            goalAssists: readMatchNumber('goalAssists', 'goal_assists'),
            scoreInvolvements: readMatchNumber('scoreInvolvements', 'score_involvements'),
            effectiveDisposals: readMatchNumber('effectiveDisposals', 'effective_disposals'),
            disposalEffPct: readMatchNumber(
              'disposalEffPct',
              'disposal_efficiency',
              'disposalEfficiency'
            ),
            contestedMarks: readMatchNumber('contestedMarks', 'contested_marks'),
            contestedPossessions: readMatchNumber('contestedPossessions', 'contested_possessions'),
            fantasyPoints: (match.fantasyPoints as number) || (match.fantasyScore as number),
            matchDate: match.matchDate as string,
            venue: match.venue as string,
            result: match.result as 'W' | 'L' | 'D',
            margin: match.margin as number,
            kickingAccuracy: match.kickingAccuracy as string,
            timeOnGround: match.timeOnGround as number,
            superCoachScore: match.superCoachScore as number,
            dreamTeamScore: match.dreamTeamScore as number,
            statlyZScore,
            categoryZScores,
            totalValue: statlyZScore,
            fantasyScore: match.fantasyScore as number, // For backward compatibility
          };
        });

        // Sort matches by season descending, then round descending
        processedMatches.sort((a, b) => (b.season ?? 0) - (a.season ?? 0) || b.round - a.round);

        setMatchLogs(processedMatches);
      } catch (err: unknown) {
        setError('Failed to load match history.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    void getMatchLogs();
  }, [player]);

  if (!player) {
    return <p>No player data available.</p>;
  }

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

          <section className="min-w-0">
            {loading ? (
              <div className="flex h-64 items-center justify-center border border-border bg-card">
                <Spinner label="Loading the chart" />
              </div>
            ) : error ? (
              <div role="alert" className={`p-5 text-sm ${alertStyles({ tone: 'error' })}`}>
                {error}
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
            ) : error ? (
              <div role="alert" className={`p-5 text-sm ${alertStyles({ tone: 'error' })}`}>
                {error}
              </div>
            ) : (
              <MatchLogTable
                matchLogs={matchLogs}
                playerName={player.name}
                onRefresh={() => window.location.reload()}
              />
            )}
          </section>

          <PlayerDecisionDashboard player={player} matchLogs={matchLogs} />
        </div>

        <aside className="flex min-w-0 flex-col xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-hidden">
          <PlayerLeagueAvailabilityPanel playerId={player.id} />
        </aside>
      </div>
    </div>
  );
};
