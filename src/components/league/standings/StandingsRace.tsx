import { TeamMark } from '@/components/scores/MatchupScore';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { FINALS_LINE, FinalsKey } from './StandingsBits';
import { formatChance, winsOf } from './raceFormat';
import { formatRecord, type StandingsData } from './standingsFormat';

const GRID =
  'grid grid-cols-[1.25rem_2rem_minmax(0,1fr)_3rem] items-center gap-x-3 px-4 md:grid-cols-[1.25rem_2rem_11rem_4rem_minmax(0,1fr)_3.5rem] md:px-5';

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
      <div aria-hidden="true" className={cn(GRID, 'h-10 border-b border-border')}>
        <span className={cn(heading, 'text-right')}>#</span>
        <span className={cn(heading, 'col-span-2')}>Team</span>
        <span className={cn(heading, 'text-right max-md:hidden')}>W–L–D</span>
        <span className="relative mx-3 h-4 max-md:hidden">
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
          const isYou = team.memberId === data.viewerMemberId;
          const likely = team.finals?.projectedWins ?? wins;
          return (
            <li
              key={team.memberId}
              className={cn(
                GRID,
                tableStyles.row,
                'min-h-12 py-2 text-sm text-foreground md:py-0',
                isYou && 'ground-sun',
                hasFinalsLine && team.rank === data.finalsTeams && FINALS_LINE
              )}
            >
              <span className="text-right font-medium tabular-nums text-muted-foreground max-md:row-span-2">
                {team.rank}
              </span>
              <span className="max-md:row-span-2">
                <TeamMark
                  teamName={team.teamName}
                  logoUrl={team.teamLogoUrl}
                  logoFraming={team.teamLogoFraming}
                  size="list"
                />
              </span>
              <span className="min-w-0 font-semibold leading-tight wrap-anywhere">
                {team.teamName}
                {isYou ? <span className="sr-only"> (your team)</span> : null}
              </span>
              <span className="text-right font-semibold tabular-nums max-md:sr-only">
                <span className="sr-only">Record </span>
                {formatRecord(team.wins, team.losses, team.draws)}
              </span>
              <span
                aria-hidden="true"
                className="relative h-3 max-md:col-start-3 max-md:row-start-2 max-md:mt-1.5 md:mx-3 md:h-12"
              >
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    className="absolute inset-y-0 w-px bg-border max-md:hidden"
                    style={{ left: share(tick) }}
                  />
                ))}
                <span
                  className="absolute left-0 top-1/2 h-3 -translate-y-1/2 bg-primary/25 md:h-5"
                  style={{ width: share(likely) }}
                />
                <span
                  className="absolute left-0 top-1/2 h-3 -translate-y-1/2 bg-primary md:h-5"
                  style={{ width: share(wins) }}
                />
              </span>
              {hasOdds ? (
                <span className="text-right font-semibold tabular-nums max-md:col-start-4 max-md:row-span-2 max-md:row-start-1">
                  <span className="sr-only">Finals chance </span>
                  {formatChance(team.finals)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border px-4 py-3 text-xs text-muted-foreground md:px-5">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 bg-primary" />
          Wins
        </span>
        {hasLikelyWins ? (
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 bg-primary/25" />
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
