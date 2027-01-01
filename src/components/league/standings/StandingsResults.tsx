'use client';

import Link from 'next/link';
import { useMemo, type CSSProperties } from 'react';

import { ResultChip, TeamMark } from '@/components/scores/MatchupScore';
import { EmptyState } from '@/components/ui/EmptyState';
import { focusInset, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { LiveTag } from './LiveTag';
import {
  describeResult,
  matchCentreHref,
  RESULT_TO_CHIP,
  type StandingsData,
  type TeamRoundResult,
} from './standingsFormat';

/** Who every team played each round and how it went. Matches with a score open in the Match Centre. */
export function StandingsResults({
  data,
  leagueId,
}: {
  data: StandingsData;
  leagueId: string;
}): React.JSX.Element {
  const teamsById = useMemo(
    () => new Map(data.teams.map((team) => [team.memberId, team])),
    [data.teams]
  );
  // The team column plus the rounds; it is narrower on a phone, so more rounds show beside it.
  const widths = {
    '--results-min': `${15 + data.rounds.length * 4.75}rem`,
    '--results-min-phone': `${9 + data.rounds.length * 4}rem`,
  } as CSSProperties;

  if (data.rounds.length === 0) {
    return <EmptyState message="Results appear once the fixture is published." />;
  }

  return (
    <div className="overflow-hidden">
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
        tabIndex={0}
        role="region"
        aria-label="Results by round table"
        className="relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
      >
        <table
          className={cn(
            tableStyles.table,
            'min-w-[var(--results-min)] table-fixed max-md:min-w-[var(--results-min-phone)]'
          )}
          style={widths}
        >
          <caption className="sr-only">Results by round for every team, in ladder order</caption>
          <thead>
            <tr className={'h-10 border-b border-border'}>
              <th
                scope="col"
                className={cn(
                  tableStyles.th,
                  'sticky left-0 z-10 w-60 bg-card py-0 pl-4 pr-2 align-middle max-md:w-36 max-md:pl-3 text-left shadow-[1px_0_0_0_var(--border)]'
                )}
              >
                Team
              </th>
              {data.rounds.map((round) => (
                <th
                  key={round.round}
                  scope="col"
                  className={cn(tableStyles.th, 'px-1 py-0 text-center align-middle')}
                >
                  {round.status === 'LIVE' ? (
                    <span className="inline-flex items-center gap-1.5">
                      R{round.round}
                      <LiveTag className="text-xs" />
                    </span>
                  ) : round.phase === 'FINALS' ? (
                    `R${round.round} Final`
                  ) : (
                    `R${round.round}`
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.teams.map((team) => {
              const isYou = team.memberId === data.viewerMemberId;
              const rowBg = isYou ? 'ground-sun' : 'bg-card';
              const byRound = new Map(team.results.map((result) => [result.round, result]));
              return (
                <tr key={team.memberId} className={cn(tableStyles.row, 'h-16', rowBg)}>
                  <th
                    scope="row"
                    className={cn(
                      tableStyles.td,
                      'sticky left-0 z-10 py-1 pl-4 pr-2 max-md:pl-3 text-left font-normal shadow-[1px_0_0_0_var(--border)]',
                      rowBg
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-3 max-md:gap-2">
                      <span className="w-5 text-right text-sm font-medium max-md:shrink-0 tabular-nums text-muted-foreground">
                        {team.rank}
                      </span>
                      <span className="max-md:hidden md:contents">
                        <TeamMark
                          teamName={team.teamName}
                          logoUrl={team.teamLogoUrl}
                          logoFraming={team.teamLogoFraming}
                          size="list"
                        />
                      </span>
                      <span className="min-w-0 break-words font-semibold text-foreground max-md:leading-tight md:truncate">
                        {team.teamName}
                      </span>
                    </span>
                  </th>
                  {data.rounds.map((round) => {
                    const result = byRound.get(round.round);
                    const opponent = result?.opponentId ? teamsById.get(result.opponentId) : null;
                    return (
                      <td key={round.round} className={cn(tableStyles.td, 'px-1 py-0 text-center')}>
                        {result ? (
                          <ResultCell
                            result={result}
                            label={`Round ${round.round}: ${team.teamName} ${describeResult(result, opponent?.teamName ?? null)}`}
                            opponent={opponent ?? null}
                            href={
                              result.status !== 'BYE' && result.status !== 'SCHEDULED'
                                ? matchCentreHref(leagueId, round.round, result.matchupId)
                                : null
                            }
                          />
                        ) : (
                          <span className="text-muted-foreground">–</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ResultCell({
  result,
  label,
  opponent,
  href,
}: {
  result: TeamRoundResult;
  label: string;
  opponent: StandingsData['teams'][number] | null;
  href: string | null;
}) {
  const isScored = result.result !== null || result.status === 'LIVE';
  const content = (
    <span aria-hidden="true" className="flex flex-col items-center gap-1 text-xs">
      {opponent ? (
        <TeamMark
          teamName={opponent.teamName}
          logoUrl={opponent.teamLogoUrl}
          logoFraming={opponent.teamLogoFraming}
          size="sm"
        />
      ) : (
        <span className="text-muted-foreground">{result.status === 'BYE' ? 'Bye' : 'TBC'}</span>
      )}
      {isScored ? (
        <span className="flex items-center gap-1 font-semibold tabular-nums text-foreground">
          {result.result ? (
            <ResultChip
              result={RESULT_TO_CHIP[result.result]}
              className="size-4 text-[0.6875rem]"
            />
          ) : null}
          {result.categoriesFor}–{result.categoriesAgainst}
        </span>
      ) : null}
    </span>
  );
  return href ? (
    <Link
      href={href}
      aria-label={label}
      className={`mx-auto flex min-h-14 w-full max-w-20 items-center justify-center rounded-cut hover:bg-muted ${focusInset}`}
    >
      {content}
    </Link>
  ) : (
    <>
      {content}
      <span className="sr-only">{label}</span>
    </>
  );
}
