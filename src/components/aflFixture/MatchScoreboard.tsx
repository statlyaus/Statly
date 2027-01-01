'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { CalendarPlus } from 'lucide-react';

import { badgeStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { ShareButton } from '@/components/ui/ShareButton';
import {
  matchPhase,
  venueLabel,
  withoutPoints,
  type FixtureMatchView,
  type MatchScore,
} from '@/lib/aflFixtureView';
import { scoreWorm, type ScoreTimeline } from '@/lib/aflScoreTimeline';
import { STATLY_TIPPING_ORIGIN } from '@/lib/statlyOrigins';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

import { SketchJumper } from '@/components/ui/SketchJumper';
import { clubFixtureHref, matchHref } from './fixtureLinks';
import { useFixturePreferences } from './fixturePreferences';
import { clockTime, longDay, matchCountdown, useVisitorZone, zoneLabel } from './fixtureTime';
import { isBehind, MatchStatus } from './matchStatus';
import { QuarterScores, ScoreWorm } from './ScoreWorm';
import { useLiveScores } from './useLiveScores';
import { useScoreTimeline } from './useScoreTimeline';

/** Keeps the live score in the browser tab, so it can be followed from another one. */
function useScoreInTab(match: FixtureMatchView, score: MatchScore | null): void {
  const live = score?.state === 'live' && score.homePoints !== null;
  const line = live
    ? `${getTeamAbbreviation(match.homeTeam)} ${score.homePoints}–${score.awayPoints} ${getTeamAbbreviation(match.awayTeam)}${score.clock ? `, ${score.clock}` : ''}`
    : null;
  useEffect(() => {
    if (line === null) return;
    let pageTitle = document.title;
    // Next.js can write the page's own title after this runs: on load, and for the next page before
    // this one is gone. Keep the latest, to hand the tab back with it.
    const show = () => {
      if (document.title === line) return;
      pageTitle = document.title;
      document.title = line;
    };
    show();
    const observer = new MutationObserver(show);
    observer.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      if (document.title === line) document.title = pageTitle;
    };
  }, [line]);
}

function Club({ club }: { readonly club: string }): ReactElement {
  return (
    <Link
      href={clubFixtureHref(club)}
      className={cn(
        'flex min-w-0 flex-col items-center gap-3 text-center font-display text-sm font-bold leading-tight hover:underline sm:text-2xl',
        focusOutline
      )}
    >
      <SketchJumper
        club={club}
        className="w-16 [filter:drop-shadow(0_0_1px_var(--foreground))] sm:w-28"
      />
      {club}
    </Link>
  );
}

function Points({
  points,
  goals,
  behind,
}: {
  readonly points: number;
  readonly goals: number | null;
  readonly behind: boolean;
}): ReactElement {
  return (
    <span className={cn('text-center', behind && 'text-muted-foreground')}>
      <span className="block text-[min(2.625rem,calc(18vw-2rem))] font-extrabold leading-none tracking-tight sm:text-[4rem] lg:text-[5.5rem]">
        {points}
      </span>
      {goals !== null ? (
        <span className="mt-1 block text-sm text-muted-foreground sm:text-lg">
          <span className="sr-only">, goals and behinds </span>
          {goals}.{points - goals * 6}
        </span>
      ) : null}
    </span>
  );
}

/** One match: its scoreboard, what to do about it, and the stats that would give the result away. */
export function MatchScoreboard({
  match,
  round,
  timesSet,
  timeline: loadedTimeline,
  afterMatch,
}: {
  readonly match: FixtureMatchView;
  readonly round: number;
  readonly timesSet: boolean;
  readonly timeline: ScoreTimeline;
  /** Held back with the score. */
  readonly afterMatch: ReactNode;
}): ReactElement {
  const matches = useMemo(() => [match], [match]);
  const { nowMs, scoreOf } = useLiveScores(matches);
  const { ready, hideScores } = useFixturePreferences();
  const [revealed, setRevealed] = useState(false);
  const zone = useVisitorZone();
  const known = scoreOf(match);
  const hidden = hideScores && !revealed;
  const score = hidden ? withoutPoints(known) : known;
  useScoreInTab(match, ready ? score : null);
  const slug = matchHref(match.matchUid).split('/').at(-1)!;
  const worm = scoreWorm(useScoreTimeline(slug, loadedTimeline, match.score, known), score);

  const home = score?.homePoints ?? null;
  const away = score?.awayPoints ?? null;
  const scored = home !== null && away !== null;
  const started =
    known !== null || (nowMs !== null && timesSet && Date.parse(match.startTimeUtc) <= nowMs);
  const toCome = matchPhase(match, known, nowMs) === 'to-come' && !started;
  const countdown =
    nowMs !== null && timesSet ? matchCountdown(match.startTimeUtc, nowMs, zone) : null;
  const status = <MatchStatus startTimeUtc={match.startTimeUtc} score={score} nowMs={nowMs} />;

  return (
    <>
      <section
        aria-label="Score"
        className="ground-ink bg-background px-3 py-6 text-foreground sm:px-8 sm:py-10"
      >
        <div
          className={cn(
            'grid items-center font-display tabular-nums',
            scored
              ? 'grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)_4.75rem] sm:grid-cols-[minmax(0,1fr)_8rem_8rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_12rem_12rem_minmax(0,1fr)]'
              : 'grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_16rem_minmax(0,1fr)]',
            !ready && known && 'invisible'
          )}
        >
          <Club club={match.homeTeam} />
          {scored ? (
            <>
              <Points
                points={home}
                goals={score?.goals?.home ?? null}
                behind={isBehind(home, away)}
              />
              <Points
                points={away}
                goals={score?.goals?.away ?? null}
                behind={isBehind(away, home)}
              />
            </>
          ) : (
            <span className="space-y-2 text-center">
              <span className="block text-2xl font-extrabold leading-none sm:text-5xl">
                {timesSet && toCome ? clockTime(match.startTimeUtc, zone) : 'v'}
              </span>
              {countdown ? (
                <span className="block text-sm font-medium text-muted-foreground sm:text-lg">
                  {countdown}
                </span>
              ) : null}
            </span>
          )}
          <Club club={match.awayTeam} />
        </div>
        <p className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center font-sans text-sm text-muted-foreground">
          {started ? <span className="font-semibold text-foreground">{status}</span> : null}
          {known === null && !timesSet ? (
            <span className={badgeStyles({ caps: false })}>Day and time not set yet</span>
          ) : (
            <span>
              {longDay(match.startTimeUtc, zone)} {match.startTimeUtc.slice(0, 4)}
              {toCome ? `, ${zoneLabel(zone)}` : ''}
            </span>
          )}
          <span>{venueLabel(match.venue)}</span>
        </p>
      </section>
      <div className="flex flex-wrap gap-3">
        {hidden && known && known.homePoints !== null ? (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className={buttonStyles({ variant: 'primary' })}
          >
            Show score
          </button>
        ) : null}
        {toCome ? (
          <a
            href={`${STATLY_TIPPING_ORIGIN}/tipping/play?round=${round}`}
            className={buttonStyles({ variant: 'primary' })}
          >
            Tip this match
          </a>
        ) : null}
        {toCome && timesSet ? (
          <a
            href={`${matchHref(match.matchUid)}/calendar.ics`}
            className={buttonStyles({ variant: 'outline' })}
          >
            <CalendarPlus aria-hidden="true" className="size-4" />
            Add to calendar
          </a>
        ) : null}
        <ShareButton
          title={`${match.homeTeam} v ${match.awayTeam}`}
          url={matchHref(match.matchUid)}
        />
      </div>
      {hidden && ready ? null : (
        <div className={cn('space-y-10', !ready && 'invisible')}>
          {worm ? (
            <section aria-labelledby="score-worm" className="space-y-4 pt-4">
              <h2 id="score-worm" className="heading-section">
                Score worm
              </h2>
              <div className="grid items-start gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <ScoreWorm home={match.homeTeam} away={match.awayTeam} worm={worm} />
                <QuarterScores home={match.homeTeam} away={match.awayTeam} worm={worm} />
              </div>
            </section>
          ) : null}
          {afterMatch}
        </div>
      )}
    </>
  );
}
