import { describe, expect, it } from 'vitest';

import { formatFinalsBracketLabel } from '@/components/league/matchups/matchupTypes';

import { finalsBracketOf } from './finalsBracket';
import type { StandingsData } from './standingsFormat';

function dataFor(overrides: Record<string, unknown>): StandingsData {
  return {
    teams: Array.from({ length: 8 }, (_, index) => ({
      memberId: `m${index + 1}`,
      teamName: `Team ${index + 1}`,
      teamLogoUrl: null,
      rank: index + 1,
    })),
    viewerMemberId: null,
    completedRounds: [1],
    liveRound: null,
    finalsMatchups: [],
    ...overrides,
  } as unknown as StandingsData;
}

/** "Semi Final: 1 v 4" for each game, using team names, or the ladder place when there is none. */
const summary = (data: StandingsData) =>
  finalsBracketOf(data).map((week) =>
    week.flatMap(({ stage, matches }) =>
      matches.map(
        ({ sides }) =>
          `${stage}: ${sides.map(({ teamName, seed }) => teamName ?? (seed ? `#${seed}` : 'TBC')).join(' v ')}`
      )
    )
  );

describe('finalsBracketOf', () => {
  it('fills a four-team bracket from the ladder', () => {
    expect(summary(dataFor({ finalsTeams: 4 }))).toEqual([
      ['Semi Final: Team 1 v Team 4', 'Semi Final: Team 2 v Team 3'],
      ['Grand Final: TBC v TBC'],
    ]);
  });

  it('puts each elimination final level with the semi its winner goes to', () => {
    expect(summary(dataFor({ finalsTeams: 6 }))).toEqual([
      ['Elimination Final: Team 4 v Team 5', 'Elimination Final: Team 3 v Team 6'],
      ['Semi Final: Team 1 v TBC', 'Semi Final: Team 2 v TBC'],
      ['Grand Final: TBC v TBC'],
    ]);
  });

  it('runs an eight-team series over four weeks, top seeds first', () => {
    const weeks = summary(dataFor({ finalsTeams: 8 }));
    expect(weeks.map((week) => week.length)).toEqual([4, 2, 2, 1]);
    expect(weeks[0]!.slice(0, 2)).toEqual([
      'Qualifying Final: Team 1 v Team 4',
      'Qualifying Final: Team 2 v Team 3',
    ]);
  });

  it('says who can still fill a place', () => {
    const open = (finalsTeams: number) =>
      finalsBracketOf(dataFor({ finalsTeams })).map((week) =>
        week.flatMap(({ matches }) =>
          matches.flatMap(({ sides }) => sides.map((side) => side.teamName ?? side.openTo))
        )
      );
    expect(open(4)[1]).toEqual(['1st or 4th', '2nd or 3rd']);
    expect(open(6).slice(1)).toEqual([
      ['Team 1', '4th or 5th', 'Team 2', '3rd or 6th'],
      ['Semi Final winner', 'Semi Final winner'],
    ]);
    expect(open(8).slice(2)).toEqual([
      ['1st or 4th', 'Semi Final winner', '2nd or 3rd', 'Semi Final winner'],
      ['Preliminary Final winner', 'Preliminary Final winner'],
    ]);
  });

  it('takes each week’s round from the fixture, and gives none before it is published', () => {
    const rounds = (finalsMatchups: unknown[]) =>
      finalsBracketOf(dataFor({ finalsTeams: 4, finalsMatchups })).map((week) => week[0]!.round);
    expect(rounds([])).toEqual([null, null]);
    expect(
      rounds([
        { id: 'sf', round: 20, bracketKey: 'SF_1_V_4', status: 'SCHEDULED' },
        { id: 'gf', round: 22, bracketKey: 'GF', status: 'SCHEDULED' },
      ])
    ).toEqual([20, 22]);
  });

  it('names no teams before round 1, when the ladder order means nothing', () => {
    expect(summary(dataFor({ finalsTeams: 4, completedRounds: [] }))[0]).toEqual([
      'Semi Final: #1 v #4',
      'Semi Final: #2 v #3',
    ]);
  });

  it('takes teams and scores from the fixture once it is made, over the ladder', () => {
    const [semis] = finalsBracketOf(
      dataFor({
        finalsTeams: 4,
        finalsMatchups: [
          {
            id: 'sf',
            round: 20,
            bracketKey: 'SF_1_V_4',
            status: 'FINAL',
            homeMemberId: 'm1',
            awayMemberId: 'm5',
            homeTeamName: 'Team 1',
            awayTeamName: 'Team 5',
            homeCategoryWins: 3,
            awayCategoryWins: 6,
            drawnCategories: 0,
            winnerMemberId: 'm5',
          },
        ],
      })
    );
    expect(semis![0]!.matches[0]!.sides).toMatchObject([
      { teamName: 'Team 1', score: 3, isWinner: false },
      { teamName: 'Team 5', score: 6, isWinner: true },
    ]);
  });

  it('puts a winner through before its next game has an opponent', () => {
    const qualifying = {
      id: 'qf',
      round: 20,
      bracketKey: 'QF_1_V_4',
      status: 'FINAL',
      homeMemberId: 'm1',
      awayMemberId: 'm4',
      homeTeamName: 'Team 1',
      awayTeamName: 'Team 4',
      winnerMemberId: 'm4',
    };
    const weeks = summary(dataFor({ finalsTeams: 8, finalsMatchups: [qualifying] }));
    expect(weeks[1]).toContain('Semi Final: Team 1 v TBC');
    expect(weeks[2]).toContain('Preliminary Final: Team 4 v TBC');
  });

  it('names the stage of a later game from its key', () => {
    expect(formatFinalsBracketLabel('SF_1_V_EF_4_V_5')).toBe('Semi Final');
  });

  it('keeps the bracket the fixture was made for when the ladder has lost teams', () => {
    const matchup = { id: 'pf', round: 22, bracketKey: 'EF_5_V_8', status: 'SCHEDULED' };
    expect(finalsBracketOf(dataFor({ finalsTeams: 3, finalsMatchups: [matchup] }))).toHaveLength(4);
  });
});
