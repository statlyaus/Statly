import Link from 'next/link';
import type { ReactElement, ReactNode } from 'react';

import { badgeStyles, focusInset } from '@/components/ui/controlStyles';
import { venueLabel, type FixtureMatchView, type MatchScore } from '@/lib/aflFixtureView';
import { cn } from '@/lib/utils';

import { SketchJumper } from '@/components/ui/SketchJumper';
import { matchHref } from './fixtureLinks';
import { isBehind } from './matchStatus';

function Club({ club }: { readonly club: string }): ReactElement {
  return (
    <span className="flex min-w-0 flex-col items-center gap-2 text-center font-display text-xs font-bold leading-tight sm:text-xl">
      <SketchJumper
        club={club}
        className="w-13 [filter:drop-shadow(0_0_1px_var(--foreground))] sm:w-21"
      />
      {club}
    </span>
  );
}

function Points({
  points,
  goals,
  behind,
}: {
  /** Null while the visitor has scores hidden. */
  readonly points: number | null;
  readonly goals: number | null;
  readonly behind: boolean;
}): ReactElement {
  return (
    <span
      className={cn('text-center font-display tabular-nums', behind && 'text-muted-foreground')}
    >
      <span className="block text-[min(2.625rem,calc(18vw-2rem))] font-extrabold leading-none tracking-tight sm:text-[4rem] lg:text-[5.5rem]">
        {points ?? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">Score hidden</span>
          </>
        )}
      </span>
      {goals !== null && points !== null ? (
        <span className="mt-1 block text-sm text-muted-foreground sm:text-lg">
          <span className="sr-only">, goals and behinds </span>
          {goals}.{points - goals * 6}
        </span>
      ) : null}
    </span>
  );
}

/** Phones have no room for the clock between two three-figure scores, so it sits by the status. */
function PhoneClock({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <span className="font-display font-bold tabular-nums text-foreground sm:hidden">
      {children}
    </span>
  );
}

/** A match being played, as a scoreboard. */
export function LiveBoard({
  match,
  score,
}: {
  readonly match: FixtureMatchView;
  readonly score: MatchScore;
}): ReactElement {
  const home = score.homePoints;
  const away = score.awayPoints;
  const live = score.state === 'live';
  return (
    <li {...(live ? { 'data-status': 'live' } : {})}>
      <Link
        href={matchHref(match.matchUid)}
        className={cn(
          'ground-ink block bg-background px-3 pb-5 pt-3 text-foreground sm:px-7 sm:pb-7 sm:pt-5',
          focusInset
        )}
      >
        <span className="flex min-h-7 items-center justify-between gap-3 font-sans text-sm text-muted-foreground">
          {live ? (
            <span className="flex items-center gap-2">
              <span className={badgeStyles({ tone: 'live', size: 'sm', caps: false })}>Live</span>
              <PhoneClock>{score.clock}</PhoneClock>
            </span>
          ) : (
            <span>
              <span className="font-semibold text-foreground">Score delayed</span>
              {score.clock ? <PhoneClock>, last at {score.clock}</PhoneClock> : null}
            </span>
          )}
          {venueLabel(match.venue)}
        </span>
        <span className="mt-2 grid grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)_4.75rem] items-center sm:grid-cols-[minmax(0,1fr)_8rem_7rem_8rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_10.5rem_9rem_10.5rem_minmax(0,1fr)]">
          <Club club={match.homeTeam} />
          <Points points={home} goals={score.goals?.home ?? null} behind={isBehind(home, away)} />
          <span className="hidden text-center font-display text-xl font-bold tabular-nums sm:block">
            {live || !score.clock ? null : (
              <span className="block text-sm font-medium text-muted-foreground">Last at</span>
            )}
            {score.clock}
          </span>
          <Points points={away} goals={score.goals?.away ?? null} behind={isBehind(away, home)} />
          <Club club={match.awayTeam} />
        </span>
      </Link>
    </li>
  );
}
