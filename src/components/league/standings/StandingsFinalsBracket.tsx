'use client';

import Link from 'next/link';

import { formatFinalsBracketLabel } from '@/components/league/matchups/matchupTypes';
import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { StandingsFinalsMatchup } from '@/server/leagues/standingsHistoryLoader';

import { PremierBanner } from './PremierBanner';
import { CHAMPION_NOTE, matchCentreHref, premierOf, type StandingsData } from './standingsFormat';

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

  const premier = premierOf(data);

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
          <h3 className="heading-card text-foreground">
            Projected top {data.finalsTeams} finals qualifiers
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            The finals bracket locks after round {data.regularSeasonRounds}. Based on the current
            ladder, these teams are in finals contention:
          </p>
          <ol className="mt-4 grid gap-2 max-md:-mx-4 max-md:gap-0 max-md:border-t max-md:border-border sm:grid-cols-2">
            {qualifiers.map((team) => (
              <li
                key={team.memberId}
                className={cn(
                  'flex items-center justify-between gap-3 border border-border px-3 py-2 text-sm max-md:min-h-11 max-md:border-x-0 max-md:border-t-0 max-md:px-4',
                  team.memberId === data.viewerMemberId
                    ? 'ground-sun'
                    : 'bg-muted max-md:bg-transparent'
                )}
              >
                <span className="font-semibold text-foreground">
                  #{team.rank} {team.teamName}
                  {team.memberId === data.viewerMemberId ? (
                    <span className="sr-only"> (your team)</span>
                  ) : null}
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
      {premier ? (
        <PremierBanner role="status" teamName={premier.teamName} note={premier.note} />
      ) : null}
      {data.champion?.outcome === 'GRAND_FINAL_DRAWN' ? (
        <p role="status" className="border border-border bg-card px-4 py-3 text-sm text-foreground">
          {CHAMPION_NOTE.GRAND_FINAL_DRAWN}
        </p>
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
                  className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }))}
                >
                  Open round
                </Link>
              </div>
              <ul className="space-y-3 max-md:space-y-0">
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
    <li className="border border-border bg-muted p-3 text-sm max-md:border-x-0 max-md:border-t-0 max-md:last:border-b-0 max-md:bg-transparent max-md:px-0">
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
