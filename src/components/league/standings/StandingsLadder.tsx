'use client';

import { useSearchParams } from 'next/navigation';
import { Fragment, useMemo, useState } from 'react';

import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { readLadderSort, writeLadderSort } from './standingsAddress';
import type { StandingsData } from './standingsFormat';
import { SortHeader } from './StandingsLadderParts';
import { FINALS_LINE, FinalsKey } from './StandingsBits';
import { StandingsLadderRow } from './StandingsLadderRow';
import { StandingsPhoneLadder } from './StandingsPhoneLadder';
import { StandingsTeamDetail } from './StandingsTeamDetail';
import { SORTS, type SortKey } from './standingsLadderSort';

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
  const hasFinalsLine = data.finalsTeams > 0 && data.finalsTeams < data.teams.length;
  const showFinalsLine = hasFinalsLine && sort.key === 'rank' && !sort.flipped;
  const hasOdds = data.teams.some((team) => team.finals !== null);
  const columnCount = hasOdds ? 8 : 7;

  function toggleSort(key: SortKey) {
    writeLadderSort({ key, flipped: sort.key === key && !sort.flipped });
  }

  const toggleTeam = (memberId: string) =>
    setExpanded((current) => (current === memberId ? null : memberId));

  const headerProps = { sort, onSort: toggleSort };

  return (
    <div>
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
        <table className={tableStyles.table}>
          <caption className="sr-only">
            League ladder. Sorted by {SORTS[sort.key].label.toLowerCase()}. Select a team to see its
            results.
          </caption>
          <thead className="border-b border-border">
            <tr className="h-10">
              <SortHeader {...headerProps} sortKey="rank" className="pl-2">
                #
              </SortHeader>
              <th scope="col" className={cn(tableStyles.th, 'px-3 py-0 align-middle')}>
                Team
              </th>
              <th
                scope="col"
                className={cn(
                  tableStyles.th,
                  tableStyles.number,
                  'whitespace-nowrap px-3 py-0 align-middle'
                )}
              >
                W–L–D
              </th>
              <SortHeader {...headerProps} sortKey="winPct">
                Win %
              </SortHeader>
              <SortHeader {...headerProps} sortKey="gamesBack">
                GB
              </SortHeader>
              <SortHeader {...headerProps} sortKey="categoryWinPct">
                Categories
              </SortHeader>
              <SortHeader {...headerProps} sortKey="streak" className={hasOdds ? '' : 'pr-3'}>
                Streak
              </SortHeader>
              {hasOdds ? (
                <SortHeader {...headerProps} sortKey="finals" className="pr-3">
                  Finals
                </SortHeader>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((team) => {
              const isOpen = expanded === team.memberId;
              // An open row's results stay above the line with it.
              const finalsLine =
                showFinalsLine && team.rank === data.finalsTeams ? FINALS_LINE : undefined;
              return (
                <Fragment key={team.memberId}>
                  <StandingsLadderRow
                    team={team}
                    isYou={team.memberId === data.viewerMemberId}
                    hasOdds={hasOdds}
                    isOpen={isOpen}
                    className={isOpen ? undefined : finalsLine}
                    onToggle={() => toggleTeam(team.memberId)}
                  />
                  {isOpen ? (
                    <tr
                      id={`standings-detail-${team.memberId}`}
                      className={cn(tableStyles.row, 'bg-muted', finalsLine)}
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
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {showFinalsLine ? (
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground md:px-5">
          <FinalsKey teams={data.finalsTeams} />
        </p>
      ) : null}
    </div>
  );
}
