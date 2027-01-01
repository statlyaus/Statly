import { TeamMark } from '@/components/scores/MatchupScore';
import { focusInset, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { formatChance } from './raceFormat';
import {
  formatGamesBack,
  formatPct,
  formatRecord,
  formatStreak,
  type StandingsTeam,
} from './standingsFormat';

const number = cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3 py-0');

/** One team on one line. The team's name opens its results below. */
export function StandingsLadderRow({
  team,
  isYou,
  hasOdds,
  isOpen,
  onToggle,
  className,
}: {
  team: StandingsTeam;
  isYou: boolean;
  hasOdds: boolean;
  isOpen: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <tr
      aria-label={`${team.rank}. ${team.teamName}${isYou ? ' (your team)' : ''}`}
      className={cn(tableStyles.row, 'h-12 text-foreground', isYou && 'ground-sun', className)}
    >
      <td className={cn(number, 'pl-4 pr-1 font-semibold text-muted-foreground')}>{team.rank}</td>
      <td className={cn(tableStyles.td, 'w-full px-3 py-0')}>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={`standings-detail-${team.memberId}`}
          onClick={onToggle}
          className={cn(
            'group flex min-h-11 w-full items-center gap-3 rounded-sm text-left',
            focusInset
          )}
        >
          <TeamMark
            teamName={team.teamName}
            logoUrl={team.teamLogoUrl}
            logoFraming={team.teamLogoFraming}
            size="list"
          />
          <span className="font-semibold leading-tight group-hover:underline">{team.teamName}</span>
          {isYou ? <span className="sr-only">your team</span> : null}
        </button>
      </td>
      <td className={cn(number, 'font-bold')}>
        {formatRecord(team.wins, team.losses, team.draws)}
      </td>
      <td className={number}>{formatPct(team.winPct)}</td>
      <td className={number}>{formatGamesBack(team.gamesBack)}</td>
      <td className={number}>
        {formatRecord(team.categoryWins, team.categoryLosses, team.categoryDraws)}
      </td>
      <td className={cn(number, !hasOdds && 'pr-5')}>{formatStreak(team.streak)}</td>
      {hasOdds ? (
        <td className={cn(number, 'pr-5')}>{team.finals ? formatChance(team.finals) : '–'}</td>
      ) : null}
    </tr>
  );
}
