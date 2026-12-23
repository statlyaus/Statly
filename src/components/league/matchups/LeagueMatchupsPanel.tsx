'use client';

import { useEffect, useRef, useState } from 'react';

import { ClubResultStrip } from '@/components/league/noLosers/ClubResultStrip';
import { NoLosersResultBadge } from '@/components/league/noLosers/NoLosersResultBadge';
import { CategoryPreviewScore } from '@/components/scores/CategoryPreviewScore';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, fieldStyles, tableStyles } from '@/components/ui/controlStyles';
import {
  BloodsuckerMatchupWarning,
  shouldWarnOfBloodsucker,
} from '@/components/league/bloodsucker/BloodsuckerMatchupWarning';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { formatLeagueTime } from '@/lib/leagueTime';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import {
  BoxScoreSlot,
  CategoryTotalsGrid,
  MatchupHeadToHeadCard,
  PlayerCategoryCell,
} from './MatchupDetailCards';
import {
  type LeagueMatchupsPanelProps,
  type MatchupModel,
  type MatchupReadModel,
} from './matchupTypes';

export const LIVE_SCORING_REFRESH_MS = 60_000;

export function LeagueMatchupsPanel({
  leagueId,
  currentUserId,
  categories = [],
  onOpenSettings,
  timeZone,
  bloodsucker,
  viewerMemberId,
}: LeagueMatchupsPanelProps) {
  const [data, setData] = useState<MatchupReadModel | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState<string | null>(null);
  // When the scores on screen were read, and whether a background refresh has failed since, so a
  // feed that is down says how old the scores are instead of passing them off as live.
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  // Links such as Standings results open the Match Centre on a given round (?round=N).
  const [selectedRound, setSelectedRound] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    const requested = Number(new URLSearchParams(window.location.search).get('round'));
    return Number.isInteger(requested) && requested > 0 ? requested : null;
  });

  // Only the latest request may update the page, so a slow refresh cannot overwrite a newer round.
  const latestRequestRef = useRef(0);

  /** A background refresh keeps what is on screen while it loads and if it fails. */
  async function loadMatchups({ background = false }: { background?: boolean } = {}) {
    const requestId = ++latestRequestRef.current;
    if (!background) {
      setStatus('loading');
      setMessage(null);
      setRefreshFailed(false);
    }
    try {
      const roundQuery = selectedRound ? `?round=${selectedRound}` : '';
      const response = await authenticatedFetch(
        `/api/leagues/${leagueId}/matchups${roundQuery}`,
        {},
        currentUserId
      );
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error ?? 'Failed to load matchups.');
      }
      if (requestId !== latestRequestRef.current) return;
      setData(payload.data);
      setLoadedAt(new Date());
      setRefreshFailed(false);
      setStatus('ready');
      setMessage(null);
    } catch (error) {
      if (requestId !== latestRequestRef.current) return;
      // A failed background refresh leaves the last scores up, says how old they are, and the
      // next tick retries.
      if (background) {
        setRefreshFailed(true);
        return;
      }
      setMessage(error instanceof Error ? error.message : 'Failed to load matchups.');
      setStatus('error');
    }
  }

  useEffect(() => {
    void loadMatchups();
  }, [leagueId, currentUserId, selectedRound]);

  // No realtime event carries live scores, so poll while a matchup is live. Paused while the tab is
  // hidden; showing it again refreshes at once.
  const anyMatchupLive = data?.matchups.some((matchup) => matchup.status === 'LIVE') ?? false;
  useEffect(() => {
    if (!anyMatchupLive) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadMatchups({ background: true });
    };
    const intervalId = window.setInterval(refresh, LIVE_SCORING_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [anyMatchupLive, leagueId, currentUserId, selectedRound]);

  if (status === 'loading') {
    return (
      <div
        role="status"
        aria-busy="true"
        className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground"
      >
        Loading matchups…
      </div>
    );
  }

  return (
    <section className="min-w-0 space-y-4" aria-labelledby="league-matchups-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            id="league-matchups-heading"
            className="font-display text-2xl font-bold leading-tight text-foreground"
          >
            Matchups
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Weekly head-to-head Match Centre across the league scoring categories.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data?.availableRounds?.length ? (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Round
              <select
                value={data.round}
                onChange={(event) => setSelectedRound(Number(event.target.value))}
                className={cn(fieldStyles(), 'w-auto font-medium')}
              >
                {data.availableRounds.map((round) => (
                  <option key={round} value={round}>
                    Round {round}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      </div>

      {refreshFailed && anyMatchupLive && loadedAt ? (
        <p
          role="status"
          className="rounded-md border border-border bg-muted p-3 text-sm text-foreground"
        >
          Couldn’t refresh the scores. These are from{' '}
          <time dateTime={loadedAt.toISOString()}>
            {formatLeagueTime(loadedAt, timeZone, 'time')}
          </time>
          . Trying again every minute.
        </p>
      ) : null}
      {message && (
        <div className="rounded-md border border-destructive-text/30 bg-destructive-soft p-3 text-sm text-destructive-text">
          {message}
        </div>
      )}
      {status === 'error' && !data ? null : data?.matchups.length ? (
        <div className="grid min-w-0 gap-3">
          {data.matchups.map((matchup, index) => (
            <article
              key={matchup.id ?? `matchup-${index}`}
              className="min-w-0 border border-border bg-card p-4"
            >
              {matchup.byeMember ? (
                <div className="text-sm font-medium text-foreground">
                  {matchup.byeMember.teamName ?? 'Team'} has a bye
                </div>
              ) : (
                <div className="space-y-4">
                  {bloodsucker &&
                  shouldWarnOfBloodsucker({
                    matchupStatus: matchup.status,
                    phase: data.roundContext?.phase,
                    roundStatus: data.roundContext?.status,
                    homeMemberId: matchup.homeMember?.id,
                    awayMemberId: matchup.awayMember?.id,
                    bloodsuckerMemberId: bloodsucker.memberId,
                    viewerMemberId,
                  }) ? (
                    <BloodsuckerMatchupWarning bloodsuckerTeamName={bloodsucker.teamName} />
                  ) : null}
                  <MatchupHeadToHeadCard matchup={matchup} timeZone={timeZone} />
                  {data.noLosersRound && matchup.noLosersClubCounts ? (
                    <ClubResultStrip
                      games={data.noLosersRound.games}
                      counts={matchup.noLosersClubCounts}
                      homeTeamName={matchup.homeMember?.teamName ?? 'Home'}
                      awayTeamName={matchup.awayMember?.teamName ?? 'Away'}
                      timeZone={timeZone}
                    />
                  ) : null}
                  <CategoryTotalsGrid matchup={matchup} />
                  <TeamBoxScores matchup={matchup} />
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="space-y-4 border border-border bg-card p-4">
          <EmptyState
            message="No weekly matchups are available yet. They appear once the league has at least two teams and the commissioner has set up the fixture."
            action={
              data?.permissions?.canManage && onOpenSettings ? (
                <button type="button" onClick={onOpenSettings} className={buttonStyles()}>
                  Open league settings
                </button>
              ) : undefined
            }
          />
          <CategoryPreviewScore categories={categories} />
        </div>
      )}
    </section>
  );
}

function TeamBoxScores({ matchup }: { matchup: MatchupModel }) {
  const homePlayers = matchup.homeMember?.players ?? [];
  const awayPlayers = matchup.awayMember?.players ?? [];

  if (!homePlayers.length && !awayPlayers.length && matchup.status === 'FINAL') {
    return (
      <p className="rounded-md border border-border bg-card px-4 py-5 text-sm text-muted-foreground">
        No players were recorded for this matchup.
      </p>
    );
  }

  if (!homePlayers.length && !awayPlayers.length) {
    return (
      <div className="rounded-md border border-border bg-card px-4 py-5 text-sm text-muted-foreground">
        <div className="font-semibold text-foreground">Set your lineup</div>
        <p className="mt-1">
          No players are set for this matchup yet. Open the My Team tab to pick your lineup.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-bold text-foreground">
          Player stats · Round {matchup.round ?? ''}
        </h3>
        <p className="text-xs text-muted-foreground">
          On-field and interchange players · – means no stats yet
        </p>
      </div>
      <TeamBoxScoreTable matchup={matchup} side="home" />
      <TeamBoxScoreTable matchup={matchup} side="away" />
    </div>
  );
}

function TeamBoxScoreTable({ matchup, side }: { matchup: MatchupModel; side: 'home' | 'away' }) {
  const team = side === 'home' ? matchup.homeMember : matchup.awayMember;
  const players = team?.players ?? [];
  const categoryHeaders = matchup.categoryRows ?? [];
  const teamName = team?.teamName ?? (side === 'home' ? 'Home' : 'Away');

  return (
    <div className={cn(tableStyles.frame, 'overflow-hidden')}>
      <div className="relative overflow-x-auto">
        <table
          className={cn(tableStyles.table, 'min-w-[760px] table-fixed')}
          aria-label={`${teamName} box score`}
        >
          <caption className="border-b border-border px-4 py-2.5 text-left font-display text-base font-bold text-foreground">
            {teamName}
          </caption>
          <thead>
            <tr className={tableStyles.headRow}>
              <th
                scope="col"
                className={cn(tableStyles.th, 'sticky left-0 z-20 w-[4.75rem] bg-muted py-2')}
              >
                Slot
              </th>
              <th
                scope="col"
                className={cn(
                  tableStyles.th,
                  'sticky left-[4.75rem] z-20 bg-muted px-2 py-2 shadow-[1px_0_0_0_var(--border)]'
                )}
              >
                Player
              </th>
              {categoryHeaders.map((row) => (
                <th
                  key={row.category}
                  scope="col"
                  title={row.label}
                  className={cn(tableStyles.th, tableStyles.number, 'w-14 px-2 py-2')}
                >
                  {row.shortLabel}
                </th>
              ))}
              <th scope="col" className="w-4" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {players.length ? (
              players.map((player) => (
                <tr
                  key={`${player.slot}-${player.slotIndex}-${player.playerId}`}
                  className={tableStyles.row}
                >
                  <td className={cn(tableStyles.td, 'sticky left-0 z-10 bg-card py-2')}>
                    <BoxScoreSlot slot={player.slot} />
                  </td>
                  <th
                    scope="row"
                    className={cn(
                      tableStyles.td,
                      'sticky left-[4.75rem] z-10 bg-card px-2 py-2 text-left font-normal shadow-[1px_0_0_0_var(--border)]'
                    )}
                  >
                    <span className="font-semibold text-foreground">{player.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{player.position}</span>
                    {player.noLosers ? (
                      <span className="mt-0.5 block sm:ml-2 sm:mt-0 sm:inline">
                        <NoLosersResultBadge result={player.noLosers} />
                      </span>
                    ) : null}
                  </th>
                  {categoryHeaders.map((category) => (
                    <PlayerCategoryCell
                      key={category.category}
                      player={player}
                      category={category}
                    />
                  ))}
                  <td aria-hidden="true" />
                </tr>
              ))
            ) : (
              <tr className={tableStyles.row}>
                <td
                  colSpan={categoryHeaders.length + 3}
                  className={cn(tableStyles.td, 'py-4 text-muted-foreground')}
                >
                  No lineup set for this round.
                </td>
              </tr>
            )}
          </tbody>
          {players.length ? (
            <tfoot className="border-t-2 border-border bg-muted text-foreground">
              <tr>
                <th
                  scope="row"
                  colSpan={2}
                  className={cn(
                    tableStyles.td,
                    'sticky left-0 z-10 bg-muted py-2 text-left text-xs font-semibold shadow-[1px_0_0_0_var(--border)]'
                  )}
                >
                  Team total
                </th>
                {categoryHeaders.map((row) => {
                  const won = row.winner === side;
                  return (
                    <td
                      key={row.category}
                      className={cn(
                        tableStyles.td,
                        tableStyles.number,
                        'px-2 py-2',
                        won ? 'bg-secondary font-semibold' : 'font-medium text-muted-foreground'
                      )}
                    >
                      {formatCategoryValue(
                        side === 'home' ? row.homeValue : row.awayValue,
                        row.category
                      )}
                    </td>
                  );
                })}
                <td aria-hidden="true" />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
