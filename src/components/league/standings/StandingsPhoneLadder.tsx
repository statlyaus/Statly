import { TeamMark } from '@/components/scores/MatchupScore';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { formatChance } from './raceFormat';
import { FINALS_LINE, FormChips } from './StandingsBits';
import {
  formatGamesBack,
  formatPct,
  formatRecord,
  formatStreak,
  type StandingsData,
  type StandingsTeam,
} from './standingsFormat';
import { StandingsTeamDetail } from './StandingsTeamDetail';

const NUMBER = 'min-w-11 shrink-0 whitespace-nowrap text-right tabular-nums';

/**
 * The ladder on a phone, in ladder order: rank, the whole team name, W–L–D and finals chance. A row
 * opens the table's other columns above the team's results.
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
  const hasOdds = data.teams.some((team) => team.finals !== null);
  return (
    <div className="md:hidden">
      <div
        aria-hidden="true"
        className="flex h-10 items-center gap-2 border-b border-border px-3 text-xs font-semibold text-muted-foreground"
      >
        <span className="w-5 text-right">#</span>
        <span className="flex-1">Team</span>
        <span className={NUMBER}>W–L–D</span>
        {hasOdds ? <span className={NUMBER}>Finals</span> : null}
        <span className="w-4" />
      </div>
      <ol aria-label="League ladder" className="divide-y divide-border">
        {data.teams.map((team) => {
          const isYou = team.memberId === data.viewerMemberId;
          const isOpen = expanded === team.memberId;
          const detailId = `standings-phone-detail-${team.memberId}`;
          return (
            <li
              key={team.memberId}
              className={cn(team.rank === data.finalsTeams && FINALS_LINE, 'last:border-b-0')}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={detailId}
                onClick={() => onToggle(team.memberId)}
                className={cn(
                  'flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left text-sm',
                  focusInset,
                  isYou && 'ground-sun'
                )}
              >
                <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-muted-foreground">
                  {team.rank}
                </span>
                <TeamMark
                  teamName={team.teamName}
                  logoUrl={team.teamLogoUrl}
                  logoFraming={team.teamLogoFraming}
                  size="list"
                />
                <span className="min-w-0 flex-1 font-semibold leading-tight text-foreground wrap-anywhere">
                  {team.teamName}
                  {isYou ? <span className="sr-only"> (your team)</span> : null}
                </span>
                <span className={cn(NUMBER, 'font-bold text-foreground')}>
                  {formatRecord(team.wins, team.losses, team.draws)}
                </span>
                {hasOdds ? (
                  <span className={cn(NUMBER, 'text-foreground')}>
                    {team.finals ? formatChance(team.finals) : '–'}
                  </span>
                ) : null}
                <DisclosureChevron open={isOpen} className="w-4 text-muted-foreground" />
              </button>
              {isOpen ? (
                <div id={detailId} className="border-t border-border bg-muted">
                  <TeamFacts team={team} />
                  <StandingsTeamDetail team={team} leagueId={leagueId} teamsById={teamsById} />
                </div>
              ) : null}
            </li>
          );
        })}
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
