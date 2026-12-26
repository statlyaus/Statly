'use client';

import Link from 'next/link';
import type { ReactElement } from 'react';

import { shortRoundLabel } from '@/components/tipping/tippingFormat';
import { focusInset } from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';
import { venueLabel, withoutPoints } from '@/lib/aflFixtureView';
import { cn } from '@/lib/utils';
import type { ClubSeasonMatch } from '@/server/aflFixture/loadMatch';

import { ClubGuernsey } from './ClubGuernsey';
import { matchHref } from './fixtureLinks';
import { useFixturePreferences } from './fixturePreferences';
import { clockTime, shortDay, useVisitorZone } from './fixtureTime';
import { MatchStatus } from './matchStatus';
import { OutcomeBadge } from './PastMatchList';
import { useLiveScores } from './useLiveScores';

/** A club's season in order, with each result or start time. Each match opens its page. */
export function ClubSeasonList({
  club,
  matches,
}: {
  readonly club: string;
  readonly matches: readonly ClubSeasonMatch[];
}): ReactElement {
  const { nowMs, scoreOf } = useLiveScores(matches);
  const { ready, hideScores } = useFixturePreferences();
  const zone = useVisitorZone();
  return (
    <ol className="divide-y divide-border border-y border-border">
      {matches.map((match) => {
        const atHome = match.homeTeam === club;
        const opponent = atHome ? match.awayTeam : match.homeTeam;
        const known = scoreOf(match);
        const score = hideScores ? withoutPoints(known) : known;
        const own = (atHome ? score?.homePoints : score?.awayPoints) ?? null;
        const other = (atHome ? score?.awayPoints : score?.homePoints) ?? null;
        const over = score?.state === 'final' || score?.state === 'full-time';
        const started =
          known !== null || (nowMs !== null && Date.parse(match.startTimeUtc) <= nowMs);
        return (
          <li key={match.matchUid}>
            <Link
              href={matchHref(match.matchUid)}
              className={cn(
                'grid min-h-16 grid-cols-[2.25rem_2rem_minmax(0,1fr)_auto_1rem] items-center gap-3 py-2 hover:bg-muted sm:grid-cols-[3rem_2.25rem_minmax(0,1fr)_auto_1rem] sm:px-3',
                focusInset
              )}
            >
              <span className="font-display text-sm font-semibold tabular-nums text-muted-foreground">
                {shortRoundLabel(match.round)}
              </span>
              <ClubGuernsey club={opponent} className="w-8 sm:w-9" />
              <span className="min-w-0">
                <span className="block font-display text-base font-bold leading-tight text-foreground">
                  v&nbsp;{opponent}
                </span>
                <span className="block font-sans text-sm text-muted-foreground">
                  {atHome ? 'Home' : 'Away'}, {venueLabel(match.venue)}
                </span>
              </span>
              <span
                className={cn(
                  'text-right font-display text-sm tabular-nums',
                  !ready && known && 'invisible'
                )}
              >
                {own !== null && other !== null ? (
                  <span className="inline-flex items-center gap-2 text-lg font-bold text-foreground">
                    {over ? (
                      <OutcomeBadge result={own > other ? 'W' : own < other ? 'L' : 'D'} />
                    ) : null}
                    {own}–{other}
                  </span>
                ) : started && match.timesSet ? (
                  <MatchStatus
                    startTimeUtc={match.startTimeUtc}
                    score={score}
                    nowMs={nowMs}
                    brief
                  />
                ) : match.timesSet ? (
                  <>
                    <span className="block font-bold text-foreground">
                      {shortDay(match.startTimeUtc, zone)}
                    </span>
                    <span className="block text-muted-foreground">
                      {clockTime(match.startTimeUtc, zone)}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Time not set</span>
                )}
              </span>
              <RowChevron />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
