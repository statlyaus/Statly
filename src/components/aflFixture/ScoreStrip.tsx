'use client';

import Link from 'next/link';
import { useMemo, type ReactElement } from 'react';
import { ArrowRight } from 'lucide-react';

import { focusInset } from '@/components/ui/controlStyles';
import { roundLabel } from '@/components/tipping/tippingFormat';
import {
  byPhase,
  MATCH_OVER_AFTER_MS,
  matchPhase,
  withoutPoints,
  type FixtureMatchView,
  type MatchScore,
} from '@/lib/aflFixtureView';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { UpcomingFixture } from '@/server/aflFixture/loadFixture';

import { ClubGuernsey } from './ClubGuernsey';
import { matchHref } from './fixtureLinks';
import { useFixturePreferences } from './fixturePreferences';
import { daysUntil, shortDay, useVisitorZone, weekdayTime, zoneLabel } from './fixtureTime';
import { isBehind, MatchStatus } from './matchStatus';
import { useLiveScores } from './useLiveScores';

const DAY_MS = 24 * 3_600_000;
/** Within this long of its start, a weekday and a time say when a match is. */
const THIS_WEEK_MS = 6 * DAY_MS;

/** "Wed 17 Mar" from afar, and "Wed 7:30 pm" in the week of the match. */
function shortStart(iso: string, nowMs: number | null, zone: string): string {
  const soon = nowMs !== null && Date.parse(iso) - nowMs < THIS_WEEK_MS;
  return soon ? weekdayTime(iso, zone) : shortDay(iso, zone);
}

function countdown(days: number): string {
  if (days <= 0) return 'Starts today';
  return days === 1 ? 'Starts tomorrow' : `${days} days to go`;
}

function Side({
  club,
  points,
  behind,
  concealed,
}: {
  readonly club: string;
  readonly points: number | null;
  readonly behind: boolean;
  readonly concealed: boolean;
}): ReactElement {
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 font-display text-sm',
        behind ? 'font-medium text-muted-foreground' : 'font-bold text-foreground'
      )}
    >
      <ClubGuernsey club={club} className="w-5" />
      <abbr title={club} className="no-underline">
        {getTeamAbbreviation(club)}
      </abbr>
      {points !== null ? (
        <span className={cn('ml-auto pl-2 tabular-nums', concealed && 'invisible')}>{points}</span>
      ) : null}
    </span>
  );
}

function Cell({
  match,
  score,
  nowMs,
  timesSet,
  zone,
  yours,
  concealed,
}: {
  readonly match: FixtureMatchView;
  readonly score: MatchScore | null;
  readonly nowMs: number | null;
  readonly timesSet: boolean;
  readonly zone: string;
  /** The visitor's club plays in it. */
  readonly yours: boolean;
  /** Until it is known whether the visitor wants scores. */
  readonly concealed: boolean;
}): ReactElement {
  const home = score?.homePoints ?? null;
  const away = score?.awayPoints ?? null;
  const started = score !== null || (nowMs !== null && Date.parse(match.startTimeUtc) <= nowMs);
  return (
    <li className="min-w-28 flex-1 border-l border-border">
      <Link
        href={matchHref(match.matchUid)}
        className={cn(
          'block h-full space-y-1 py-2.5 pr-3 hover:bg-muted',
          yours ? 'border-l-[6px] border-warning pl-2' : 'pl-3',
          focusInset
        )}
      >
        <span className="block whitespace-nowrap font-sans text-xs tabular-nums text-muted-foreground">
          {score?.state === 'live' ? (
            <span
              data-status="live"
              className="inline-flex items-center gap-1.5 font-bold text-status-live"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-status-live" />
              <span className={score.clock ? 'sr-only' : undefined}>Live</span>
              {score.clock}
            </span>
          ) : started ? (
            <MatchStatus startTimeUtc={match.startTimeUtc} score={score} nowMs={nowMs} brief />
          ) : timesSet ? (
            shortStart(match.startTimeUtc, nowMs, zone)
          ) : (
            'Time not set'
          )}
        </span>
        <Side
          club={match.homeTeam}
          points={home}
          behind={!concealed && isBehind(home, away)}
          concealed={concealed}
        />
        <Side
          club={match.awayTeam}
          points={away}
          behind={!concealed && isBehind(away, home)}
          concealed={concealed}
        />
      </Link>
    </li>
  );
}

/**
 * The round in play or coming up, across the top of Statly home. The page is cached, so the visitor's
 * own clock picks the round: the server sends the next one too.
 */
export function ScoreStrip({ fixture }: { readonly fixture: UpcomingFixture }): ReactElement {
  const [first, second] = fixture.rounds;
  const matches = useMemo(() => fixture.rounds.flatMap((round) => round.matches), [fixture]);
  const { nowMs, scoreOf: knownScore } = useLiveScores(matches);
  const { ready, club, hideScores } = useFixturePreferences();
  const zone = useVisitorZone();
  const scoreOf = (match: FixtureMatchView) =>
    hideScores ? withoutPoints(knownScore(match)) : knownScore(match);
  const isYours = (match: FixtureMatchView) => match.homeTeam === club || match.awayTeam === club;
  const firstOver =
    nowMs !== null &&
    first.matches.every((match) => Date.parse(match.startTimeUtc) + MATCH_OVER_AFTER_MS <= nowMs);
  const round = firstOver && second ? second : first;
  const opener = first.matches[0];
  // Clock times show in the week of a match, and need their zone.
  const showsTimes =
    nowMs !== null && Date.parse(round.matches[0].startTimeUtc) - nowMs < THIS_WEEK_MS;
  const inOrder = byPhase(round.matches, (match) => matchPhase(match, scoreOf(match), nowMs));
  // The visitor's club leads whatever else is on.
  const ordered = [...inOrder.filter(isYours), ...inOrder.filter((match) => !isYours(match))];
  const beforeSeason =
    fixture.preseason && nowMs !== null && nowMs < Date.parse(opener.startTimeUtc);

  return (
    <section
      aria-label="AFL fixture and scores"
      className="ground-white border-b border-foreground bg-background"
    >
      <div className="mx-auto flex max-w-[90rem]">
        <Link
          href={`/fixture?round=${round.round}`}
          className={cn(
            'flex w-32 flex-none flex-col justify-center gap-1 px-4 hover:bg-muted',
            focusInset
          )}
        >
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-display text-sm font-extrabold text-foreground">
            Full fixture
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </span>
          {beforeSeason ? (
            <span className="font-sans text-xs text-muted-foreground">
              {countdown(daysUntil(opener.startTimeUtc, nowMs, zone))}
            </span>
          ) : null}
          {showsTimes ? (
            <span className="font-sans text-xs text-muted-foreground">{zoneLabel(zone)}</span>
          ) : null}
        </Link>
        <div
          role="region"
          aria-label={`${roundLabel(round.round)} matches`}
          // Scrolls sideways where the round does not fit, so the keyboard must be able to reach it.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- as above
          tabIndex={0}
          className={cn('min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]', focusInset)}
        >
          <ul className="flex">
            {ordered.map((match) => (
              <Cell
                key={match.matchUid}
                match={match}
                score={scoreOf(match)}
                nowMs={nowMs}
                timesSet={round.timesSet}
                zone={zone}
                yours={isYours(match)}
                concealed={!ready}
              />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
