'use client';

import Link from 'next/link';
import type { ReactElement } from 'react';

import { focusInset } from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';
import {
  byPhase,
  matchPhase,
  venueLabel,
  withoutPoints,
  type FixtureMatchView,
  type FixtureRoundView,
  type MatchScore,
} from '@/lib/aflFixtureView';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

import { SketchJumper } from '@/components/ui/SketchJumper';
import { matchHref } from './fixtureLinks';
import { useFixturePreferences } from './fixturePreferences';
import { clockTime, dayKey, longDay, useVisitorZone } from './fixtureTime';
import { LiveBoard } from './LiveBoard';
import { isBehind, MatchStatus } from './matchStatus';
import { useLiveScores } from './useLiveScores';

function Club({
  club,
  behind,
  mirrored = false,
}: {
  readonly club: string;
  readonly behind: boolean;
  readonly mirrored?: boolean;
}): ReactElement {
  return (
    <span
      className={cn(
        'flex min-w-0 items-center gap-2 font-display text-lg sm:gap-3',
        mirrored && 'flex-row-reverse text-right',
        behind ? 'font-medium text-muted-foreground' : 'font-bold text-foreground'
      )}
    >
      <SketchJumper club={club} className="w-8 sm:w-9" />
      <span className="leading-tight max-sm:sr-only">{club}</span>
      <span aria-hidden="true" className="sm:hidden">
        {getTeamAbbreviation(club)}
      </span>
    </span>
  );
}

function Points({ points, behind }: { readonly points: number; readonly behind: boolean }) {
  return (
    <span
      className={cn(
        'min-w-11 text-center text-2xl min-[360px]:min-w-13 min-[360px]:text-[1.75rem] leading-none tracking-tight',
        behind ? 'font-medium text-muted-foreground' : 'font-extrabold'
      )}
    >
      {points}
    </span>
  );
}

function MatchRow({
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
  const status = <MatchStatus startTimeUtc={match.startTimeUtc} score={score} nowMs={nowMs} />;
  return (
    <li>
      <Link
        href={matchHref(match.matchUid)}
        className={cn(
          'relative grid grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] items-center gap-y-1 py-3 pr-[6px] hover:bg-muted min-[360px]:grid-cols-[minmax(0,1fr)_8.5rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_8.5rem_minmax(0,1fr)_12rem] lg:pr-8',
          yours ? 'border-l-[6px] border-warning lg:pl-48' : 'pl-[6px] lg:pl-[12.375rem]',
          focusInset
        )}
      >
        <Club club={match.homeTeam} behind={!concealed && isBehind(home, away)} mirrored />
        <span
          className={cn(
            'flex items-center justify-center gap-2 font-display tabular-nums text-foreground',
            concealed && home !== null && 'invisible'
          )}
        >
          {home !== null && away !== null ? (
            <>
              <Points points={home} behind={isBehind(home, away)} />
              <Points points={away} behind={isBehind(away, home)} />
            </>
          ) : (
            <span className="text-center text-base font-bold">
              {!timesSet ? 'v' : started ? status : clockTime(match.startTimeUtc, zone)}
            </span>
          )}
        </span>
        <Club club={match.awayTeam} behind={!concealed && isBehind(away, home)} />
        <span className="col-span-3 text-center font-sans text-sm text-muted-foreground lg:col-span-1 lg:text-right">
          {home !== null && away !== null ? <>{status}, </> : null}
          {venueLabel(match.venue)}
        </span>
        <RowChevron className="absolute bottom-3.5 right-1 lg:bottom-auto" />
      </Link>
    </li>
  );
}

/** A round's matches: a scoreboard for each one being played, then the rest under their days. */
export function FixtureRoundList({ round }: { readonly round: FixtureRoundView }): ReactElement {
  const { nowMs, scoreOf: knownScore } = useLiveScores(round.matches);
  const { ready, club, hideScores } = useFixturePreferences();
  const zone = useVisitorZone();
  const scoreOf = (match: FixtureMatchView) =>
    hideScores ? withoutPoints(knownScore(match)) : knownScore(match);
  const phaseOf = (match: FixtureMatchView) => matchPhase(match, scoreOf(match), nowMs);
  const playing: { match: FixtureMatchView; score: MatchScore }[] = [];
  const days = new Map<string, FixtureMatchView[]>();
  for (const match of round.matches) {
    const score = scoreOf(match);
    if (score && phaseOf(match) === 'playing') {
      playing.push({ match, score });
      continue;
    }
    const key = round.timesSet ? dayKey(match.startTimeUtc, zone) : 'unset';
    days.set(key, [...(days.get(key) ?? []), match]);
  }
  // Mid-round, days still to finish come first. A round that is over reads in the order it was played.
  const groups = [...days].map(([key, matches]) => ({
    key,
    matches,
    startTimeUtc: matches[0].startTimeUtc,
    over: matches.every((match) => phaseOf(match) === 'over'),
  }));
  const roundOver = playing.length === 0 && groups.every((group) => group.over);
  const ordered = roundOver
    ? groups
    : byPhase(groups, (group) => (group.over ? 'over' : 'to-come'));

  return (
    <div className="space-y-8">
      {playing.length > 0 ? (
        <section aria-label="Being played now">
          <ul className={cn('space-y-4', !ready && 'invisible')}>
            {playing.map(({ match, score }) => (
              <LiveBoard key={match.matchUid} match={match} score={score} />
            ))}
          </ul>
        </section>
      ) : null}
      {ordered.map(({ key, matches, startTimeUtc }) => (
        <section key={key} aria-labelledby={`fixture-day-${key}`}>
          <h2
            id={`fixture-day-${key}`}
            className="heading-card border-b border-border pb-2 text-foreground"
          >
            {round.timesSet ? longDay(startTimeUtc, zone) : 'Days and times not set yet'}
          </h2>
          <ul className="divide-y divide-border">
            {matches.map((match) => (
              <MatchRow
                key={match.matchUid}
                match={match}
                score={scoreOf(match)}
                nowMs={nowMs}
                timesSet={round.timesSet}
                zone={zone}
                yours={club === match.homeTeam || club === match.awayTeam}
                concealed={!ready}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
