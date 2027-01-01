import { User } from 'lucide-react';
import Link from 'next/link';

import { TeamMark } from '@/components/scores/MatchupScore';
import { tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { FINALS_LINE, FinalsKey } from './StandingsBits';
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
 * season will use. `StandingsPreseasonSide` sits beside it.
 */
export function StandingsPreseason({
  data,
  leagueId,
  managerNames,
}: {
  data: StandingsData;
  leagueId: string;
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
    <div>
      <table className={tableStyles.table}>
        <caption className="sr-only">League ladder before the first round</caption>
        <thead>
          <tr className="h-10 border-b border-border [&_th]:px-3 [&_th]:py-0 [&_th]:align-middle">
            <th scope="col" className={cn(tableStyles.th, 'w-12 text-right')}>
              #
            </th>
            <th scope="col" className={tableStyles.th}>
              Team
            </th>
            <th scope="col" className={cn(tableStyles.th, WIDE)}>
              Manager
            </th>
            <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'whitespace-nowrap')}>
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
                className={cn(tableStyles.row, 'h-12', isYou && 'ground-sun', finalsRow(team.rank))}
              >
                <td className={cn(number, 'font-medium')}>{team.rank}</td>
                <td className={cn(cell, 'max-w-0 w-full md:w-auto md:max-w-none')}>
                  <span className="flex items-center gap-3">
                    <TeamMark
                      teamName={team.teamName}
                      logoUrl={team.teamLogoUrl}
                      logoFraming={team.teamLogoFraming}
                      size="list"
                    />
                    <Link
                      href={`/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(team.memberId)}`}
                      className={cn(
                        textLinkStyles,
                        'flex min-h-11 min-w-0 items-center leading-tight wrap-anywhere'
                      )}
                    >
                      {team.teamName}
                    </Link>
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
                  <td className={cn(cell, WIDE)}>{openingOpponent(team, firstRound, teamsById)}</td>
                ) : null}
              </tr>
            );
          })}
          {spots.map(({ rank, teamName }) => (
            <tr
              key={rank}
              className={cn(tableStyles.row, 'h-12 text-muted-foreground', finalsRow(rank))}
            >
              <td className={cn(number, 'font-medium')}>{rank}</td>
              <td className={cn(cell, 'max-w-0 w-full md:w-auto md:max-w-none')}>
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-8 shrink-0 items-center justify-center rounded-cut bg-muted"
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
