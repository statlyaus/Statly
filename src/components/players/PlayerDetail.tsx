'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { Player } from '@/types/players';
import type { MatchLog } from '@/types/matchLogs';
import { fetchApi } from '@/lib/api';
import { getTeamAbbreviation, getTeamLogo } from '@/lib/teamLogos';
import PlayerSummaryCard from './PlayerSummaryCard';
import MatchLogTable from '../matchLogs/MatchLogTable';
import PlayerChart from './PlayerChart';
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

type PlayerDetailProps = {
  player: Player;
};

export const PlayerDetail = ({ player }: PlayerDetailProps) => {
  const [matchLogs, setMatchLogs] = useState<MatchLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const aggregateStatsAvailable = hasAggregateStats(player);
  const coverageLabel = buildCoverageLabel(player, matchLogs.length);
  const teamLogo = getTeamLogo(player.team || '');
  const teamAbbreviation = player.team ? getTeamAbbreviation(player.team) : 'AFL';
  const chartData = useMemo(
    () =>
      matchLogs.map((log) => ({
        season: log.season,
        round: log.round,
        totalValue: readMatchStatlyValue(log) ?? 0,
        opposition: log.opponent,
        categories: Object.fromEntries(
          categoryProfile.map((category) => [
            category.key,
            readMatchCategory(log, category.key) ?? 0,
          ])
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

          return {
            season: match.season as number,
            round: match.round as number,
            opponent: (match.opponent as string) || (match.opposition as string) || '',
            goals: readMatchNumber('goals'),
            disposals: readMatchNumber('disposals'),
            marks: readMatchNumber('marks'),
            tackles: readMatchNumber('tackles'),
            clearances: readMatchNumber('clearances'),
            inside50s: readMatchNumber('inside50s', 'inside_50s'),
            rebound50s: readMatchNumber('rebound50s', 'rebound_50s'),
            hitouts: readMatchNumber('hitouts'),
            intercepts: readMatchNumber('intercepts'),
            goalAssists: readMatchNumber('goalAssists', 'goal_assists'),
            scoreInvolvements: readMatchNumber('scoreInvolvements', 'score_involvements'),
            effectiveDisposals: readMatchNumber('effectiveDisposals', 'effective_disposals'),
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
            totalValue: match.totalValue as number,
            fantasyScore: match.fantasyScore as number, // For backward compatibility
          };
        });

        // Sort matches by round in descending order
        processedMatches.sort((a, b) => b.round - a.round);

        setMatchLogs(processedMatches);
      } catch (err: unknown) {
        setError('Failed to load match history.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    getMatchLogs();
  }, [player]);

  if (!player) {
    return <p>No player data available.</p>;
  }

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto grid w-full max-w-[var(--app-shell-max-width)] grid-cols-1 gap-5 px-4 py-5 sm:px-5 lg:px-8 xl:grid-cols-[minmax(0,1fr)_430px]">
        <div className="min-w-0 space-y-5">
          <nav
            aria-label="Player page"
            className="flex h-12 items-center justify-between gap-4 border border-border bg-card px-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background p-1">
                <Image
                  src={teamLogo}
                  alt={`${player.team || 'AFL'} logo`}
                  width={28}
                  height={28}
                  className="h-7 w-7 object-contain"
                  style={{ width: 'auto', height: 'auto' }}
                  unoptimized={teamLogo.endsWith('.svg')}
                />
              </div>
              <Link href="/players" className={buttonStyles({ size: 'sm' })}>
                Players
              </Link>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{player.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {teamAbbreviation} · {coverageLabel}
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

        <aside className="flex min-w-0 flex-col xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-hidden">
          <PlayerLeagueAvailabilityPanel playerId={player.id} />
        </aside>
      </div>
    </div>
  );
};
