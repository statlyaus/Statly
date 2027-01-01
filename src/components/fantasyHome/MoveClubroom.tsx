import {
  JumperHanger,
  KitBench,
  PegRails,
  PremiershipCup,
  WoodenSpoon,
} from '@/components/fantasyHome/MoveSketches';
import { SketchTeamJumper } from '@/components/fantasyHome/SketchJumper';
import type { ParsedMigrationSlot } from '@/lib/leagues/migrationImport';
import { cn } from '@/lib/utils';

const MARKS = {
  REIGNING_PREMIER: { name: 'Premier', Drawing: PremiershipCup },
  WOODEN_SPOON: { name: 'Wooden spoon', Drawing: WoodenSpoon },
} as const;

const pegsAcross = (teams: number) => {
  if (teams <= 8) return 'sm:grid-cols-4';
  return teams <= 10 ? 'sm:grid-cols-5' : 'sm:grid-cols-6';
};

/** The visitor's league as a clubroom wall: every team's jumper on a peg, in finishing order. */
export function MoveClubroom({
  teams,
  isSample,
}: {
  readonly teams: readonly ParsedMigrationSlot[];
  readonly isSample: boolean;
}) {
  return (
    <section
      aria-label={isSample ? 'Example teams' : 'Your teams'}
      data-rounded=""
      className="ground-white flex flex-col justify-between overflow-hidden rounded-2xl"
    >
      <p role="status" className="sr-only">
        {teams.length} teams
      </p>
      <div className="relative">
        <PegRails className="absolute inset-0 size-full" />
        <ol
          className={cn(
            'relative grid auto-rows-[13.5rem] grid-cols-3 px-2 sm:px-4',
            pegsAcross(teams.length)
          )}
        >
          {teams.map((team, index) => {
            const Mark = team.legacyBadge ? MARKS[team.legacyBadge] : null;
            return (
              <li
                key={index}
                className="relative flex flex-col items-center px-1 pt-11 text-center"
              >
                <JumperHanger className="absolute top-4 left-1/2 w-10 -translate-x-1/2" />
                <div className="relative">
                  <SketchTeamJumper place={index} className="w-20" />
                  {Mark ? (
                    <>
                      <Mark.Drawing className="absolute -right-5 -bottom-1 w-12" />
                      <span className="sr-only">{Mark.name}: </span>
                    </>
                  ) : null}
                </div>
                <p className="mt-2 line-clamp-2 w-full font-display text-sm leading-tight font-bold break-words">
                  {team.teamName}
                </p>
                {team.placeholderCoach ? (
                  <p className="mt-0.5 w-full truncate text-xs text-muted-foreground">
                    {team.placeholderCoach}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
      <KitBench className="min-h-24 w-full" />
    </section>
  );
}
