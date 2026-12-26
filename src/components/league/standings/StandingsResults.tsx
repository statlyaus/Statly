'use client';

import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';

import { ResultChip, TeamMark } from '@/components/scores/MatchupScore';
import { EmptyState } from '@/components/ui/EmptyState';
import { focusInset, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import {
  describeResult,
  matchCentreHref,
  RESULT_TO_CHIP,
  type StandingsData,
  type TeamRoundResult,
} from './standingsFormat';

const DEFAULT_READOUT = 'Hover over, tap or focus a result to see the match.';

/** Every team's result in every round. Your own matches open in the Match Centre. */
export function StandingsResults({
  data,
  leagueId,
}: {
  data: StandingsData;
  leagueId: string;
}): React.JSX.Element {
  const [readout, setReadout] = useState(DEFAULT_READOUT);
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
    return (
      <EmptyState
        message="Results appear once the fixture is published."
        className="border border-border bg-card"
      />
    );
  }

  return (
    <div className={cn(tableStyles.frame, 'overflow-hidden')}>
      <p
        aria-live="polite"
        className="min-h-10 border-b border-border px-4 py-2.5 text-sm text-foreground first-letter:uppercase"
      >
        {readout}
      </p>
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
            <tr className={cn(tableStyles.headRow, 'bg-muted')}>
              <th
                scope="col"
                className={cn(
                  tableStyles.th,
                  'sticky left-0 z-10 w-60 bg-muted py-2 pl-4 pr-2 max-md:w-36 max-md:pl-3 text-left shadow-[1px_0_0_0_var(--border)]'
                )}
              >
                Team
              </th>
              {data.rounds.map((round) => (
                <th
                  key={round.round}
                  scope="col"
                  className={cn(tableStyles.th, 'px-1 py-2 text-center')}
                >
                  R{round.round}
                  {round.status === 'LIVE' ? (
                    <span className="block text-[0.6875rem] font-bold uppercase text-status-live">
                      Live
                    </span>
                  ) : round.phase === 'FINALS' ? (
                    <span className="block text-[0.6875rem] font-bold uppercase">Final</span>
                  ) : null}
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
                <tr key={team.memberId} className={cn(tableStyles.row, 'h-12', rowBg)}>
                  <th
                    scope="row"
                    className={cn(
                      tableStyles.td,
                      'sticky left-0 z-10 py-1 pl-4 pr-2 max-md:pl-3 text-left font-normal shadow-[1px_0_0_0_var(--border)]',
                      rowBg
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="w-5 text-right text-sm font-bold max-md:shrink-0 tabular-nums text-foreground">
                        {team.rank}
                      </span>
                      <span className="max-md:hidden md:contents">
                        <TeamMark
                          teamName={team.teamName}
                          logoUrl={team.teamLogoUrl}
                          logoFraming={team.teamLogoFraming}
                          size="sm"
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
                    const involvesYou =
                      isYou || (result?.opponentId ?? null) === data.viewerMemberId;
                    return (
                      <td key={round.round} className={cn(tableStyles.td, 'px-1 py-0 text-center')}>
                        {result ? (
                          <ResultCell
                            isYou={isYou}
                            result={result}
                            label={`Round ${round.round}: ${team.teamName} ${describeResult(result, opponent?.teamName ?? null)}`}
                            opponent={opponent ?? null}
                            href={
                              involvesYou &&
                              result.status !== 'BYE' &&
                              result.status !== 'SCHEDULED'
                                ? matchCentreHref(leagueId, round.round)
                                : null
                            }
                            onShow={setReadout}
                            onHide={() => setReadout(DEFAULT_READOUT)}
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
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
        Scores are categories won–lost. Results in your row, and against you, open in the Match
        Centre.
      </p>
    </div>
  );
}

function ResultCell({
  isYou,
  result,
  label,
  opponent,
  href,
  onShow,
  onHide,
}: {
  isYou: boolean;
  result: TeamRoundResult;
  label: string;
  opponent: StandingsData['teams'][number] | null;
  href: string | null;
  onShow: (text: string) => void;
  onHide: () => void;
}) {
  const content =
    result.status === 'BYE' ? (
      <span className="text-xs text-muted-foreground">Bye</span>
    ) : result.result ? (
      <span className="flex flex-col items-center gap-0.5">
        <ResultChip result={RESULT_TO_CHIP[result.result]} className="size-5" />
        <span className="text-[0.6875rem] tabular-nums text-muted-foreground">
          {result.categoriesFor}–{result.categoriesAgainst}
        </span>
      </span>
    ) : result.status === 'LIVE' ? (
      <span className="flex flex-col items-center gap-0.5">
        <span className="text-xs font-bold tabular-nums text-foreground">
          {result.categoriesFor}–{result.categoriesAgainst}
        </span>
        <span className={cn('text-[0.6875rem] font-bold uppercase', !isYou && 'text-status-live')}>
          Live
        </span>
      </span>
    ) : (
      <span className="text-xs text-muted-foreground">
        {opponent ? (
          // The opponent's own symbol when it has one, initials only when not (Apple, Lockups:
          // monograms).
          <span className="inline-flex items-center gap-1">
            v
            <TeamMark
              teamName={opponent.teamName}
              logoUrl={opponent.teamLogoUrl}
              logoFraming={opponent.teamLogoFraming}
              size="sm"
            />
          </span>
        ) : (
          'TBC'
        )}
      </span>
    );
  const common = {
    'aria-label': label,
    onPointerEnter: () => onShow(label),
    // A tap also fires pointerleave; only a mouse leaving clears the readout.
    onPointerLeave: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') onHide();
    },
    onFocus: () => onShow(label),
    onBlur: onHide,
    className: `mx-auto flex min-h-10 w-full max-w-16 max-md:min-h-11 items-center justify-center rounded-md hover:bg-muted ${focusInset}`,
  };
  return href ? (
    <Link href={href} {...common}>
      {content}
    </Link>
  ) : (
    // Tapping shows the match in the readout (touch has no hover).
    <button type="button" onClick={() => onShow(label)} {...common}>
      {content}
    </button>
  );
}
