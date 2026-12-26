'use client';

import { useMemo, type ReactElement } from 'react';

import { ClubGuernsey } from '@/components/aflFixture/ClubGuernsey';
import { isBehind, MatchStatus } from '@/components/aflFixture/matchStatus';
import { useLiveScores } from '@/components/aflFixture/useLiveScores';
import { badgeStyles } from '@/components/ui/controlStyles';
import { venueLabel } from '@/lib/aflFixtureView';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { TippingRoundMatch } from '@/server/tipping/readModels';

import { formatBounce } from './tippingFormat';

function Side({
  club,
  points,
  opponentPoints,
}: {
  readonly club: string;
  readonly points: number | null;
  readonly opponentPoints: number | null;
}): ReactElement {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5',
        isBehind(points, opponentPoints) && 'font-medium text-muted-foreground'
      )}
    >
      <ClubGuernsey club={club} className="w-5" />
      <abbr title={club} className="no-underline">
        {getTeamAbbreviation(club)}
      </abbr>
      {points !== null ? <span className="tabular-nums">{points}</span> : null}
    </span>
  );
}

/** The hub's round: each match with your tip, and its score once it starts. */
export function HubRoundMatches({
  matches,
}: {
  readonly matches: readonly TippingRoundMatch[];
}): ReactElement {
  const scored = useMemo(
    () =>
      matches.map((match) => ({
        match,
        matchUid: match.matchUid,
        startTimeUtc: match.startTimeUtc,
        score:
          match.outcome === 'void'
            ? { state: 'abandoned' as const, homePoints: null, awayPoints: null, clock: null }
            : match.homePoints !== null && match.awayPoints !== null
              ? {
                  state: 'final' as const,
                  homePoints: match.homePoints,
                  awayPoints: match.awayPoints,
                  clock: null,
                }
              : null,
      })),
    [matches]
  );
  const { nowMs, scoreOf } = useLiveScores(scored);

  return (
    <ul className="mt-2 divide-y divide-border">
      {scored.map((row) => {
        const { match } = row;
        const score = scoreOf(row);
        const started =
          score !== null || (nowMs !== null && Date.parse(match.startTimeUtc) <= nowMs);
        return (
          <li
            key={match.matchUid}
            className="flex flex-wrap items-center justify-between gap-3 py-3.5"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-display text-sm font-bold text-foreground">
                <Side
                  club={match.homeTeam}
                  points={score?.homePoints ?? null}
                  opponentPoints={score?.awayPoints ?? null}
                />
                <span className="font-sans text-xs font-normal text-muted-foreground">v</span>
                <Side
                  club={match.awayTeam}
                  points={score?.awayPoints ?? null}
                  opponentPoints={score?.homePoints ?? null}
                />
                {match.isMarginMatch ? (
                  <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>Margin</span>
                ) : null}
              </div>
              <p className="font-sans text-xs text-muted-foreground">
                {started ? (
                  <MatchStatus startTimeUtc={match.startTimeUtc} score={score} nowMs={nowMs} />
                ) : (
                  formatBounce(match.startTimeUtc)
                )}
                {match.venue ? ` · ${venueLabel(match.venue)}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {match.myTip ? (
                <span className={badgeStyles({ tone: 'neutral', size: 'sm', caps: false })}>
                  Tip: {match.myTip.pickedClub}
                  {match.isMarginMatch && match.myTip.margin !== null
                    ? ` by ${match.myTip.margin}`
                    : ''}
                </span>
              ) : match.locked ? (
                <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>No tip</span>
              ) : (
                <span className={badgeStyles({ tone: 'warning', size: 'sm' })}>Not tipped</span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
