import Image from 'next/image';

import type { ParsedMigrationSlot } from '@/lib/leagues/migrationImport';
import { cn } from '@/lib/utils';

/** The board has ten lines. A longer ladder gives its last line to the count of teams left. */
const LINES = 10;
const MARKS = { REIGNING_PREMIER: 'Premier', WOODEN_SPOON: 'Spoon' } as const;

/**
 * The visitor's league, up on the scoreboard at a ground at night. The text box sits on the blank
 * face in the photograph, which fills 31.03% of its width and 52.6% of its height, so the picture is
 * sized and placed from the box. Change those four numbers if the picture changes.
 */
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
    <div className="relative -mx-4 overflow-hidden px-6 pb-16 pt-28 [mask-image:linear-gradient(to_bottom,transparent,black_6rem)] sm:-mx-6 lg:mx-0 lg:overflow-visible lg:p-0 lg:[mask-image:none]">
      <div className="relative mx-auto aspect-[427/404] max-w-lg">
        <Image
          src="/Assets/fantasy/scoreboard.webp"
          alt=""
          width={1376}
          height={768}
          unoptimized
          preload
          className="pointer-events-none absolute -left-[165.4%] -top-[48.8%] h-auto w-[322.3%] max-w-none [mask-image:linear-gradient(to_right,transparent,black_14%,black_86%,transparent)]"
        />
        <section
          aria-labelledby="scoreboard-heading"
          className="relative flex h-full flex-col px-3 pb-1 pt-2 sm:px-5 sm:pb-2 sm:pt-3"
        >
          <div className="flex items-baseline justify-between gap-3 border-b-2 border-foreground pb-1.5">
            <h2
              id="scoreboard-heading"
              className="font-display text-base font-extrabold sm:text-lg"
            >
              {isSample ? 'Sample league' : 'Your league'}
            </h2>
            <p role="status" className="font-display text-sm font-bold tabular-nums">
              {teams.length} teams
            </p>
          </div>
          <ol className="grid flex-1 grid-cols-[minmax(0,1fr)] grid-rows-10">
            {shown.map((team, index) => (
              <li
                // The lines roll in again when the sample gives way to the visitor's own league.
                key={`${isSample}-${index}`}
                style={{ animationDelay: `${index * 45}ms` }}
                className="flex min-h-0 items-center gap-2 border-b border-border text-[0.8125rem] animate-in fade-in slide-in-from-top-2 fill-mode-backwards last:border-b-0 motion-reduce:animate-none sm:gap-3 sm:text-base"
              >
                <span className="w-6 shrink-0 font-display font-black text-primary tabular-nums">
                  {team.prevFinishRank ?? index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate font-display font-bold">
                  {team.teamName}
                </span>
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
              <li className="flex items-center pl-8 text-[0.8125rem] text-muted-foreground sm:pl-9 sm:text-sm">
                and {hidden} more
              </li>
            ) : null}
          </ol>
        </section>
      </div>
    </div>
  );
}
