'use client';

import { useSearchParams } from 'next/navigation';
import { Fragment, useMemo, useState, type CSSProperties } from 'react';

import { badgeStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { readLadderSort, writeLadderSort } from './standingsAddress';
import type { StandingsData } from './standingsFormat';
import { SortHeader } from './StandingsLadderParts';
import { StandingsLadderRow } from './StandingsLadderRow';
import { StandingsPhoneLadder } from './StandingsPhoneLadder';
import { StandingsTeamDetail } from './StandingsTeamDetail';
import { SORTS, type SortKey } from './standingsLadderSort';

// Minimum widths: rank 5.5rem and the stat columns (56rem with finals), plus the team column (at
// least 13rem). Narrower screens scroll with rank and team pinned; phones get StandingsPhoneLadder.
const LADDER_MIN_WIDTH_STYLE = { '--ladder-min': '74.5rem' } as CSSProperties;

export function StandingsLadder({
  data,
  leagueId,
}: {
  data: StandingsData;
  leagueId: string;
}): React.JSX.Element {
  const searchParams = useSearchParams();
  const sort = useMemo(() => readLadderSort(searchParams), [searchParams]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const teamsById = useMemo(
    () => new Map(data.teams.map((team) => [team.memberId, team])),
    [data.teams]
  );

  const rows = useMemo(() => {
    const spec = SORTS[sort.key];
    const direction = (spec.highFirst ? -1 : 1) * (sort.flipped ? -1 : 1);
    return [...data.teams].sort(
      (left, right) => (spec.value(left) - spec.value(right)) * direction || left.rank - right.rank
    );
  }, [data.teams, sort]);
  const showFinalsLine = sort.key === 'rank' && !sort.flipped && data.finalsTeams > 0;
  const hasOdds = data.teams.some((team) => team.finals !== null);
  const columnCount = hasOdds ? 10 : 9;

  function toggleSort(key: SortKey) {
    writeLadderSort({ key, flipped: sort.key === key && !sort.flipped });
  }

  const toggleTeam = (memberId: string) =>
    setExpanded((current) => (current === memberId ? null : memberId));

  const headerProps = { sort, onSort: toggleSort };

  return (
    <div className={cn(tableStyles.frame, 'overflow-hidden')}>
      <StandingsPhoneLadder
        data={data}
        leagueId={leagueId}
        teamsById={teamsById}
        expanded={expanded}
        onToggle={toggleTeam}
      />
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
        tabIndex={0}
        role="region"
        aria-label="League ladder table"
        className="relative overflow-x-auto max-md:hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
      >
        <table
          className={cn(tableStyles.table, 'min-w-[var(--ladder-min)] table-fixed')}
          style={LADDER_MIN_WIDTH_STYLE}
        >
          <caption className="sr-only">
            League ladder. Sorted by {SORTS[sort.key].label.toLowerCase()}. Select a team to see its
            results.
          </caption>
          <thead>
            <tr className={cn(tableStyles.headRow, 'bg-muted')}>
              <SortHeader
                {...headerProps}
                sortKey="rank"
                align="left"
                className="sticky left-0 z-10 w-[5.5rem] bg-muted pl-2"
              >
                #
              </SortHeader>
              <th
                scope="col"
                className={cn(
                  tableStyles.th,
                  'sticky left-[5.5rem] z-10 bg-muted py-2 pl-0 pr-2 align-middle shadow-[1px_0_0_0_var(--border)]'
                )}
              >
                Team
              </th>
              <th
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'w-24 px-2 py-2 align-middle')}
              >
                W–L–D
              </th>
              <SortHeader {...headerProps} sortKey="winPct" className="w-20">
                Win %
              </SortHeader>
              <SortHeader {...headerProps} sortKey="gamesBack" className="w-16">
                GB
              </SortHeader>
              {hasOdds ? (
                <SortHeader {...headerProps} sortKey="finals" className="w-24">
                  Finals
                </SortHeader>
              ) : null}
              <SortHeader {...headerProps} sortKey="categoryWinPct" className="w-40">
                Categories
              </SortHeader>
              <SortHeader {...headerProps} sortKey="streak" className="w-20">
                Streak
              </SortHeader>
              <th scope="col" className={cn(tableStyles.th, 'w-36 px-3 py-2 align-middle')}>
                Last 5
              </th>
              <th scope="col" className={cn(tableStyles.th, 'w-44 px-3 py-2 align-middle')}>
                {data.liveRound ? `Round ${data.liveRound}` : 'Next'}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((team) => {
              const isOpen = expanded === team.memberId;
              return (
                <Fragment key={team.memberId}>
                  <StandingsLadderRow
                    team={team}
                    data={data}
                    teamsById={teamsById}
                    hasOdds={hasOdds}
                    isOpen={isOpen}
                    onToggle={() => toggleTeam(team.memberId)}
                  />
                  {isOpen ? (
                    <tr
                      id={`standings-detail-${team.memberId}`}
                      className={cn(tableStyles.row, 'bg-muted')}
                    >
                      <td colSpan={columnCount} className="p-0">
                        <StandingsTeamDetail
                          team={team}
                          leagueId={leagueId}
                          teamsById={teamsById}
                        />
                      </td>
                    </tr>
                  ) : null}
                  {showFinalsLine && team.rank === data.finalsTeams ? (
                    <tr aria-hidden="true" className={tableStyles.row}>
                      <td colSpan={columnCount} className="bg-card p-0">
                        <div className="flex h-8 items-center gap-3">
                          <span className="sticky left-0 z-20 flex h-full items-center bg-card pl-4 pr-1">
                            <span className={badgeStyles({ tone: 'brand', size: 'md' })}>
                              Finals
                            </span>
                          </span>
                          <span className="h-0.5 flex-1 bg-primary" />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
        {showFinalsLine
          ? `Top ${data.finalsTeams} make finals. `
          : data.finalsTeams > 0
            ? 'Sort by ladder position to see the finals line. '
            : ''}
        Games back counts a draw as half a game. Categories are all categories won and lost this
        season.{hasOdds ? ' Finals chances simulate the remaining games 5,000 times.' : ''}
      </p>
    </div>
  );
}
