import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { FINALS_LINE, FinalsKey } from './StandingsBits';
import { formatChance, winsOf } from './raceFormat';
import { formatRecord, type StandingsData } from './standingsFormat';

const GRID =
  'grid grid-cols-[1.5rem_minmax(0,1fr)_5rem] items-center px-3 md:grid-cols-[1.75rem_14.75rem_minmax(0,1fr)_5.75rem] md:px-6';

/** Every team's wins on one scale, in ladder order, with the average it finishes on in the finals simulations. */
export function StandingsRace({ data }: { data: StandingsData }): React.JSX.Element {
  if (data.completedRounds.length === 0) {
    return (
      <p className="px-5 py-6 text-sm text-muted-foreground">
        The race to finals starts once the first round is final.
      </p>
    );
  }

  const scaleMax = Math.max(
    data.regularSeasonRounds,
    ...data.teams.map((team) => team.finals?.projectedWins ?? winsOf(team)),
    1
  );
  const step = scaleMax <= 8 ? 1 : scaleMax <= 25 ? 5 : 10;
  const ticks = Array.from({ length: Math.floor(scaleMax / step) + 1 }, (_, index) => index * step);
  const share = (value: number) => `${(value / scaleMax) * 100}%`;
  const hasOdds = data.teams.some((team) => team.finals !== null);
  const hasLikelyWins = data.teams.some((team) => (team.finals?.projectedWins ?? 0) > winsOf(team));
  const hasFinalsLine = data.finalsTeams > 0 && data.finalsTeams < data.teams.length;
  const heading = cn(tableStyles.th, 'p-0');

  return (
    <div>
      <div aria-hidden="true" className={cn(GRID, 'h-11 border-b border-border')}>
        <span className={heading}>#</span>
        <span className={heading}>Team</span>
        <span className="relative h-4 max-md:hidden">
          {ticks.map((tick) => (
            <span
              key={tick}
              className={cn(heading, 'absolute -translate-x-1/2 tabular-nums')}
              style={{ left: share(tick) }}
            >
              {tick}
            </span>
          ))}
        </span>
        {hasOdds ? <span className={cn(heading, 'text-right')}>Finals</span> : null}
      </div>

      <ol>
        {data.teams.map((team) => {
          const wins = winsOf(team);
          return (
            <li
              key={team.memberId}
              className={cn(
                GRID,
                tableStyles.row,
                'gap-y-2 py-2.5 text-foreground md:min-h-18 md:py-0',
                hasFinalsLine && team.rank === data.finalsTeams && FINALS_LINE
              )}
            >
              <span className="text-[0.9375rem] font-semibold tabular-nums text-muted-foreground">
                {team.rank}
              </span>
              <span className="min-w-0 pr-4 md:py-2">
                <span className="block font-display text-[1.0625rem] font-bold leading-tight tracking-[-0.02em] wrap-anywhere md:text-xl md:leading-tight">
                  {team.teamName}
                  {team.memberId === data.viewerMemberId ? (
                    <span className="sr-only"> (your team)</span>
                  ) : null}
                </span>
                <span className="mt-0.5 block text-sm tabular-nums text-muted-foreground">
                  <span className="sr-only">Record </span>
                  {formatRecord(team.wins, team.losses, team.draws)}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="relative h-4 max-md:col-span-2 max-md:col-start-2 max-md:row-start-2 md:h-full"
              >
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    className="absolute inset-y-0 w-px bg-border max-md:hidden"
                    style={{ left: share(tick) }}
                  />
                ))}
                <span
                  className="absolute left-0 top-1/2 h-4 -translate-y-1/2 bg-secondary md:h-8"
                  style={{ width: share(team.finals?.projectedWins ?? wins) }}
                />
                <span
                  className="absolute left-0 top-1/2 h-4 -translate-y-1/2 bg-primary md:h-8"
                  style={{ width: share(wins) }}
                />
              </span>
              {hasOdds ? (
                <span
                  className={cn(
                    'text-right font-display text-2xl leading-none tracking-[-0.03em] tabular-nums max-md:col-start-3 max-md:row-start-1 md:text-[1.75rem]',
                    Math.round((team.finals?.chance ?? 0) * 100) >= 50
                      ? 'font-extrabold'
                      : 'font-medium text-muted-foreground'
                  )}
                >
                  <span className="sr-only">Finals chance </span>
                  {formatChance(team.finals)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      <p className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border px-3 py-4 text-sm text-muted-foreground md:px-6">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3.5 bg-primary" />
          Wins
        </span>
        {hasLikelyWins ? (
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3.5 bg-secondary" />
            Likely wins
          </span>
        ) : null}
        {hasFinalsLine ? (
          <span>
            <FinalsKey teams={data.finalsTeams} />
          </span>
        ) : null}
      </p>
    </div>
  );
}
