'use client';

import type { ReactElement } from 'react';

import {
  formatLongDay,
  formatMatchDayKey,
  TIPPING_TIME_ZONE,
} from '@/components/tipping/tippingFormat';
import {
  byPhase,
  matchPhase,
  venueLabel,
  type FixtureMatchView,
  type FixtureRoundView,
  type MatchScore,
} from '@/lib/aflFixtureView';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

import { ClubGuernsey } from './ClubGuernsey';
import { LiveBoard } from './LiveBoard';
import { isBehind, MatchStatus } from './matchStatus';
import { useLiveScores } from './useLiveScores';

/** Without the zone: the page says once that times are Melbourne's. */
const timeFormat = new Intl.DateTimeFormat('en-AU', {
  timeZone: TIPPING_TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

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
      <ClubGuernsey club={club} className="w-8 sm:w-9" />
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
}: {
  readonly match: FixtureMatchView;
  readonly score: MatchScore | null;
  readonly nowMs: number | null;
  readonly timesSet: boolean;
}): ReactElement {
  const home = score?.homePoints ?? null;
  const away = score?.awayPoints ?? null;
  const started = score !== null || (nowMs !== null && Date.parse(match.startTimeUtc) <= nowMs);
  const status = <MatchStatus startTimeUtc={match.startTimeUtc} score={score} nowMs={nowMs} />;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] items-center gap-y-1 py-3 min-[360px]:grid-cols-[minmax(0,1fr)_8.5rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_8.5rem_minmax(0,1fr)_12rem] lg:pl-48">
      <Club club={match.homeTeam} behind={isBehind(home, away)} mirrored />
      <span className="flex items-center justify-center gap-2 font-display tabular-nums text-foreground">
        {home !== null && away !== null ? (
          <>
            <Points points={home} behind={isBehind(home, away)} />
            <Points points={away} behind={isBehind(away, home)} />
          </>
        ) : (
          <span className="text-center text-base font-bold">
            {!timesSet ? 'v' : started ? status : timeFormat.format(new Date(match.startTimeUtc))}
          </span>
        )}
      </span>
      <Club club={match.awayTeam} behind={isBehind(away, home)} />
      <span className="col-span-3 text-center font-sans text-sm text-muted-foreground lg:col-span-1 lg:text-right">
        {home !== null && away !== null ? <>{status}, </> : null}
        {venueLabel(match.venue)}
      </span>
    </li>
  );
}

/** A round's matches: a scoreboard for each one being played, then the rest under their days. */
export function FixtureRoundList({ round }: { readonly round: FixtureRoundView }): ReactElement {
  const { nowMs, scoreOf } = useLiveScores(round.matches);
  const phaseOf = (match: FixtureMatchView) => matchPhase(match, scoreOf(match), nowMs);
  const playing: { match: FixtureMatchView; score: MatchScore }[] = [];
  const days = new Map<string, FixtureMatchView[]>();
  for (const match of round.matches) {
    const score = scoreOf(match);
    if (score && phaseOf(match) === 'playing') {
      playing.push({ match, score });
      continue;
    }
    const key = round.timesSet ? formatMatchDayKey(match.startTimeUtc) : 'unset';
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
          <ul className="space-y-4">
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
            {round.timesSet ? formatLongDay(startTimeUtc) : 'Days and times not set yet'}
          </h2>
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
