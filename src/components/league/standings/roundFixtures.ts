import type { StandingsData, StandingsTeam, TeamRoundResult } from './standingsFormat';

/** One game of a round, from the side of `team`, the higher of the two on the ladder. */
export interface RoundFixture {
  team: StandingsTeam;
  opponent: StandingsTeam;
  game: TeamRoundResult;
}

/** The round being played, otherwise the next one; null once nothing is left to play. */
export function currentRoundOf(data: Pick<StandingsData, 'liveRound' | 'rounds'>): number | null {
  return data.liveRound ?? data.rounds.find(({ status }) => status === 'SCHEDULED')?.round ?? null;
}

/** A team's game in a round; null when it has a bye or is not in the finals. */
export function fixtureOf(
  data: Pick<StandingsData, 'teams'>,
  memberId: string | null,
  round: number | null
): RoundFixture | null {
  const team = data.teams.find((candidate) => candidate.memberId === memberId);
  const game = team?.results.find((result) => result.round === round);
  const opponent = data.teams.find((candidate) => candidate.memberId === game?.opponentId);
  return team && game && opponent ? { team, opponent, game } : null;
}

/** Every game of a round but the viewer's own, in ladder order. */
export function otherFixturesOf(
  data: Pick<StandingsData, 'teams' | 'viewerMemberId'>,
  round: number | null
): RoundFixture[] {
  const seen = new Set<string | null>([data.viewerMemberId]);
  return data.teams.flatMap((team) => {
    const fixture = fixtureOf(data, team.memberId, round);
    if (!fixture || seen.has(team.memberId) || seen.has(fixture.opponent.memberId)) return [];
    seen.add(team.memberId).add(fixture.opponent.memberId);
    return [fixture];
  });
}
