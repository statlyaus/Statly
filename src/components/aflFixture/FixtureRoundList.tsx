'use client';

import type { ReactElement } from 'react';

import {
  formatMatchDayHeading,
  formatMatchDayKey,
  formatMatchTime,
} from '@/components/tipping/tippingFormat';
import { clubSquareBackground } from '@/lib/clubGuernseys';
import { cn } from '@/lib/utils';
import type { FixtureMatchView, FixtureRoundView, MatchScore } from '@/lib/aflFixtureView';

import { isAhead, MatchStatus } from './matchStatus';
import { useLiveScores } from './useLiveScores';

function ClubLine({
  club,
  points,
  ahead,
}: {
  readonly club: string;
  readonly points: number | null;
  readonly ahead: boolean;
}): ReactElement {
  return (
    <span className="flex min-w-0 items-center justify-between gap-3 font-display text-base font-bold text-foreground">
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          data-club-square=""
          className="size-[13px] flex-none border border-foreground"
          style={{ background: clubSquareBackground(club) }}
        />
        <span className="truncate">{club}</span>
      </span>
      {points !== null ? (
        <span className={cn('tabular-nums', ahead ? 'font-black' : 'font-medium')}>{points}</span>
      ) : null}
    </span>
  );
}

function MatchRow({
  match,
  score,
  nowMs,
  timesSet,
}: {
  readonly match: FixtureMatchView;
  readonly score: MatchScore | null;
  readonly nowMs: number | null;
  readonly timesSet: boolean;
}): ReactElement {
  const started = score !== null || (nowMs !== null && Date.parse(match.startTimeUtc) <= nowMs);
  return (
    <li className="grid gap-x-6 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)] md:items-center">
      <ClubLine
        club={match.homeTeam}
        points={score?.homePoints ?? null}
        ahead={isAhead(score?.homePoints ?? null, score?.awayPoints ?? null)}
      />
      <span className="sr-only">v</span>
      <ClubLine
        club={match.awayTeam}
        points={score?.awayPoints ?? null}
        ahead={isAhead(score?.awayPoints ?? null, score?.homePoints ?? null)}
      />
      <span className="flex flex-wrap items-center gap-x-2 font-sans text-sm text-muted-foreground md:justify-end">
        {timesSet ? (
          <>
            {started ? (
              <MatchStatus startTimeUtc={match.startTimeUtc} score={score} nowMs={nowMs} />
            ) : (
              <span className="tabular-nums text-foreground">
                {formatMatchTime(match.startTimeUtc)}
              </span>
            )}
            <span aria-hidden="true">·</span>
          </>
        ) : null}
        <span>{match.venue}</span>
      </span>
    </li>
  );
}

/** A round's matches under their days, with scores that update while a match is played. */
export function FixtureRoundList({ round }: { readonly round: FixtureRoundView }): ReactElement {
  const { nowMs, scoreOf } = useLiveScores(round.matches);
  const days = new Map<string, FixtureMatchView[]>();
  for (const match of round.matches) {
    const key = round.timesSet ? formatMatchDayKey(match.startTimeUtc) : 'unset';
    days.set(key, [...(days.get(key) ?? []), match]);
  }

  return (
    <div className="space-y-8">
      {[...days].map(([key, matches]) => (
        <section key={key} aria-labelledby={`fixture-day-${key}`}>
          <h3
            id={`fixture-day-${key}`}
            className="border-b border-border pb-2 font-display text-sm font-extrabold text-foreground"
          >
            {round.timesSet
              ? formatMatchDayHeading(matches[0].startTimeUtc)
              : 'Days and times not set yet'}
          </h3>
          <ul className="divide-y divide-border">
            {matches.map((match) => (
              <MatchRow
                key={match.matchUid}
                match={match}
                score={scoreOf(match)}
                nowMs={nowMs}
                timesSet={round.timesSet}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
