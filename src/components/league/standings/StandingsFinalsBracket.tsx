'use client';

import Link from 'next/link';

import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { finalsBracketOf, type BracketMatch, type BracketSide } from './finalsBracket';
import { LiveTag } from './LiveTag';
import {
  CHAMPION_NOTE,
  formatRecord,
  matchCentreHref,
  seasonStarted,
  type StandingsData,
} from './standingsFormat';

/** How big a game is drawn: four weeks side by side need smaller names than two. */
type Size = 'final' | 'standard' | 'compact';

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
  // In an eight-team series losers go on too, which these lines cannot show.
  const hasLines = weeks.every((week) => week.length === 1);
  const showRecord = seasonStarted(data);
  const note = grandFinalNote(data);

  return (
    <div className="px-6 pb-8 pt-5 max-md:px-3 max-md:pb-5">
      <div
        className={cn(
          'flex flex-col gap-6',
          hasLines ? 'lg:flex-row lg:gap-18' : 'xl:flex-row xl:gap-6'
        )}
      >
        {weeks.map((week, index) => (
          <div key={week[0]!.stage} className="flex min-w-0 flex-1 flex-col gap-6">
            {week.map(({ stage, round, matches }) => {
              const title = matches.length > 1 ? `${stage}s` : stage;
              return (
                <div key={stage} className="flex flex-1 flex-col">
                  <div className="mb-1 flex flex-wrap items-baseline gap-x-2.5">
                    <h3 className="heading-card text-foreground">{title}</h3>
                    {round === null ? null : (
                      <span className="text-sm text-muted-foreground">Round {round}</span>
                    )}
                    {matches.some(({ matchup }) => matchup?.status === 'LIVE') ? <LiveTag /> : null}
                  </div>
                  <ul aria-label={title} className="flex flex-1 flex-col">
                    {matches.map((match, place) => (
                      <li
                        key={match.key}
                        className="relative flex flex-1 flex-col justify-center py-3 max-md:py-1.5"
                      >
                        <MatchTile
                          match={match}
                          size={
                            weeks.length > 2
                              ? 'compact'
                              : stage === 'Grand Final'
                                ? 'final'
                                : 'standard'
                          }
                          showRecord={showRecord}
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
              );
            })}
          </div>
        ))}
      </div>
      {note ? (
        <p role="status" className="mt-4 text-sm text-foreground">
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** Why the premier is who they are, when the Grand Final score does not show it. */
function grandFinalNote({ champion }: StandingsData): string | null {
  switch (champion?.outcome) {
    case 'HIGHER_SEED':
    case 'GRAND_FINAL_FORFEITED':
    case 'GRAND_FINAL_DRAWN':
      return CHAMPION_NOTE[champion.outcome];
    default:
      return null;
  }
}

const LINE = 'absolute border-foreground max-lg:hidden';

/** The line from a game to the one its winner plays in, across the gap between two weeks. */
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
    return (
      <span aria-hidden="true" className={cn(LINE, 'left-full top-1/2 w-18 -mt-px border-t-2')} />
    );
  const isUpper = place % 2 === 0;
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          LINE,
          'left-full h-1/2 w-9 border-r-2',
          isUpper ? 'top-1/2 -mt-px border-t-2' : 'bottom-1/2 -mb-px border-b-2'
        )}
      />
      {isUpper ? (
        <span
          aria-hidden="true"
          className={cn(LINE, 'left-[calc(100%+2.125rem)] top-full -mt-px w-9.5 border-t-2')}
        />
      ) : null}
    </>
  );
}

function MatchTile({
  match: { matchup, sides },
  size,
  showRecord,
  viewerMemberId,
  leagueId,
}: {
  match: BracketMatch;
  size: Size;
  showRecord: boolean;
  viewerMemberId: string | null;
  leagueId: string;
}): React.JSX.Element {
  const isFinal = matchup?.status === 'FINAL';
  const className =
    'block divide-y-2 divide-card overflow-hidden rounded-cut-float bg-muted text-foreground';
  const content = sides.map((side, index) => {
    const other = sides[1 - index]!;
    return (
      <Side
        key={index}
        side={side}
        size={size}
        showRecord={showRecord}
        isYou={side.memberId !== null && side.memberId === viewerMemberId}
        hasWon={isFinal && side.isWinner}
        isBehind={
          (isFinal && other.isWinner) ||
          (!side.isWinner &&
            side.score !== null &&
            other.score !== null &&
            side.score < other.score)
        }
      />
    );
  });
  if (!matchup) return <div className={className}>{content}</div>;
  return (
    <Link
      href={matchCentreHref(leagueId, matchup.round, matchup.id)}
      className={cn(className, 'hover:underline', focusInset)}
    >
      {content}
    </Link>
  );
}

const SIZES: Record<Size, { row: string; name: string; score: string }> = {
  final: {
    row: 'min-h-28 max-md:min-h-20 md:px-6',
    name: 'text-[1.75rem] max-md:text-[1.375rem]',
    score: 'text-[3.5rem] max-md:text-[2.5rem]',
  },
  standard: {
    row: 'min-h-19 max-md:min-h-16',
    name: 'text-[1.375rem] max-md:text-lg',
    score: 'text-4xl max-md:text-[2rem]',
  },
  compact: { row: 'min-h-16', name: 'text-lg', score: 'text-[2rem]' },
};

function Side({
  side: { teamName, openTo, team, seed, score },
  size,
  showRecord,
  isYou,
  hasWon,
  isBehind,
}: {
  side: BracketSide;
  size: Size;
  showRecord: boolean;
  isYou: boolean;
  hasWon: boolean;
  isBehind: boolean;
}): React.JSX.Element {
  const styles = SIZES[size];
  const row = cn('flex items-center px-4 py-2', styles.row);
  if (!teamName) {
    return <span className={cn(row, 'text-base font-medium text-muted-foreground')}>{openTo}</span>;
  }
  return (
    <span className={cn(row, hasWon && 'bg-secondary')}>
      <span className="w-7 shrink-0 text-[0.9375rem] font-semibold tabular-nums text-muted-foreground">
        {seed ?? team?.rank}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block font-display leading-tight tracking-[-0.02em] wrap-anywhere',
            styles.name,
            isBehind ? 'font-medium' : 'font-bold'
          )}
        >
          {teamName}
          {isYou ? <span className="sr-only"> (your team)</span> : null}
        </span>
        {showRecord && team ? (
          <span className="mt-0.5 block text-sm tabular-nums text-muted-foreground">
            {formatRecord(team.wins, team.losses, team.draws)}
          </span>
        ) : null}
      </span>
      {score !== null ? (
        <span
          className={cn(
            'ml-4 font-display leading-none tracking-[-0.03em] tabular-nums',
            styles.score,
            isBehind ? 'font-medium text-muted-foreground' : 'font-extrabold'
          )}
        >
          {score}
          {hasWon ? <span className="sr-only"> (won)</span> : null}
        </span>
      ) : null}
    </span>
  );
}
