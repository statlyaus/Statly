import type { ReactNode } from 'react';

import { TeamMark } from '@/components/scores/MatchupScore';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type {
  LeagueByeSummary,
  LeagueMatchupSummary,
  LeagueMatchupSummaryTeam,
} from './matchupTypes';

const STATUS_LABEL = { SCHEDULED: 'Not started', LIVE: 'Live', FINAL: 'Final' } as const;

/** The round's matchups in one row, after the viewer's bye if they have one; picking one shows it below. */
export function LeagueScoreboard({
  matchups,
  viewerBye,
  viewerTeamName,
  shownId,
  onPick,
}: {
  matchups: readonly LeagueMatchupSummary[];
  viewerBye?: LeagueByeSummary;
  /** The viewer's team, which a phone lists first in its own matchup. */
  viewerTeamName?: string;
  shownId?: string;
  /** No id is the viewer's own: their matchup, or their bye. */
  onPick: (matchupId?: string) => void;
}) {
  // One matchup (or bye) that is already open leaves nothing to pick.
  if ([...(viewerBye ? [viewerBye] : []), ...matchups].every(({ id }) => id === shownId)) {
    return null;
  }
  return (
    <ul
      aria-label="Matchups this round"
      className="grid auto-cols-[minmax(11rem,1fr)] grid-flow-col gap-2 overflow-x-auto"
    >
      {viewerBye ? (
        <ScoreboardItem shown={viewerBye.id === shownId} onPick={() => onPick()}>
          <span className="block text-right text-xs text-muted-foreground">Your bye</span>
          <TeamName team={viewerBye} side="cobalt" />
        </ScoreboardItem>
      ) : null}
      {matchups.map((matchup) => (
        <ScoreboardItem
          key={matchup.id}
          shown={matchup.id === shownId}
          onPick={() => onPick(matchup.id)}
        >
          <span className="flex justify-between gap-2 text-xs text-muted-foreground">
            {matchup.status === 'LIVE' ? (
              <span data-status="live" className="font-bold text-destructive-text">
                Live
              </span>
            ) : (
              <span>{STATUS_LABEL[matchup.status]}</span>
            )}
            {matchup.isViewer ? <span>Your matchup</span> : null}
          </span>
          {matchup.isViewer && matchup.away.teamName === viewerTeamName ? (
            <>
              <span className="md:hidden">
                <ScoreboardTeams
                  first={matchup.away}
                  second={matchup.home}
                  status={matchup.status}
                />
              </span>
              <span className="max-md:hidden">
                <ScoreboardTeams
                  first={matchup.home}
                  second={matchup.away}
                  status={matchup.status}
                />
              </span>
            </>
          ) : (
            <ScoreboardTeams first={matchup.home} second={matchup.away} status={matchup.status} />
          )}
        </ScoreboardItem>
      ))}
    </ul>
  );
}

function ScoreboardItem({
  shown,
  onPick,
  children,
}: {
  shown: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <li className="border border-border bg-card">
      <button
        type="button"
        aria-pressed={shown}
        onClick={onPick}
        className={cn(
          'block h-full w-full cursor-pointer border-b-[3px] border-transparent px-3 py-2 text-left hover:bg-muted max-md:flex max-md:flex-col max-md:justify-start',
          shown && 'border-foreground',
          focusInset
        )}
      >
        {children}
      </button>
    </li>
  );
}

function ScoreboardTeams({
  first,
  second,
  status,
}: {
  first: LeagueMatchupSummaryTeam;
  second: LeagueMatchupSummaryTeam;
  status: LeagueMatchupSummary['status'];
}) {
  return (
    <>
      <ScoreboardTeam team={first} side="cobalt" status={status} />
      <ScoreboardTeam team={second} side="ink" status={status} />
    </>
  );
}

function ScoreboardTeam({
  team,
  side,
  status,
}: {
  team: LeagueMatchupSummaryTeam;
  side: 'cobalt' | 'ink';
  status: LeagueMatchupSummary['status'];
}) {
  return (
    <TeamName team={team} side={side}>
      <span className="ml-auto font-sans font-bold tabular-nums">
        {status === 'SCHEDULED' ? '' : team.categoryWins}
      </span>
    </TeamName>
  );
}

function TeamName({
  team,
  side,
  children,
}: {
  team: Pick<LeagueMatchupSummaryTeam, 'teamName' | 'teamLogoUrl' | 'teamLogoFraming'>;
  side: 'cobalt' | 'ink';
  children?: ReactNode;
}) {
  return (
    <span className="mt-1 flex items-center gap-2 text-sm font-semibold text-foreground">
      <TeamMark
        teamName={team.teamName}
        logoUrl={team.teamLogoUrl}
        logoFraming={team.teamLogoFraming}
        size="sm"
        side={side}
      />
      <span className="min-w-0 break-words">{team.teamName}</span>
      {children}
    </span>
  );
}
