'use client';

import { Trophy, User } from 'lucide-react';
import Link from 'next/link';

import { TeamMark } from '@/components/scores/MatchupScore';
import { focusInset } from '@/components/ui/controlStyles';
import { ordinal } from '@/lib/formatters';
import { cn } from '@/lib/utils';

import { finalsBracketOf, type BracketMatch, type BracketSide } from './finalsBracket';
import { LiveTag } from './LiveTag';
import { PremierBanner } from './PremierBanner';
import {
  CHAMPION_NOTE,
  matchCentreHref,
  premierOf,
  seasonStarted,
  type StandingsData,
} from './standingsFormat';

/** The finals series week by week, from the ladder as it stands until the finals fixture is made. */
export function StandingsFinalsBracket({
  data,
  leagueId,
}: {
  data: StandingsData;
  leagueId: string;
}): React.JSX.Element {
  if (data.finalsTeams <= 0) {
    return (
      <p className="px-5 py-6 text-sm text-muted-foreground">
        This league does not use a finals series. The regular-season ladder winner takes the title.
      </p>
    );
  }

  const weeks = finalsBracketOf(data);
  const premier = premierOf(data);
  // In an eight-team series losers go on too, which these lines cannot show.
  const hasLines = weeks.every((week) => week.length === 1);
  const isProjected =
    seasonStarted(data) && !weeks.flat().some(({ matches }) => matches.some((m) => m.matchup));

  return (
    <div className="space-y-5 px-4 py-5 md:px-5">
      {isProjected ? <h3 className="heading-card text-foreground">Projected finals</h3> : null}
      {premier ? (
        <PremierBanner role="status" teamName={premier.teamName} note={premier.note} />
      ) : null}
      {data.champion?.outcome === 'GRAND_FINAL_DRAWN' ? (
        <p role="status" className="text-sm text-foreground">
          {CHAMPION_NOTE.GRAND_FINAL_DRAWN}
        </p>
      ) : null}

      <div className="flex flex-col gap-6 lg:flex-row lg:gap-10">
        {weeks.map((week, index) => (
          <div key={week[0]!.stage} className="flex min-w-0 flex-1 flex-col gap-6">
            {week.map(({ stage, matches }) => (
              <div key={stage} className="flex flex-1 flex-col gap-2">
                <h4 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  {stage === 'Grand Final' ? (
                    <Trophy aria-hidden="true" className="size-4 text-primary" />
                  ) : null}
                  {matches.length > 1 ? `${stage}s` : stage}
                </h4>
                <ul
                  aria-label={matches.length > 1 ? `${stage}s` : stage}
                  className="flex flex-1 flex-col"
                >
                  {matches.map((match, place) => (
                    <li
                      key={match.key}
                      className="relative flex flex-1 flex-col justify-center py-2"
                    >
                      <MatchCard
                        match={match}
                        viewerMemberId={data.viewerMemberId}
                        leagueId={leagueId}
                      />
                      {hasLines ? (
                        <Connector
                          from={matches.length}
                          to={weeks[index + 1]?.[0]?.matches.length ?? 0}
                          place={place}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const LINE = 'absolute left-full w-5 border-border max-lg:hidden';

/** The line from a game to the one its winner plays in. */
function Connector({
  from,
  to,
  place,
}: {
  from: number;
  to: number;
  place: number;
}): React.JSX.Element | null {
  if (to === 0) return null;
  if (from === to)
    return <span aria-hidden="true" className={cn(LINE, 'top-1/2 w-10 border-t-2')} />;
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          LINE,
          'h-1/2 border-r-2',
          place % 2 === 0 ? 'top-1/2 border-t-2' : 'bottom-1/2 border-b-2'
        )}
      />
      {place % 2 === 0 ? (
        <span
          aria-hidden="true"
          className="absolute left-[calc(100%+1.25rem)] top-full w-5 border-t-2 border-border max-lg:hidden"
        />
      ) : null}
    </>
  );
}

function MatchCard({
  match: { matchup, sides },
  viewerMemberId,
  leagueId,
}: {
  match: BracketMatch;
  viewerMemberId: string | null;
  leagueId: string;
}): React.JSX.Element {
  const isFinal = matchup?.status === 'FINAL';
  const className =
    'relative block overflow-hidden rounded-cut-float border border-border bg-card divide-y divide-border';
  const content = sides.map((side, index) => (
    <Side
      key={index}
      side={side}
      isYou={side.memberId !== null && side.memberId === viewerMemberId}
      isOut={isFinal && !side.isWinner && matchup.winnerMemberId !== null}
    />
  ));
  if (!matchup) return <div className={className}>{content}</div>;
  return (
    <Link
      href={matchCentreHref(leagueId, matchup.round, matchup.id)}
      className={cn(className, 'hover:border-foreground', focusInset)}
    >
      {matchup.status === 'LIVE' ? <LiveTag className="flex px-3 py-2" /> : null}
      {content}
    </Link>
  );
}

function Side({
  side: { teamName, team, seed, score, isWinner },
  isYou,
  isOut,
}: {
  side: BracketSide;
  isYou: boolean;
  isOut: boolean;
}): React.JSX.Element {
  const place = teamName ? (seed ?? team?.rank) : null;
  return (
    <span className={cn('flex min-h-12 items-center gap-3 px-3 text-sm', isYou && 'ground-sun')}>
      <span className="w-4 shrink-0 text-right tabular-nums text-muted-foreground">{place}</span>
      {teamName ? (
        <TeamMark
          teamName={teamName}
          logoUrl={team?.teamLogoUrl ?? null}
          logoFraming={team?.teamLogoFraming}
          size="list"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-cut bg-muted text-muted-foreground"
        >
          <User className="size-4" />
        </span>
      )}
      <span
        className={cn(
          'min-w-0 flex-1 leading-tight wrap-anywhere',
          teamName && !isOut ? 'font-semibold text-foreground' : 'text-muted-foreground'
        )}
      >
        {teamName ?? (seed ? ordinal(seed) : 'TBC')}
        {isYou ? <span className="sr-only"> (your team)</span> : null}
      </span>
      {score !== null ? (
        <span
          className={cn(
            'font-display text-xl font-extrabold tabular-nums',
            isOut ? 'text-muted-foreground' : 'text-foreground'
          )}
        >
          {score}
          {isWinner ? <span className="sr-only"> (won)</span> : null}
        </span>
      ) : null}
    </span>
  );
}
