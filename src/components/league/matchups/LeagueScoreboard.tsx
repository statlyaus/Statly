import { TeamMark } from '@/components/scores/MatchupScore';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { LeagueMatchupSummary, LeagueMatchupSummaryTeam } from './matchupTypes';

const STATUS_LABEL = { SCHEDULED: 'Not started', LIVE: 'Live', FINAL: 'Final' } as const;

/** The round's matchups in one row; picking one shows it below. */
export function LeagueScoreboard({
  matchups,
  shownId,
  onPick,
}: {
  matchups: readonly LeagueMatchupSummary[];
  shownId?: string;
  onPick: (matchupId: string) => void;
}) {
  // One matchup that is already open leaves nothing to pick.
  if (matchups.every((matchup) => matchup.id === shownId)) return null;
  return (
    <ul
      aria-label="Matchups this round"
      className="grid auto-cols-[minmax(11rem,1fr)] grid-flow-col gap-2 overflow-x-auto"
    >
      {matchups.map((matchup) => {
        const shown = matchup.id === shownId;
        return (
          <li key={matchup.id} className="border border-border bg-card">
            <button
              type="button"
              aria-pressed={shown}
              onClick={() => onPick(matchup.id)}
              className={cn(
                'block w-full cursor-pointer border-b-[3px] border-transparent px-3 py-2 text-left hover:bg-muted',
                shown && 'border-foreground',
                focusInset
              )}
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
              <ScoreboardTeam team={matchup.home} side="cobalt" status={matchup.status} />
              <ScoreboardTeam team={matchup.away} side="ink" status={matchup.status} />
            </button>
          </li>
        );
      })}
    </ul>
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
    <span className="mt-1 flex items-center gap-2 text-sm font-semibold text-foreground">
      <TeamMark
        teamName={team.teamName}
        logoUrl={team.teamLogoUrl}
        logoFraming={team.teamLogoFraming}
        size="sm"
        side={side}
      />
      <span className="min-w-0 break-words">{team.teamName}</span>
      <span className="ml-auto font-sans font-bold tabular-nums">
        {status === 'SCHEDULED' ? '' : team.categoryWins}
      </span>
    </span>
  );
}
