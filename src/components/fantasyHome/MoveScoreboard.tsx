import { TeamMark } from '@/components/scores/MatchupScore';
import { tableStyles } from '@/components/ui/controlStyles';
import type { ParsedMigrationSlot } from '@/lib/leagues/migrationImport';
import { cn } from '@/lib/utils';

/** What ultimatefooty.com.au asks for a category league, checked 1 January 2027. */
export const ULTIMATE_FOOTY_TEAM_PRICE = 20;

/** A longer league gives its last line to the count of teams left. */
const LINES = 10;
const MARKS = { REIGNING_PREMIER: 'Premier', WOODEN_SPOON: 'Spoon' } as const;

/** The visitor's league as a table, with what it costs on each site underneath. */
export function MoveScoreboard({
  teams,
  isSample,
}: {
  readonly teams: readonly ParsedMigrationSlot[];
  readonly isSample: boolean;
}) {
  const shown = teams.length > LINES ? teams.slice(0, LINES - 1) : teams;
  const hidden = teams.length - shown.length;
  // A ladder with only some places numbered would repeat a number, so it is counted down instead.
  const isRanked = teams.every((team) => team.prevFinishRank !== null);

  return (
    <section aria-labelledby="scoreboard-heading" className="ground-white">
      <div className="flex items-baseline justify-between gap-4 px-4 py-3 sm:px-5">
        <h2 id="scoreboard-heading" className="heading-card">
          {isSample ? 'Sample league' : 'Your league'}
        </h2>
        <p role="status" className="text-sm text-muted-foreground tabular-nums">
          {teams.length} teams
        </p>
      </div>
      <table className={cn(tableStyles.table, 'table-fixed')}>
        <colgroup>
          <col className="w-14 sm:w-16" />
          <col />
          <col className="w-20 sm:w-32" />
        </colgroup>
        <thead>
          <tr className="border-y border-border bg-muted/50">
            <th scope="col" className={cn(tableStyles.compactTh, 'pl-4 sm:pl-5')}>
              Place
            </th>
            <th scope="col" className={tableStyles.compactTh}>
              Team
            </th>
            <th scope="col" className={tableStyles.compactTh}>
              Coach
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((team, index) => (
            <tr key={index} className="h-10 border-b border-border">
              <td className={cn(tableStyles.compactTd, 'pl-4 tabular-nums sm:pl-5')}>
                {isRanked ? team.prevFinishRank : index + 1}
              </td>
              <th scope="row" className={cn(tableStyles.compactTd, 'font-display font-semibold')}>
                <span className="flex items-center gap-2 sm:gap-2.5">
                  <TeamMark teamName={team.teamName} logoUrl={null} size="sm" />
                  <span className="truncate">{team.teamName}</span>
                  {team.legacyBadge ? (
                    <span className="shrink-0 text-xs font-medium text-muted-foreground">
                      {MARKS[team.legacyBadge]}
                    </span>
                  ) : null}
                </span>
              </th>
              <td className={cn(tableStyles.compactTd, 'truncate text-muted-foreground')}>
                {team.placeholderCoach}
              </td>
            </tr>
          ))}
          {hidden > 0 ? (
            <tr className="h-10 border-b border-border">
              <td />
              <td colSpan={2} className={cn(tableStyles.compactTd, 'text-muted-foreground')}>
                and {hidden} more
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <dl className="grid grid-cols-[1fr_auto] gap-y-1 px-4 py-4 text-sm tabular-nums sm:px-5">
        <dt className="text-muted-foreground">
          Ultimate Footy, {teams.length} teams at ${ULTIMATE_FOOTY_TEAM_PRICE}
        </dt>
        <dd className="text-right">${teams.length * ULTIMATE_FOOTY_TEAM_PRICE}</dd>
        <dt className="font-display font-bold">Statly</dt>
        <dd className="text-right font-display font-bold">$0</dd>
      </dl>
    </section>
  );
}
