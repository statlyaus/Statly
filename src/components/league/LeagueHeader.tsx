import { TeamMark } from '@/components/scores/MatchupScore';
import { ordinal } from '@/lib/formatters';
import { teamSymbolFramingOf } from '@/lib/teamSymbol';
import type { League, LeagueMember } from '@/types/leagues';

import { LeagueHeaderMatchup } from './LeagueHeaderMatchup';
import { currentRoundOf, fixtureOf } from './standings/roundFixtures';
import { formatRecord, seasonStarted, type StandingsData } from './standings/standingsFormat';

/** The inside width of every full-width band on a league page. */
export const LEAGUE_PAGE_WIDTH =
  'mx-auto w-full max-w-[var(--app-shell-max-width)] px-4 sm:px-6 lg:px-8';

interface LeagueHeaderProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
  /** Null until it loads; the band then names the league and team alone. */
  standings: StandingsData | null;
}

/**
 * The band across the top of every league tab: the league, the viewer's team and where it stands,
 * and its game this round.
 */
export function LeagueHeader({
  league,
  members,
  currentUserId,
  standings,
}: LeagueHeaderProps): React.JSX.Element {
  const activeMembers = members.filter((member) => member.isActive !== false);
  const viewer = currentUserId
    ? activeMembers.find((member) => member.userId === currentUserId)
    : undefined;
  const teamCount = `${activeMembers.length} of ${league.maxTeams} teams`;

  if (!viewer) {
    return (
      <header className="ground-cobalt">
        <div className={`${LEAGUE_PAGE_WIDTH} py-6 md:py-9`}>
          <h1 className="heading-page break-words">{league.name}</h1>
          <p className="mt-2 text-sm md:text-base">{teamCount}</p>
        </div>
      </header>
    );
  }

  const you = {
    teamName: viewer.teamName,
    logoUrl: viewer.teamLogoUrl ?? null,
    logoFraming: teamSymbolFramingOf(viewer),
  };
  const row = standings?.teams.find((team) => team.memberId === viewer.id);
  const started = standings !== null && seasonStarted(standings);
  const fixture = standings ? fixtureOf(standings, viewer.id, currentRoundOf(standings)) : null;

  return (
    <header className="ground-cobalt">
      <div
        className={`${LEAGUE_PAGE_WIDTH} flex flex-col gap-5 py-5 md:flex-row md:items-center md:justify-between md:gap-12 md:py-9`}
      >
        <div className="min-w-0">
          <h1 className="heading-card break-words">{league.name}</h1>
          <div className="mt-3 flex items-center gap-4 md:mt-5 md:gap-6">
            <TeamMark {...you} size="xl" />
            <div className="min-w-0">
              <p className="font-display text-[1.75rem] font-black leading-none tracking-[-0.045em] text-balance wrap-anywhere lg:text-[3.25rem]">
                {viewer.teamName}
              </p>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm md:mt-3.5 md:text-base">
                {row && started ? (
                  <>
                    <span className="text-lg font-extrabold md:text-xl">{ordinal(row.rank)}</span>
                    <span className="text-lg font-extrabold tabular-nums md:text-xl">
                      {formatRecord(row.wins, row.losses, row.draws)}
                    </span>
                  </>
                ) : (
                  teamCount
                )}
              </p>
            </div>
          </div>
        </div>
        {fixture ? <LeagueHeaderMatchup fixture={fixture} you={you} leagueId={league.id} /> : null}
      </div>
    </header>
  );
}
