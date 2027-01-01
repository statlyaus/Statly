'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

import { buttonStyles, focusInset } from '@/components/ui/controlStyles';
import { ordinal } from '@/lib/formatters';
import { cn } from '@/lib/utils';

import type { IdleTeam, RoundFixture } from './roundFixtures';
import { StandingsResultCategories } from './StandingsResultCategories';
import { formatRecord, type StandingsTeam } from './standingsFormat';
import { useMatchupCategories } from './useMatchupCategories';

// The teams meet at the middle of the card, so the scores line up down the list.
const ROW =
  'grid min-h-22 w-full grid-cols-[minmax(0,1fr)_12.5rem_minmax(0,1fr)_1.5rem] items-center px-6 py-3 max-md:grid-cols-[minmax(0,1fr)_6.5rem_minmax(0,1fr)] max-md:px-2';

/** One matchup of a round. Once it has started, picking it opens its categories. */
export function StandingsResultRow({
  fixture,
  leagueId,
  currentUserId,
  showRecord,
  opensFirst,
  scoresVersion,
}: {
  fixture: RoundFixture;
  leagueId: string;
  currentUserId?: string;
  /** Places and records mean nothing until a round has been played. */
  showRecord: boolean;
  /** Open when the round is first shown. */
  opensFirst: boolean;
  /** Changes with every new set of live scores. */
  scoresVersion: unknown;
}): React.JSX.Element {
  const { team, opponent, game } = fixture;
  const isScored = game.status !== 'SCHEDULED';
  const [isOpen, setIsOpen] = useState(opensFirst);
  const panelId = useId();
  const canOpen = isScored && game.matchupId !== undefined;
  const isShown = canOpen && isOpen;
  const { matchup, failed, retry } = useMatchupCategories({
    leagueId,
    round: game.round,
    matchupId: game.matchupId,
    currentUserId,
    isOpen: isShown,
    version: game.status === 'LIVE' ? scoresVersion : game.status,
  });
  const teams = (
    <>
      <TeamSide
        team={team}
        showRecord={showRecord}
        isBehind={isScored && game.categoriesFor < game.categoriesAgainst}
        className="md:text-right"
      />
      <span className="grid grid-cols-[1fr_2rem_1fr] items-center text-center max-md:grid-cols-[1fr_1.25rem_1fr]">
        {isScored ? (
          <span className="contents font-display text-4xl font-extrabold leading-none tracking-[-0.03em] tabular-nums max-md:text-[2rem]">
            <Won value={game.categoriesFor} other={game.categoriesAgainst} />
            <Versus />
            <Won value={game.categoriesAgainst} other={game.categoriesFor} />
          </span>
        ) : (
          <span className="col-start-2">
            <Versus />
          </span>
        )}
      </span>
      <TeamSide
        team={opponent}
        showRecord={showRecord}
        isBehind={isScored && game.categoriesAgainst < game.categoriesFor}
      />
    </>
  );

  return (
    <li className="border-b border-border last:border-b-0">
      {canOpen ? (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen((open) => !open)}
          className={cn(ROW, 'cursor-pointer text-left hover:bg-muted/50', focusInset)}
        >
          {teams}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-5 max-md:col-start-2 max-md:size-4 max-md:justify-self-center',
              isOpen && 'rotate-180'
            )}
          />
        </button>
      ) : (
        <div className={ROW}>{teams}</div>
      )}
      <div id={panelId} hidden={!isShown}>
        {matchup ? (
          <StandingsResultCategories fixture={fixture} matchup={matchup} />
        ) : failed ? (
          <div role="alert" className="px-6 pb-6 pt-2 text-sm max-md:px-3">
            <p>Categories did not load. Try again in a few minutes.</p>
            <button type="button" onClick={retry} className={buttonStyles({ className: 'mt-2' })}>
              Try again
            </button>
          </div>
        ) : isShown ? (
          // As tall as the nine default categories, so the list below does not jump when they arrive.
          <p
            role="status"
            className="h-[10.75rem] px-6 pt-2 text-sm text-muted-foreground max-md:h-[28rem] max-md:px-3"
          >
            Loading categories…
          </p>
        ) : null}
      </div>
    </li>
  );
}

/** A team with a bye, or one still waiting to learn who it plays. */
export function StandingsIdleRow({
  idle: { team, isBye },
  showRecord,
}: {
  idle: IdleTeam;
  showRecord: boolean;
}): React.JSX.Element {
  return (
    <li className={cn(ROW, 'border-b border-border last:border-b-0')}>
      <TeamSide team={team} showRecord={showRecord} className="md:text-right" />
      <span className="text-center text-sm font-medium text-muted-foreground">
        {isBye ? 'Bye' : 'v'}
      </span>
      {isBye ? null : (
        <span className="text-[1.375rem] text-muted-foreground max-md:text-center max-md:text-base">
          TBC
        </span>
      )}
    </li>
  );
}

/** The side that is behind is lighter, in its name as well. */
function Won({ value, other }: { value: number; other: number }) {
  return <span className={cn(value < other && 'font-medium text-muted-foreground')}>{value}</span>;
}

function Versus() {
  return (
    <span className="font-sans text-[0.8125rem] font-medium tracking-normal text-muted-foreground">
      v
    </span>
  );
}

function TeamSide({
  team,
  showRecord,
  isBehind = false,
  className,
}: {
  team: StandingsTeam;
  showRecord: boolean;
  isBehind?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('min-w-0 max-md:text-center', className)}>
      <span
        className={cn(
          'block font-display text-[1.375rem] leading-tight tracking-[-0.02em] text-foreground wrap-anywhere max-md:text-base',
          isBehind ? 'font-medium' : 'font-bold'
        )}
      >
        {team.teamName}
      </span>
      {showRecord ? (
        <span className="mt-1 block text-sm tabular-nums text-muted-foreground max-md:text-[0.8125rem]">
          {formatRecord(team.wins, team.losses, team.draws)} · {ordinal(team.rank)}
        </span>
      ) : null}
    </span>
  );
}
