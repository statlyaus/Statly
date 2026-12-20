'use client';

import Link from 'next/link';
import { Trophy } from 'lucide-react';

import { formatFinalsBracketLabel } from '@/components/league/matchups/matchupTypes';
import { buttonStyles } from '@/components/ui/controlStyles';
import type { StandingsFinalsMatchup } from '@/server/leagues/standingsHistoryLoader';

import { matchCentreHref, type StandingsData } from './standingsFormat';

function statusBadgeLabel(status: string): string {
  if (status === 'FINAL') return 'Final';
  if (status === 'LIVE') return 'Live';
  return 'Scheduled';
}

export function StandingsFinalsBracket({
  data,
  leagueId,
}: {
  data: StandingsData;
  leagueId: string;
}) {
  const finalsMatchups = data.finalsMatchups ?? [];
  const rounds = Array.from(new Set(finalsMatchups.map((matchup) => matchup.round))).sort(
    (left, right) => left - right
  );

  const grandFinal =
    finalsMatchups.find((matchup) => matchup.bracketKey?.toUpperCase() === 'GF') ?? null;
  const premierName =
    grandFinal && grandFinal.status === 'FINAL' && grandFinal.winnerMemberId
      ? grandFinal.winnerMemberId === grandFinal.homeMemberId
        ? grandFinal.homeTeamName
        : grandFinal.awayTeamName
      : null;

  if (data.finalsTeams <= 0) {
    return (
      <div className="border border-border bg-card p-5 text-sm text-muted-foreground">
        This league does not use a finals series. The regular-season ladder winner takes the title.
      </div>
    );
  }

  if (finalsMatchups.length === 0) {
    const qualifiers = data.teams.slice(0, data.finalsTeams);
    return (
      <div className="space-y-4">
        <div className="border border-border bg-card p-4">
          <h3 className="text-base font-semibold text-foreground">
            Projected top {data.finalsTeams} finals qualifiers
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            The finals bracket locks after round {data.regularSeasonRounds}. Based on the current
            ladder, these teams are in finals contention:
          </p>
          <ol className="mt-4 grid gap-2 sm:grid-cols-2">
            {qualifiers.map((team) => (
              <li
                key={team.memberId}
                className="flex items-center justify-between border border-border bg-muted px-3 py-2 text-sm"
              >
                <span className="font-semibold text-foreground">
                  #{team.rank} {team.teamName}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {team.wins}–{team.losses}
                  {team.draws ? `–${team.draws}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {premierName ? (
        <div
          role="status"
          className="flex items-center gap-3 border-2 border-product-ring bg-card px-4 py-3 text-foreground"
        >
          <Trophy className="size-6 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              League Premier
            </p>
            <p className="font-display text-xl font-bold text-foreground">{premierName}</p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {rounds.map((roundNumber) => {
          const roundMatchups = finalsMatchups.filter((matchup) => matchup.round === roundNumber);
          return (
            <section
              key={roundNumber}
              aria-label={`Finals Round ${roundNumber}`}
              className="space-y-3 border border-border bg-card p-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">
                  Round {roundNumber}
                </h3>
                <Link
                  href={matchCentreHref(leagueId, roundNumber)}
                  className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                >
                  Open round
                </Link>
              </div>
              <ul className="space-y-3">
                {roundMatchups.map((matchup) => (
                  <FinalsMatchupCard key={matchup.id} matchup={matchup} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function FinalsMatchupCard({ matchup }: { matchup: StandingsFinalsMatchup }) {
  const bracketLabel = formatFinalsBracketLabel(matchup.bracketKey) ?? 'Finals';
  const showScores = matchup.status === 'LIVE' || matchup.status === 'FINAL';
  const homeWon = Boolean(
    matchup.winnerMemberId && matchup.winnerMemberId === matchup.homeMemberId
  );
  const awayWon = Boolean(
    matchup.winnerMemberId && matchup.winnerMemberId === matchup.awayMemberId
  );

  return (
    <li className="border border-border bg-muted p-3 text-sm">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-semibold uppercase tracking-wide text-foreground">
          {bracketLabel}
        </span>
        <span>{statusBadgeLabel(matchup.status)}</span>
      </div>
      <div className="mt-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className={homeWon ? 'font-bold text-foreground' : 'text-foreground'}>
            {matchup.homeTeamName ?? 'TBC'}
          </span>
          {showScores ? (
            <span className="tabular-nums font-semibold text-foreground">
              {matchup.homeCategoryWins}
            </span>
          ) : null}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={awayWon ? 'font-bold text-foreground' : 'text-foreground'}>
            {matchup.awayTeamName ?? 'TBC'}
          </span>
          {showScores ? (
            <span className="tabular-nums font-semibold text-foreground">
              {matchup.awayCategoryWins}
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
