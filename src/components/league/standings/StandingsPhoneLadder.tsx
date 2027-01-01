import { TeamMark } from '@/components/scores/MatchupScore';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { formatChance } from './raceFormat';
import { FinalsDivider, FormChips, Movement, OpenSpotName } from './StandingsBits';
import {
  formatGamesBack,
  formatPct,
  formatRecord,
  formatStreak,
  openSpotsOf,
  type StandingsData,
  type StandingsTeam,
} from './standingsFormat';
import { StandingsTeamDetail } from './StandingsTeamDetail';

/**
 * The ladder on a phone, in ladder order: rank, movement, the whole team name, finals chance and
 * W–L–D. A row opens the table's other columns above the team's results.
 */
export function StandingsPhoneLadder({
  data,
  leagueId,
  teamsById,
  expanded,
  onToggle,
}: {
  data: StandingsData;
  leagueId: string;
  teamsById: ReadonlyMap<string, StandingsTeam>;
  /** The open team. */
  expanded: string | null;
  onToggle: (memberId: string) => void;
}): React.JSX.Element {
  return (
    <div className="md:hidden">
      <div
        aria-hidden="true"
        className="flex border-b border-border bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground"
      >
        <span className="w-[3.75rem]">#</span>
        <span className="flex-1">Team</span>
        <span className="pr-6">W–L–D</span>
      </div>
      <ol aria-label="League ladder" className="divide-y divide-border">
        {data.teams.map((team) => {
          const isYou = team.memberId === data.viewerMemberId;
          const isOpen = expanded === team.memberId;
          const detailId = `standings-phone-detail-${team.memberId}`;
          return (
            <li key={team.memberId}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={detailId}
                onClick={() => onToggle(team.memberId)}
                className={cn(
                  'flex min-h-14 w-full items-center px-3 py-2 text-left text-sm',
                  focusInset,
                  isYou && 'ground-sun'
                )}
              >
                <span className="flex w-[3.75rem] shrink-0 items-center gap-1.5">
                  <span className="w-5 text-right text-lg font-bold tabular-nums text-foreground">
                    {team.rank}
                  </span>
                  <Movement value={team.movement} />
                </span>
                <TeamMark
                  teamName={team.teamName}
                  logoUrl={team.teamLogoUrl}
                  logoFraming={team.teamLogoFraming}
                  size="sm"
                />
                <span className="min-w-0 flex-1 px-2">
                  <span className="flex flex-wrap items-center gap-x-1.5">
                    <span className="min-w-0 break-words font-semibold leading-tight text-foreground">
                      {team.teamName}
                    </span>
                    {isYou ? (
                      <span className="shrink-0 rounded-sm bg-product-accent px-1 text-[0.6875rem] font-bold leading-4 text-product-accent-foreground">
                        YOU
                      </span>
                    ) : null}
                  </span>
                  {team.finals ? (
                    <span className="block text-xs tabular-nums text-muted-foreground">
                      Finals {formatChance(team.finals)}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-foreground">
                  {formatRecord(team.wins, team.losses, team.draws)}
                </span>
                <DisclosureChevron open={isOpen} className="ml-2 text-muted-foreground" />
              </button>
              {isOpen ? (
                <div id={detailId} className="border-t border-border bg-muted">
                  <TeamFacts team={team} />
                  <StandingsTeamDetail team={team} leagueId={leagueId} teamsById={teamsById} />
                </div>
              ) : null}
              {data.finalsTeams > 0 && team.rank === data.finalsTeams ? (
                <FinalsDivider className="h-8 border-t border-border px-3" />
              ) : null}
            </li>
          );
        })}
        {openSpotsOf(data).map((spot) => (
          <li key={spot.rank}>
            <div className="flex min-h-14 items-center px-3 py-2">
              <span className="w-[3.75rem] shrink-0">
                <span className="block w-5 text-right text-lg font-bold tabular-nums text-muted-foreground">
                  {spot.rank}
                </span>
              </span>
              <OpenSpotName spot={spot} />
            </div>
            {spot.rank === data.finalsTeams ? (
              <FinalsDivider className="h-8 border-t border-border px-3" />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The columns a wider screen shows in the table. */
function TeamFacts({ team }: { team: StandingsTeam }) {
  const categories = formatRecord(team.categoryWins, team.categoryLosses, team.categoryDraws);
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 px-4 pt-3 text-sm [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-foreground [&_dt]:text-xs [&_dt]:text-muted-foreground">
      <div>
        <dt>Win %</dt>
        <dd>{formatPct(team.winPct)}</dd>
      </div>
      <div>
        <dt>Games back</dt>
        <dd>{formatGamesBack(team.gamesBack)}</dd>
      </div>
      <div>
        <dt>Categories</dt>
        <dd>
          {categories} · {formatPct(team.categoryWinPct)}
        </dd>
      </div>
      <div>
        <dt>Streak</dt>
        <dd>{formatStreak(team.streak)}</dd>
      </div>
      <div className="col-span-2">
        <dt className="mb-1">Last 5</dt>
        <dd>
          <FormChips form={team.form} />
        </dd>
      </div>
    </dl>
  );
}
