import { User } from 'lucide-react';
import Link from 'next/link';

import {
  DetailRow,
  formatLeagueScoringModeLabel,
} from '@/components/league/overview/OverviewCards';
import { formatLeagueDateTime } from '@/components/league/overview/overviewSnapshot';
import { TeamMark } from '@/components/scores/MatchupScore';
import { ShareButton } from '@/components/ui/ShareButton';
import { tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import { cn } from '@/lib/utils';
import type { League } from '@/types/leagues';

import { FINALS_LINE, FinalsKey, YouTag } from './StandingsBits';
import {
  formatPct,
  formatRecord,
  openSpotsOf,
  type StandingsData,
  type StandingsTeam,
} from './standingsFormat';

/** The columns a phone leaves out. */
const WIDE = 'max-md:hidden';

/**
 * The ladder before the first game: every place in the league, filled or not, in the columns the
 * season will use. Beside it is how to fill the places left and when the league drafts.
 */
export function StandingsPreseason({
  data,
  league,
  managerNames,
}: {
  data: StandingsData;
  league: League;
  /** Manager names by member id. */
  managerNames: ReadonlyMap<string, string>;
}): React.JSX.Element {
  const spots = openSpotsOf(data);
  const places = data.teams.length + spots.length;
  const teamsById = new Map(data.teams.map((team) => [team.memberId, team]));
  const firstRound = data.rounds[0]?.round;
  const finalsRow = (rank: number) =>
    rank === data.finalsTeams && rank < places ? FINALS_LINE : undefined;
  const cell = cn(tableStyles.td, 'px-3 py-0');
  const number = cn(cell, tableStyles.number);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
      <div className={tableStyles.frame}>
        <table className={tableStyles.table}>
          <caption className="sr-only">League ladder before the first round</caption>
          <thead>
            <tr
              className={cn(
                tableStyles.headRow,
                'h-10 bg-muted [&_th]:px-3 [&_th]:py-0 [&_th]:align-middle'
              )}
            >
              <th scope="col" className={cn(tableStyles.th, 'w-12 text-right')}>
                #
              </th>
              <th scope="col" className={tableStyles.th}>
                Team
              </th>
              <th scope="col" className={cn(tableStyles.th, WIDE)}>
                Manager
              </th>
              <th
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'whitespace-nowrap')}
              >
                W–L–D
              </th>
              <th scope="col" className={cn(tableStyles.th, tableStyles.number, WIDE)}>
                Win %
              </th>
              <th scope="col" className={cn(tableStyles.th, tableStyles.number, WIDE)}>
                Categories
              </th>
              {firstRound ? (
                <th scope="col" className={cn(tableStyles.th, WIDE)}>
                  Round {firstRound}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {data.teams.map((team) => {
              const isYou = team.memberId === data.viewerMemberId;
              const manager = managerNames.get(team.memberId);
              return (
                <tr
                  key={team.memberId}
                  aria-label={`${team.rank}. ${team.teamName}${isYou ? ' (your team)' : ''}`}
                  className={cn(
                    tableStyles.row,
                    'h-11',
                    isYou && 'ground-sun',
                    finalsRow(team.rank)
                  )}
                >
                  <td className={cn(number, 'font-medium')}>{team.rank}</td>
                  <td className={cn(cell, 'max-w-0 w-full md:w-auto md:max-w-none')}>
                    <span className="flex items-center gap-2.5">
                      <TeamMark
                        teamName={team.teamName}
                        logoUrl={team.teamLogoUrl}
                        logoFraming={team.teamLogoFraming}
                        size="sm"
                        side="plain"
                      />
                      <Link
                        href={`/leagues/${encodeURIComponent(league.id)}/teams/${encodeURIComponent(team.memberId)}`}
                        className={cn(
                          textLinkStyles,
                          'flex min-h-11 min-w-0 items-center leading-tight wrap-anywhere'
                        )}
                      >
                        {team.teamName}
                      </Link>
                      {isYou ? <YouTag /> : null}
                    </span>
                  </td>
                  <td className={cn(cell, WIDE)}>{manager || '–'}</td>
                  <td className={cn(number, 'whitespace-nowrap font-semibold')}>
                    {formatRecord(team.wins, team.losses, team.draws)}
                  </td>
                  <td className={cn(number, WIDE)}>{formatPct(team.winPct ?? 0)}</td>
                  <td className={cn(number, WIDE)}>
                    {formatRecord(team.categoryWins, team.categoryLosses, team.categoryDraws)}
                  </td>
                  {firstRound ? (
                    <td className={cn(cell, WIDE)}>
                      {openingOpponent(team, firstRound, teamsById)}
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {spots.map(({ rank, teamName }) => (
              <tr
                key={rank}
                className={cn(tableStyles.row, 'h-11 text-muted-foreground', finalsRow(rank))}
              >
                <td className={cn(number, 'font-medium')}>{rank}</td>
                <td className={cn(cell, 'max-w-0 w-full md:w-auto md:max-w-none')}>
                  <span className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="flex size-7 shrink-0 items-center justify-center rounded bg-muted"
                    >
                      <User className="size-4" />
                    </span>
                    <span className="min-w-0 leading-tight wrap-anywhere">
                      {teamName ?? 'Open spot'}
                      {teamName ? (
                        <span className="block text-xs md:hidden">Not claimed yet</span>
                      ) : null}
                    </span>
                  </span>
                </td>
                <td className={cn(cell, WIDE)}>{teamName ? 'Not claimed yet' : null}</td>
                <td className={cn(number, 'whitespace-nowrap')}>{formatRecord(0, 0, 0)}</td>
                <td className={cn(number, WIDE)}>{formatPct(0)}</td>
                <td className={cn(number, WIDE)}>{formatRecord(0, 0, 0)}</td>
                {firstRound ? <td className={WIDE} /> : null}
              </tr>
            ))}
          </tbody>
        </table>
        {data.finalsTeams > 0 ? (
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            <FinalsKey teams={data.finalsTeams} />
          </p>
        ) : null}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-1">
        {spots.length > 0 ? (
          <section
            aria-labelledby="standings-places-heading"
            className="border border-border bg-card p-4"
          >
            <h3 id="standings-places-heading" className="heading-card text-foreground">
              {spots.length} {spots.length === 1 ? 'place' : 'places'} left
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {data.teams.length} of {places} teams have joined.
            </p>
            <span aria-hidden="true" className="mt-3 flex h-2 gap-0.5">
              {Array.from({ length: places }, (_, index) => (
                <span
                  key={index}
                  className={cn('flex-1', index < data.teams.length ? 'bg-primary' : 'bg-muted')}
                />
              ))}
            </span>
            <p className="mt-4 text-sm text-muted-foreground">
              Invite code{' '}
              <span className="select-all font-semibold text-foreground">{league.code}</span>
            </p>
            <ShareButton
              title={`Join ${league.name} on Statly`}
              text={`Join ${league.name} on Statly with invite code ${league.code}.`}
              url={leagueJoinUrl(league.code)}
              label="Share invite"
              variant="primary"
              className="mt-3 items-stretch"
            />
          </section>
        ) : null}
        <section
          aria-labelledby="standings-season-heading"
          className="border border-border bg-card"
        >
          <h3
            id="standings-season-heading"
            className="heading-card border-b border-border px-4 py-3 text-foreground"
          >
            Season
          </h3>
          <dl className="divide-y divide-border text-sm">
            <DetailRow label="Draft">
              {formatLeagueDateTime(league.draftDate, league.timeZone) ?? 'Not scheduled'}
            </DetailRow>
            <DetailRow label="Regular season">{data.regularSeasonRounds} rounds</DetailRow>
            <DetailRow label="Scoring">
              {formatLeagueScoringModeLabel(data.scoringMode ?? league.scoringMode)}
            </DetailRow>
          </dl>
        </section>
      </div>
    </div>
  );
}

function openingOpponent(
  team: StandingsTeam,
  round: number,
  teamsById: ReadonlyMap<string, StandingsTeam>
): string {
  // Not `upcoming`, which skips a bye to the team's next match.
  const game = team.results.find((result) => result.round === round);
  if (game?.status === 'BYE') return 'Bye';
  const opponent = game?.opponentId ? teamsById.get(game.opponentId) : null;
  return opponent ? `v ${opponent.teamName}` : '–';
}
