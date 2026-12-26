import Link from 'next/link';
import { Fragment } from 'react';

import { TeamMark } from '@/components/scores/MatchupScore';
import { focusOutline, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { FinalsChance, FinalsDivider, FormChips, Movement } from './StandingsBits';
import { formatRecord, type StandingsData } from './standingsFormat';

/**
 * The ladder at a glance, for the league Overview: the same rank, movement, form, finals chance
 * and finals line as the Standings ladder, sized to fit a card without scrolling.
 */
export function StandingsLadderCompact({
  data,
  leagueId,
}: {
  data: StandingsData;
  leagueId: string;
}): React.JSX.Element {
  const hasOdds = data.teams.some((team) => team.finals !== null);
  // Last 5 is hidden on phones, so the finals line spans one column fewer there.
  const columnCount = hasOdds ? 5 : 4;
  return (
    <div>
      <table className={cn(tableStyles.table, 'table-fixed')}>
        <caption className="sr-only">League ladder</caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th
              scope="col"
              className={cn(tableStyles.th, 'w-[3.75rem] p-0 py-2 pl-3 sm:w-[4.5rem] sm:pl-4')}
            >
              #
            </th>
            <th scope="col" className={cn(tableStyles.th, 'p-0 py-2')}>
              Team
            </th>
            <th
              scope="col"
              className={cn(
                tableStyles.th,
                tableStyles.number,
                'w-14 px-1 py-2 max-sm:whitespace-nowrap sm:w-16 sm:px-2'
              )}
            >
              <abbr title="Wins, losses, draws" className="no-underline">
                W–L–D
              </abbr>
            </th>
            <th scope="col" className={cn(tableStyles.th, 'hidden w-36 px-3 py-2 sm:table-cell')}>
              Last 5
            </th>
            {hasOdds ? (
              <th
                scope="col"
                className={cn(
                  tableStyles.th,
                  tableStyles.number,
                  'w-[4.5rem] py-2 pl-2 pr-3 sm:w-24 sm:pr-4'
                )}
              >
                Finals
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {data.teams.map((team) => {
            const isYou = team.memberId === data.viewerMemberId;
            return (
              <Fragment key={team.memberId}>
                <tr
                  aria-label={`${team.rank}. ${team.teamName}${isYou ? ' (your team)' : ''}`}
                  className={cn(tableStyles.row, 'h-12', isYou && 'ground-sun')}
                >
                  <td className={cn(tableStyles.td, 'p-0 pl-3 sm:pl-4')}>
                    <span className="flex items-center gap-1.5">
                      <span className="w-5 text-right font-sans text-base font-bold tabular-nums text-foreground">
                        {team.rank}
                      </span>
                      <Movement value={team.movement} />
                    </span>
                  </td>
                  <th
                    scope="row"
                    className={cn(tableStyles.td, 'min-w-0 p-0 py-1.5 text-left font-normal')}
                  >
                    <span className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                      {/* On the smallest phones the room goes to the name. */}
                      <span className="contents max-[359px]:hidden">
                        <TeamMark
                          teamName={team.teamName}
                          logoUrl={team.teamLogoUrl}
                          logoFraming={team.teamLogoFraming}
                          size="sm"
                        />
                      </span>
                      <Link
                        href={`/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(team.memberId)}`}
                        className={cn(
                          'min-w-0 font-semibold text-foreground hover:underline max-md:flex max-md:min-h-11 max-md:items-center max-md:leading-tight max-md:wrap-anywhere md:truncate',
                          focusOutline
                        )}
                      >
                        {team.teamName}
                      </Link>
                      {isYou ? (
                        <span className="shrink-0 rounded-sm bg-product-accent px-1 text-[0.6875rem] font-bold leading-4 text-product-accent-foreground">
                          YOU
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <td
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'whitespace-nowrap px-1 py-0 font-semibold text-foreground sm:px-2'
                    )}
                  >
                    {formatRecord(team.wins, team.losses, team.draws)}
                  </td>
                  <td className={cn(tableStyles.td, 'hidden px-3 py-0 sm:table-cell')}>
                    <FormChips form={team.form} />
                  </td>
                  {hasOdds ? (
                    <td
                      className={cn(tableStyles.td, tableStyles.number, 'py-0 pl-2 pr-3 sm:pr-4')}
                    >
                      <FinalsChance finals={team.finals} />
                    </td>
                  ) : null}
                </tr>
                {data.finalsTeams > 0 &&
                team.rank === data.finalsTeams &&
                team.rank < data.teams.length ? (
                  <>
                    <tr aria-hidden="true" className={cn(tableStyles.row, 'sm:hidden')}>
                      <td colSpan={columnCount - 1} className="p-0">
                        <FinalsDivider className="h-8 px-3" />
                      </td>
                    </tr>
                    <tr aria-hidden="true" className={cn(tableStyles.row, 'hidden sm:table-row')}>
                      <td colSpan={columnCount} className="p-0">
                        <FinalsDivider className="h-8 px-4" />
                      </td>
                    </tr>
                  </>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {hasOdds ? (
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
          Top {data.finalsTeams} make finals. Finals chances simulate the remaining games 5,000
          times.
        </p>
      ) : null}
    </div>
  );
}
