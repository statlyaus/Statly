import type { ParsedMigrationSlot } from '@/lib/leagues/migrationImport';
import { cn } from '@/lib/utils';

/** The board has ten lines. A longer ladder gives its last line to the count of teams left. */
const LINES = 10;
const MARKS = { REIGNING_PREMIER: 'Premier', WOODEN_SPOON: 'Spoon' } as const;

/** The visitor's league, up on the scoreboard. */
export function MoveScoreboard({
  teams,
  isSample,
}: {
  readonly teams: readonly ParsedMigrationSlot[];
  readonly isSample: boolean;
}) {
  const shown = teams.length > LINES ? teams.slice(0, LINES - 1) : teams;
  const hidden = teams.length - shown.length;

  return (
    <section
      aria-labelledby="scoreboard-heading"
      className="ground-ink rounded-cut px-4 pb-2 pt-4 sm:px-6 sm:pb-3 sm:pt-5"
    >
      <div className="flex items-baseline justify-between gap-3 border-b-2 border-foreground pb-1.5">
        <h2 id="scoreboard-heading" className="font-display text-base font-extrabold sm:text-lg">
          {isSample ? 'Sample league' : 'Your league'}
        </h2>
        <p role="status" className="font-display text-sm font-bold tabular-nums">
          {teams.length} teams
        </p>
      </div>
      <ol className="grid grid-cols-[minmax(0,1fr)]">
        {shown.map((team, index) => (
          <li
            // The lines roll in again when the sample gives way to the visitor's own league.
            key={`${isSample}-${index}`}
            style={{ animationDelay: `${index * 45}ms` }}
            className="flex h-10 items-center gap-2 border-b border-border text-sm animate-in fade-in slide-in-from-top-2 fill-mode-backwards last:border-b-0 motion-reduce:animate-none sm:gap-3 sm:text-base"
          >
            <span className="w-6 shrink-0 font-display font-black text-primary tabular-nums">
              {team.prevFinishRank ?? index + 1}
            </span>
            <span className="min-w-0 flex-1 truncate font-display font-bold">{team.teamName}</span>
            {team.legacyBadge ? (
              <span
                className={cn(
                  'shrink-0 text-[0.6875rem] font-bold sm:text-xs',
                  team.legacyBadge === 'REIGNING_PREMIER' && 'text-primary'
                )}
              >
                {MARKS[team.legacyBadge]}
              </span>
            ) : null}
            <span className="max-w-[30%] shrink-0 truncate text-right text-muted-foreground sm:text-sm">
              {team.placeholderCoach}
            </span>
          </li>
        ))}
        {hidden > 0 ? (
          <li className="flex h-10 items-center pl-8 text-[0.8125rem] text-muted-foreground sm:pl-9 sm:text-sm">
            and {hidden} more
          </li>
        ) : null}
      </ol>
    </section>
  );
}
