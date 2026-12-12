import { ChevronDown, ChevronUp } from 'lucide-react';

import { TeamMark } from '@/components/scores/MatchupScore';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import {
  formatGamesBack,
  formatPct,
  formatRecord,
  formatStreak,
  type StandingsData,
  type StandingsTeam,
} from './standingsFormat';
import { FinalsChance, FormChips, Movement } from './StandingsBits';
import { CategoryBar } from './StandingsLadderParts';

/** One team's ladder row; the team button opens its results below. */
export function StandingsLadderRow({
  team,
  data,
  teamsById,
  hasOdds,
  isOpen,
  onToggle,
}: {
  team: StandingsTeam;
  data: StandingsData;
  teamsById: ReadonlyMap<string, StandingsTeam>;
  hasOdds: boolean;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const isYou = team.memberId === data.viewerMemberId;
  const rowBg = isYou ? 'bg-accent' : 'bg-card';
  const opponent = team.upcoming?.opponentId ? teamsById.get(team.upcoming.opponentId) : null;
  const liveResult = team.results.find((result) => result.status === 'LIVE');
  return (
    <tr
      aria-label={`${team.rank}. ${team.teamName}${isYou ? ' (your team)' : ''}`}
      className={cn(tableStyles.row, 'h-14', rowBg)}
    >
      <td className={cn(tableStyles.td, 'sticky left-0 z-10 py-0 pl-4 pr-2', rowBg)}>
        <span className="flex items-center gap-2">
          <span className="w-6 text-right font-sans text-lg font-bold tabular-nums text-foreground">
            {team.rank}
          </span>
          <Movement value={team.movement} />
        </span>
      </td>
      <td
        className={cn(
          tableStyles.td,
          'sticky left-[5.5rem] z-10 py-1.5 pl-0 pr-2 shadow-[1px_0_0_0_var(--border)]',
          rowBg
        )}
      >
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={`standings-detail-${team.memberId}`}
          onClick={onToggle}
          className="flex w-full min-w-0 items-center gap-2.5 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
        >
          <TeamMark
            teamName={team.teamName}
            logoUrl={team.teamLogoUrl}
            logoFraming={team.teamLogoFraming}
            size="sm"
          />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate font-semibold text-foreground">{team.teamName}</span>
              {isYou ? (
                <span className="shrink-0 rounded-sm bg-brand-bar px-1 text-[0.6875rem] font-bold leading-4 text-brand-bar-foreground">
                  YOU
                </span>
              ) : null}
            </span>
          </span>
          {isOpen ? (
            <ChevronUp
              aria-hidden="true"
              className="hidden size-4 shrink-0 text-muted-foreground sm:block"
            />
          ) : (
            <ChevronDown
              aria-hidden="true"
              className="hidden size-4 shrink-0 text-muted-foreground sm:block"
            />
          )}
        </button>
      </td>
      <td
        className={cn(
          tableStyles.td,
          tableStyles.number,
          'px-2 py-0 font-semibold text-foreground'
        )}
      >
        {formatRecord(team.wins, team.losses, team.draws)}
      </td>
      <td className={cn(tableStyles.td, tableStyles.number, 'px-2 py-0 text-foreground')}>
        {formatPct(team.winPct)}
      </td>
      <td className={cn(tableStyles.td, tableStyles.number, 'px-2 py-0 text-muted-foreground')}>
        {formatGamesBack(team.gamesBack)}
      </td>
      {hasOdds ? (
        <td className={cn(tableStyles.td, tableStyles.number, 'px-2 py-0')}>
          <FinalsChance finals={team.finals} />
        </td>
      ) : null}
      <td className={cn(tableStyles.td, tableStyles.number, 'px-2 py-0')}>
        <CategoryBar team={team} />
      </td>
      <td
        className={cn(
          tableStyles.td,
          tableStyles.number,
          'px-2 py-0 font-semibold text-foreground'
        )}
      >
        {formatStreak(team.streak)}
      </td>
      <td className={cn(tableStyles.td, 'px-3 py-0')}>
        <FormChips form={team.form} />
      </td>
      <td className={cn(tableStyles.td, 'px-3 py-0')}>
        {team.upcoming ? (
          <span className="flex min-w-0 items-center gap-2">
            {opponent ? (
              <TeamMark
                teamName={opponent.teamName}
                logoUrl={opponent.teamLogoUrl}
                logoFraming={opponent.teamLogoFraming}
                size="sm"
              />
            ) : null}
            <span className="min-w-0">
              <span className="block truncate text-foreground">
                {opponent ? `v ${opponent.teamName}` : 'Bye'}
              </span>
              {liveResult ? (
                <span className="block text-xs text-foreground">
                  <span className="font-bold uppercase text-status-live">Live</span>{' '}
                  <span className="tabular-nums">
                    {liveResult.categoriesFor}–{liveResult.categoriesAgainst}
                  </span>
                </span>
              ) : (
                <span className="block text-xs text-muted-foreground">
                  Round {team.upcoming.round}
                </span>
              )}
            </span>
          </span>
        ) : (
          <span className="text-muted-foreground">–</span>
        )}
      </td>
    </tr>
  );
}
