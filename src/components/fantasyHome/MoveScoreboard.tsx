import { PencilStrike, PremiershipCup, WoodenSpoon } from '@/components/fantasyHome/MoveSketches';
import { SketchTeamJumper } from '@/components/fantasyHome/SketchJumper';
import type { ParsedMigrationSlot } from '@/lib/leagues/migrationImport';
import { cn } from '@/lib/utils';

/** What ultimatefooty.com.au asks for a category league, checked 1 January 2027. */
export const ULTIMATE_FOOTY_TEAM_PRICE = 20;

/** A longer league gives its last line to the count of teams left. */
const LINES = 10;
const MARKS = {
  REIGNING_PREMIER: { name: 'Premier', Drawing: PremiershipCup },
  WOODEN_SPOON: { name: 'Wooden spoon', Drawing: WoodenSpoon },
} as const;

/** The pasted list and the league table share these, so each line sits level with its team. */
export const SHEET_HEAD = 'h-16 border-b-2 border-foreground px-4 sm:px-5';
export const SHEET_FOOT = 'h-24 border-t-2 border-foreground px-4 sm:px-5';

/** The borders sit on the cells, inside the 44px, so ten rows are exactly ten ruled lines. */
const ROW = '[&>*]:h-11 [&>*]:border-b [&>*]:border-border [&>*]:py-0';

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
    <section aria-labelledby="scoreboard-heading" className="ground-white flex flex-col">
      <div className={cn(SHEET_HEAD, 'flex items-center justify-between gap-4')}>
        <h2 id="scoreboard-heading" className="heading-card">
          {isSample ? 'Sample league' : 'Your league'}
        </h2>
        <p role="status" className="text-sm text-muted-foreground tabular-nums">
          {teams.length} teams
        </p>
      </div>
      <table className="w-full table-fixed border-separate border-spacing-0 text-left">
        <caption className="sr-only">Teams in last season’s finishing order</caption>
        <colgroup>
          <col className="w-22 sm:w-26" />
          <col />
          <col className="w-20 sm:w-52" />
        </colgroup>
        <thead className="sr-only">
          <tr>
            <th scope="col">Place</th>
            <th scope="col">Team</th>
            <th scope="col">Coach</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((team, index) => {
            const Mark = team.legacyBadge ? MARKS[team.legacyBadge] : null;
            return (
              <tr key={index} className={ROW}>
                <td className="pl-4 sm:pl-5">
                  <span className="flex items-center gap-3 font-display text-lg font-black tabular-nums sm:gap-4">
                    <span className="w-6">{isRanked ? team.prevFinishRank : index + 1}</span>
                    <SketchTeamJumper place={index} className="w-7" />
                  </span>
                </td>
                <th scope="row" className="pr-2 font-display font-bold">
                  <span className="flex items-center gap-2">
                    <span className="truncate">{team.teamName}</span>
                    {Mark ? (
                      <>
                        <Mark.Drawing className="w-7" />
                        <span className="sr-only">{Mark.name}</span>
                      </>
                    ) : null}
                  </span>
                </th>
                <td className="truncate pr-4 text-sm text-muted-foreground sm:text-base">
                  {team.placeholderCoach}
                </td>
              </tr>
            );
          })}
          {hidden > 0 ? (
            <tr className={ROW}>
              <td />
              <td colSpan={2} className="text-muted-foreground">
                and {hidden} more
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <dl
        className={cn(
          SHEET_FOOT,
          'mt-auto grid grid-cols-[1fr_4rem] items-center sm:grid-cols-[1fr_11.75rem] tabular-nums'
        )}
      >
        <div>
          <dt className="text-sm text-muted-foreground">
            Ultimate Footy
            <span className="max-sm:hidden"> at ${ULTIMATE_FOOTY_TEAM_PRICE} a team</span>
          </dt>
          <dd className="heading-page relative w-fit">
            ${teams.length * ULTIMATE_FOOTY_TEAM_PRICE}
            <PencilStrike className="absolute inset-y-1 -inset-x-2 h-[calc(100%-0.5rem)] w-[calc(100%+1rem)] text-primary" />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Statly</dt>
          <dd className="heading-page">$0</dd>
        </div>
      </dl>
    </section>
  );
}
