'use client';

import Link from 'next/link';
import type { ReactElement } from 'react';

import { shortRoundLabel } from '@/components/tipping/tippingFormat';
import { badgeStyles, focusInset } from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';
import { venueLabel } from '@/lib/aflFixtureView';
import { getTeamName } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { PastMatch } from '@/server/aflFixture/loadMatch';

import { ClubGuernsey } from './ClubGuernsey';
import { matchHref } from './fixtureLinks';
import { useFixturePreferences } from './fixturePreferences';

const OUTCOME = {
  W: { tone: 'win', word: 'Won' },
  L: { tone: 'loss', word: 'Lost' },
  D: { tone: 'draw', word: 'Drew' },
} as const;

export function OutcomeBadge({ result }: { readonly result: 'W' | 'L' | 'D' }): ReactElement {
  const { tone, word } = OUTCOME[result];
  return (
    <span className={badgeStyles({ tone, size: 'xs' })}>
      <span aria-hidden="true">{result}</span>
      <span className="sr-only">{word}</span>
    </span>
  );
}

/**
 * Finished matches as one club saw them: result, opponent, score and when. Each opens its page, if
 * the fixture lists it. Meetings of the same two clubs put the winner first, since the opponent never
 * changes. A visitor who hides scores sees who played and when, and no result.
 */
export function PastMatchList({
  club,
  matches,
  meetings = false,
}: {
  readonly club: string;
  readonly matches: readonly PastMatch[];
  readonly meetings?: boolean;
}): ReactElement {
  const { ready, hideScores } = useFixturePreferences();
  const held = ready ? '' : 'invisible';
  return (
    <ul className={cn('divide-y divide-border', meetings && 'border-t-[1.5px] border-foreground')}>
      {matches.map((match) => {
        const atHome = getTeamName(club) === match.homeTeam;
        const own = atHome ? match.homePoints : match.awayPoints;
        const other = atHome ? match.awayPoints : match.homePoints;
        const opponent = atHome ? match.awayTeam : match.homeTeam;
        const winner = own === other ? null : own > other ? club : opponent;
        const drawn = meetings ? (hideScores ? null : winner) : opponent;
        const title = !meetings
          ? `v\u00a0${opponent}`
          : hideScores
            ? `${match.homeTeam} v ${match.awayTeam}`
            : winner === null
              ? 'Draw'
              : `${winner} by ${Math.abs(own - other)}`;
        const row = cn(
          'grid min-h-14 items-center gap-3 py-2',
          !hideScores
            ? 'grid-cols-[2rem_minmax(0,1fr)_auto_1rem]'
            : meetings
              ? 'grid-cols-[minmax(0,1fr)_1rem]'
              : 'grid-cols-[2rem_minmax(0,1fr)_1rem]'
        );
        const contents = (
          <>
            {drawn === null ? (
              hideScores ? null : (
                <span />
              )
            ) : (
              <ClubGuernsey club={drawn} className={cn('w-8', meetings && held)} />
            )}
            <span className="min-w-0">
              <span
                className={cn(
                  'block font-display text-sm font-bold text-foreground',
                  meetings && held
                )}
              >
                {title}
              </span>
              <span className="block font-sans text-xs text-muted-foreground">
                {shortRoundLabel(match.round)} {match.season}
                {match.venue ? `, ${venueLabel(match.venue)}` : ''}
              </span>
            </span>
            {hideScores ? null : (
              <span
                className={cn(
                  'inline-flex items-center gap-2 font-display text-base font-bold tabular-nums text-foreground',
                  held
                )}
              >
                {meetings ? null : (
                  <OutcomeBadge result={own > other ? 'W' : own < other ? 'L' : 'D'} />
                )}
                {meetings ? Math.max(own, other) : own}–{meetings ? Math.min(own, other) : other}
              </span>
            )}
          </>
        );
        return (
          <li key={match.matchUid}>
            {match.venue === null ? (
              <div className={row}>{contents}</div>
            ) : (
              <Link
                href={matchHref(match.matchUid)}
                className={cn(row, 'hover:bg-muted', focusInset)}
              >
                {contents}
                <RowChevron />
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
