import { finalsStage } from '@/components/league/matchups/matchupTypes';
import { BRACKETS, type BracketDefinition } from '@/server/leagues/finalsProgression';
import type { StandingsFinalsMatchup } from '@/server/leagues/standingsHistoryLoader';

import { ordinal } from '@/lib/formatters';

import { seasonStarted, type StandingsData, type StandingsTeam } from './standingsFormat';

export interface BracketSide {
  memberId: string | null;
  /** Null until the team is known. */
  teamName: string | null;
  /** Who can still fill the place while no team is known: "1st or 4th", "Semi Final winner". */
  openTo: string;
  team: StandingsTeam | null;
  /** The ladder place this side comes from, when it comes straight from the ladder. */
  seed: number | null;
  score: number | null;
  isWinner: boolean;
}

export interface BracketMatch {
  key: string;
  /** Null until the fixture has teams. */
  matchup: StandingsFinalsMatchup | null;
  sides: readonly [BracketSide, BracketSide];
}

/** One week of finals, its games grouped by stage ("Qualifying Final", "Elimination Final"). */
export type BracketWeek = Array<{
  stage: string;
  /** Null until the fixture is published: weeks the league skips move the finals back. */
  round: number | null;
  matches: BracketMatch[];
}>;

type Source = BracketDefinition['home'];

/** The ladder places that can still reach a game, lowest first. */
function seedsFrom(source: Source, bracket: readonly BracketDefinition[]): number[] {
  if (source.type === 'SEED') return [source.seed];
  const game = bracket.find(({ bracketKey }) => bracketKey === source.bracketKey)!;
  return [game.home, game.away]
    .flatMap((from) => seedsFrom(from, bracket))
    .sort((left, right) => left - right);
}

function openTo(source: Source, bracket: readonly BracketDefinition[]): string {
  const seeds = seedsFrom(source, bracket);
  return source.type === 'SEED' || seeds.length <= 2
    ? seeds.map(ordinal).join(' or ')
    : `${finalsStage(source.bracketKey)} winner`;
}

/** The week each game is played: one after the latest game it takes a team from. */
function weeksOf(definitions: readonly BracketDefinition[]): BracketDefinition[][] {
  const weekByKey = new Map<string, number>();
  const weeks: BracketDefinition[][] = [];
  for (const definition of definitions) {
    const week = Math.max(
      ...[definition.home, definition.away].map((source) =>
        source.type === 'SEED' ? 0 : weekByKey.get(source.bracketKey)! + 1
      )
    );
    weekByKey.set(definition.bracketKey, week);
    (weeks[week] ??= []).push(definition);
  }
  return weeks;
}

/** Puts each game level with the game its winner goes to, working back from the Grand Final. */
function inBracketOrder(weeks: BracketDefinition[][]): BracketDefinition[][] {
  const ordered = [...weeks];
  for (let week = ordered.length - 2; week >= 0; week -= 1) {
    const next = ordered[week + 1]!.flatMap(({ home, away }) => [home, away]);
    const place = ({ bracketKey }: BracketDefinition) => {
      // A qualifying final's winner skips a week, so it is not found and stays on top.
      return next.findIndex(
        (source) => source.type === 'WINNER' && source.bracketKey === bracketKey
      );
    };
    ordered[week] = [...ordered[week]!].sort((left, right) => place(left) - place(right));
  }
  return ordered;
}

/**
 * The whole finals series, from the league's own bracket. Its games are in the fixture all season
 * without teams; until they get them, the ladder fills the places that come from it.
 */
export function finalsBracketOf(data: StandingsData): BracketWeek[] {
  const matchups = data.finalsMatchups ?? [];
  const bracket = bracketFor(data.finalsTeams, matchups);
  const teamsById = new Map(data.teams.map((team) => [team.memberId, team]));

  const played = (
    matchup: StandingsFinalsMatchup,
    side: 'home' | 'away',
    source: Source
  ): BracketSide => {
    const memberId = side === 'home' ? matchup.homeMemberId : matchup.awayMemberId;
    if (!memberId) return projected(source);
    const hasScore = matchup.status === 'LIVE' || matchup.status === 'FINAL';
    return {
      memberId,
      teamName: side === 'home' ? matchup.homeTeamName : matchup.awayTeamName,
      openTo: openTo(source, bracket),
      team: teamsById.get(memberId) ?? null,
      seed: null,
      score: !hasScore
        ? null
        : side === 'home'
          ? matchup.homeCategoryWins
          : matchup.awayCategoryWins,
      // A drawn or forfeited Grand Final has no winner of its own, but the league can have a premier.
      isWinner:
        memberId === matchup.winnerMemberId ||
        (matchup.bracketKey === 'GF' && memberId === data.champion?.memberId),
    };
  };
  /** The team a finished game sends on, which can wait a week for an opponent. */
  const teamFrom = (source: Exclude<Source, { type: 'SEED' }>): StandingsTeam | null => {
    const game = matchups.find((entry) => entry.bracketKey === source.bracketKey);
    if (!game?.winnerMemberId) return null;
    const loserId =
      game.winnerMemberId === game.homeMemberId ? game.awayMemberId : game.homeMemberId;
    const memberId = source.type === 'WINNER' ? game.winnerMemberId : loserId;
    return (memberId && teamsById.get(memberId)) || null;
  };
  const projected = (source: Source): BracketSide => {
    const seed = source.type === 'SEED' ? source.seed : null;
    // Before round 1 the ladder order means nothing.
    const team =
      source.type !== 'SEED'
        ? teamFrom(source)
        : seasonStarted(data)
          ? (data.teams[source.seed - 1] ?? null)
          : null;
    return {
      memberId: team?.memberId ?? null,
      teamName: team?.teamName ?? null,
      openTo: openTo(source, bracket),
      team,
      seed,
      score: null,
      isWinner: false,
    };
  };

  return inBracketOrder(weeksOf(bracket)).map((definitions) => {
    const week: BracketWeek = [];
    for (const { bracketKey, home, away } of definitions) {
      const matchup =
        matchups.find(
          (entry) => entry.bracketKey === bracketKey && (entry.homeMemberId || entry.awayMemberId)
        ) ?? null;
      const match: BracketMatch = {
        key: bracketKey,
        matchup,
        sides: matchup
          ? [played(matchup, 'home', home), played(matchup, 'away', away)]
          : [projected(home), projected(away)],
      };
      const stage = finalsStage(bracketKey);
      const group = week.find((entry) => entry.stage === stage);
      if (group) group.matches.push(match);
      else {
        const scheduled = matchups.find((entry) => entry.bracketKey === bracketKey);
        week.push({
          stage,
          round: scheduled?.round ?? null,
          matches: [match],
        });
      }
    }
    return week;
  });
}

/** The smallest bracket that fits: the ladder can hold fewer teams than the league's finals rule. */
function bracketFor(
  finalsTeams: number,
  matchups: readonly StandingsFinalsMatchup[]
): readonly BracketDefinition[] {
  const sizes = [BRACKETS[4], BRACKETS[6], BRACKETS[8]];
  return (
    sizes.find(
      (definitions, index) =>
        finalsTeams <= [4, 6, 8][index]! &&
        matchups.every(({ bracketKey }) =>
          definitions.some((definition) => definition.bracketKey === bracketKey)
        )
    ) ?? BRACKETS[8]
  );
}
