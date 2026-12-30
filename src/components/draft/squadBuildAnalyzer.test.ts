import { describe, expect, it } from 'vitest';

import type { DraftPlayer } from '@/types/draft';

import { buildSquadCategoryAnalysis } from './squadBuildAnalyzer';

function makeSquadPlayer(
  id: string,
  name: string,
  position: string,
  breakdown: Array<{ category: 'goals' | 'tackles' | 'turnovers' | 'clearances'; zScore: number }>,
  byeRounds: number[] = [13]
): DraftPlayer {
  const total = breakdown.reduce((sum, entry) => sum + entry.zScore, 0);
  return {
    id,
    name,
    club: 'Collingwood',
    position,
    byeRounds,
    isAvailable: true,
    gamesPlayed: 20,
    statlyZScore: total,
    statlyZBreakdown: breakdown.map((entry) => ({
      category: entry.category,
      value: 1,
      zScore: entry.zScore,
    })),
    statlyZMissingCategories: [],
  };
}

describe('buildSquadCategoryAnalysis', () => {
  it('assigns DPP players to open lines, evaluates 9-cat strengths/weaknesses respecting punts, and tracks mid-season byes', () => {
    const squad: DraftPlayer[] = [
      makeSquadPlayer(
        'p1',
        'Nick Daicos',
        'DEF/MID',
        [
          { category: 'goals', zScore: -0.6 },
          { category: 'tackles', zScore: 1.4 },
          { category: 'clearances', zScore: 1.6 },
          { category: 'turnovers', zScore: -0.9 },
        ],
        [13]
      ),
      makeSquadPlayer(
        'p2',
        'Patrick Cripps',
        'MID',
        [
          { category: 'goals', zScore: -0.5 },
          { category: 'tackles', zScore: 1.2 },
          { category: 'clearances', zScore: 1.8 },
          { category: 'turnovers', zScore: -0.8 },
        ],
        [13]
      ),
      makeSquadPlayer(
        'p3',
        'Isaac Heeney',
        'MID/FWD',
        [
          { category: 'goals', zScore: 0.1 },
          { category: 'tackles', zScore: 0.8 },
          { category: 'clearances', zScore: 0.6 },
          { category: 'turnovers', zScore: -0.4 },
        ],
        [13]
      ),
    ];

    const analysis = buildSquadCategoryAnalysis({
      players: squad,
      categories: ['goals', 'tackles', 'clearances', 'turnovers'],
      puntedCategories: ['turnovers'],
      positionLimits: { DEF: 2, MID: 3, RUC: 1, FWD: 2, BENCH: 2 },
    });

    expect(analysis.playerCount).toBe(3);

    // Same spots as the roster beside it: DEF/MID holds DEF, MID/FWD holds MID
    const defFill = analysis.positionFill.find((p) => p.line === 'DEF')!;
    const fwdFill = analysis.positionFill.find((p) => p.line === 'FWD')!;
    const rucFill = analysis.positionFill.find((p) => p.line === 'RUC')!;
    const midFill = analysis.positionFill.find((p) => p.line === 'MID')!;
    expect(defFill).toEqual({ line: 'DEF', filled: 1, target: 2, remaining: 1 });
    expect(fwdFill).toEqual({ line: 'FWD', filled: 0, target: 2, remaining: 2 });
    expect(rucFill).toEqual({ line: 'RUC', filled: 0, target: 1, remaining: 1 });
    expect(midFill).toEqual({ line: 'MID', filled: 2, target: 3, remaining: 1 });

    // Category stat shape: clearances & tackles Strong, goals Weak (-0.33? wait: (-0.6 -0.5 +0.1)/3 = -0.33 -> let's verify), turnovers Punted
    const clearances = analysis.categories.find((c) => c.category === 'clearances')!;
    const turnovers = analysis.categories.find((c) => c.category === 'turnovers')!;
    expect(clearances.status).toBe('strong');
    expect(clearances.totalZ).toBe(4);
    expect(turnovers.status).toBe('punted');

    // Bye distribution flags the 3-player R13 bye stack
    expect(analysis.byeDistribution).toEqual([
      {
        round: 13,
        count: 3,
        isStack: true,
        playerNames: ['Nick Daicos', 'Patrick Cripps', 'Isaac Heeney'],
      },
    ]);

    // Priority needs highlight unfilled RUC first and weakest non-punted category (Goals)
    expect(analysis.priorityPositions[0]).toBe('RUC');
    expect(analysis.weakestCategories[0]?.category).toBe('goals');
  });

  it.each([
    ['DEF/MID first', ['DEF/MID', 'DEF/FWD']],
    ['DEF/FWD first', ['DEF/FWD', 'DEF/MID']],
  ])('fills the same lines as the roster whatever the draft order: %s', (_label, lastPicks) => {
    const positions = [...Array(4).fill('DEF'), ...Array(4).fill('FWD'), ...lastPicks] as string[];
    const analysis = buildSquadCategoryAnalysis({
      players: positions.map((position, index) =>
        makeSquadPlayer(`p${index}`, `Player ${index}`, position, [])
      ),
      categories: ['goals'],
      positionLimits: { DEF: 5, MID: 7, RUC: 2, FWD: 4, BENCH: 4 },
    });

    expect(analysis.positionFill.map(({ line, filled }) => [line, filled])).toEqual([
      ['DEF', 5],
      ['MID', 1],
      ['RUC', 0],
      ['FWD', 4],
    ]);
    expect(analysis.benchOrOverflow).toBe(0);
  });

  it('counts every player past the starting lines, even beyond the bench limit', () => {
    const analysis = buildSquadCategoryAnalysis({
      players: Array.from({ length: 6 }, (_, index) =>
        makeSquadPlayer(`r${index}`, `Ruck ${index}`, 'RUC', [])
      ),
      categories: ['goals'],
      positionLimits: { RUC: 1, BENCH: 2 },
    });

    expect(analysis.positionFill.find((slot) => slot.line === 'RUC')?.filled).toBe(1);
    // A line the league did not set keeps its default target.
    expect(analysis.positionFill.find((slot) => slot.line === 'MID')?.target).toBe(7);
    expect(analysis.benchOrOverflow).toBe(5);
  });

  it('avoids overlapping strongest and weakest categories and ignores unscored categories', () => {
    const rookie = makeSquadPlayer('r1', 'Rookie', 'MID', []);
    const unscored = buildSquadCategoryAnalysis({
      players: [rookie],
      categories: ['goals', 'tackles'],
    });
    expect(unscored.strongestCategories).toEqual([]);
    expect(unscored.weakestCategories).toEqual([]);

    const singleCat = buildSquadCategoryAnalysis({
      players: [makeSquadPlayer('p1', 'Star', 'MID', [{ category: 'goals', zScore: 1.5 }])],
      categories: ['goals'],
    });
    expect(singleCat.strongestCategories.map((c) => c.category)).toEqual(['goals']);
    expect(singleCat.weakestCategories).toEqual([]);
  });

  it('computes candidate pick-impact Z deltas, league-relative drafted ranks, and category rule metadata', () => {
    const myPick = makeSquadPlayer('p1', 'Patrick Cripps', 'MID', [
      { category: 'goals', zScore: -0.4 },
      { category: 'tackles', zScore: 1.5 },
      { category: 'clearances', zScore: 1.8 },
      { category: 'turnovers', zScore: -0.7 },
    ]);
    const rivalOnePick = makeSquadPlayer('p2', 'Charlie Curnow', 'FWD', [
      { category: 'goals', zScore: 2.1 },
      { category: 'tackles', zScore: -0.5 },
      { category: 'clearances', zScore: -1.1 },
      { category: 'turnovers', zScore: 0.3 },
    ]);
    const rivalTwoPick = makeSquadPlayer('p3', 'Errol Gulden', 'MID', [
      { category: 'goals', zScore: 0.4 },
      { category: 'tackles', zScore: 0.9 },
      { category: 'clearances', zScore: 0.5 },
      { category: 'turnovers', zScore: 0.1 },
    ]);
    const candidate = makeSquadPlayer('cand-1', 'Toby Greene', 'FWD', [
      { category: 'goals', zScore: 1.6 },
      { category: 'tackles', zScore: 0.2 },
      { category: 'clearances', zScore: -0.3 },
      { category: 'turnovers', zScore: -0.2 },
    ]);

    const analysis = buildSquadCategoryAnalysis({
      players: [myPick],
      categories: ['goals', 'tackles', 'clearances', 'turnovers', 'disposalEffPct'],
      puntedCategories: ['turnovers'],
      categoryDirections: { turnovers: 'LOW_WINS' },
      candidatePlayer: candidate,
      viewerTeamId: 'team-1',
      leagueSquads: [
        { teamId: 'team-1', players: [myPick] },
        { teamId: 'team-2', players: [rivalOnePick] },
        { teamId: 'team-3', players: [rivalTwoPick] },
      ],
    });

    expect(analysis.candidate).toEqual({
      id: 'cand-1',
      name: 'Toby Greene',
      position: 'FWD',
      // Active non-punted candidate Z: 1.6 + 0.2 - 0.3 = +1.5
      totalActiveZ: 1.5,
    });

    const goals = analysis.categories.find((c) => c.category === 'goals')!;
    expect(goals.leagueRank).toBe(3);
    expect(goals.leagueTeamCount).toBe(3);
    expect(goals.candidateDeltaZ).toBe(1.6);
    expect(goals.projectedTotalZ).toBe(1.2);

    const tackles = analysis.categories.find((c) => c.category === 'tackles')!;
    expect(tackles.leagueRank).toBe(1);
    expect(tackles.leagueTeamCount).toBe(3);
    expect(tackles.candidateDeltaZ).toBe(0.2);
    expect(tackles.projectedTotalZ).toBe(1.7);

    const turnovers = analysis.categories.find((c) => c.category === 'turnovers')!;
    expect(turnovers.isLowWins).toBe(true);
    expect(turnovers.status).toBe('punted');

    const de = analysis.categories.find((c) => c.category === 'disposalEffPct')!;
    expect(de.isRatio).toBe(true);
    // Nobody in the league has a scored DE% entry yet, so rank stays null instead of claiming 1st.
    expect(de.leagueRank).toBeNull();
  });
});
