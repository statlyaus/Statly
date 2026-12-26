'use client';

import Link from 'next/link';
import { useMemo, type ReactElement } from 'react';
import { ArrowRight } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { textLinkStyles } from '@/components/ui/controlStyles';
import { formatLongDay, roundLabel, TIPPING_TIME_ZONE } from '@/components/tipping/tippingFormat';
import { cn } from '@/lib/utils';
import { MATCH_OVER_AFTER_MS, type FixtureMatchView } from '@/lib/aflFixtureView';
import type { UpcomingFixture } from '@/server/aflFixture/loadFixture';

import { isAhead, MatchStatus } from './matchStatus';
import { useLiveScores } from './useLiveScores';

const DAY_MS = 24 * 3_600_000;
const PHONE_MATCHES = 4;

const startFormat = new Intl.DateTimeFormat('en-AU', {
  timeZone: TIPPING_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "Wed 17 Mar, 7:30 pm". */
const shortStart = (iso: string) => startFormat.format(new Date(iso)).replace(',', '');

const isOver = (match: FixtureMatchView, nowMs: number) =>
  Date.parse(match.startTimeUtc) + MATCH_OVER_AFTER_MS <= nowMs;

/** Calendar days in Melbourne from now to the start, so it changes at midnight. */
function daysUntil(startTimeUtc: string, nowMs: number): number {
  const day = (ms: number) =>
    Date.parse(
      new Intl.DateTimeFormat('en-CA', { timeZone: TIPPING_TIME_ZONE }).format(new Date(ms))
    );
  return Math.round((day(Date.parse(startTimeUtc)) - day(nowMs)) / DAY_MS);
}

function countdown(days: number): string {
  if (days <= 0) return 'It starts today.';
  return days === 1 ? 'It starts tomorrow.' : `${days} days to go.`;
}

function Side({
  club,
  points,
  ahead,
}: {
  readonly club: string;
  readonly points: number | null;
  readonly ahead: boolean;
}): ReactElement {
  return (
    <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-foreground">
      <ClubSquare club={club} />
      {points !== null ? (
        <span className={cn('tabular-nums', ahead ? 'font-black' : 'font-medium')}>{points}</span>
      ) : null}
    </span>
  );
}

/**
 * The round in play or coming up, on Statly home. The page is cached, so the visitor's own clock
 * picks the round: the server sends the next one too.
 */
export function UpcomingFixtureStrip({
  fixture,
}: {
  readonly fixture: UpcomingFixture;
}): ReactElement {
  const [first, second] = fixture.rounds;
  const matches = useMemo(() => fixture.rounds.flatMap((round) => round.matches), [fixture]);
  const { nowMs, scoreOf } = useLiveScores(matches);
  const firstOver = nowMs !== null && first.matches.every((match) => isOver(match, nowMs));
  const round = firstOver && second ? second : first;
  const opener = first.matches[0];
  const beforeSeason =
    fixture.preseason && (nowMs === null || nowMs < Date.parse(opener.startTimeUtc));
  // Phones show the first few matches that are not over yet, or the last few once all are.
  const open = round.matches.filter((match) => nowMs === null || !isOver(match, nowMs));
  const few = open.length > 0 ? open.slice(0, PHONE_MATCHES) : round.matches.slice(-PHONE_MATCHES);
  const onPhones = new Set(few.map((match) => match.matchUid));

  return (
    <section
      aria-labelledby="home-fixture-heading"
      className="ground-white border-b border-border bg-background"
    >
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10">
        <div className="flex items-start justify-between gap-4 sm:items-end">
          <div>
            <h2 id="home-fixture-heading" className="heading-section text-foreground">
              {roundLabel(round.round)}
            </h2>
            <p className="mt-1 font-sans text-sm text-muted-foreground">
              {beforeSeason
                ? `The ${fixture.season} season starts on ${formatLongDay(opener.startTimeUtc)}.${
                    nowMs === null ? '' : ` ${countdown(daysUntil(opener.startTimeUtc, nowMs))}`
                  }`
                : 'Melbourne time'}
            </p>
          </div>
          <Link
            href="/fixture"
            className={cn(
              textLinkStyles,
              'inline-flex min-h-11 flex-none items-center gap-2 text-sm'
            )}
          >
            Full fixture
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        <ul className="mt-4 border-t border-border sm:columns-2 sm:gap-x-8 lg:columns-3">
          {round.matches.map((match) => {
            const score = scoreOf(match);
            const started =
              score !== null || (nowMs !== null && Date.parse(match.startTimeUtc) <= nowMs);
            const home = score?.homePoints ?? null;
            const away = score?.awayPoints ?? null;
            return (
              <li
                key={match.matchUid}
                className={cn(
                  'flex min-h-12 break-inside-avoid items-center justify-between gap-3 border-b border-border py-2',
                  !onPhones.has(match.matchUid) && 'max-sm:hidden'
                )}
              >
                <span className="inline-flex items-center gap-2">
                  <Side club={match.homeTeam} points={home} ahead={isAhead(home, away)} />
                  <span className="font-sans text-xs text-muted-foreground">v</span>
                  <Side club={match.awayTeam} points={away} ahead={isAhead(away, home)} />
                </span>
                <span className="text-right font-sans text-xs tabular-nums text-muted-foreground">
                  {started ? (
                    <MatchStatus
                      startTimeUtc={match.startTimeUtc}
                      score={score}
                      nowMs={nowMs}
                      brief
                    />
                  ) : round.timesSet ? (
                    shortStart(match.startTimeUtc)
                  ) : (
                    'Time not set'
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
