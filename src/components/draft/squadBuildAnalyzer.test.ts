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
  it('assigns DPP players to scarce open lines, evaluates 9-cat strengths/weaknesses respecting punts, and tracks mid-season byes', () => {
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

    // Scarcity-first allocation puts DEF/MID into DEF and MID/FWD into FWD before MID
    const defFill = analysis.positionFill.find((p) => p.line === 'DEF')!;
    const fwdFill = analysis.positionFill.find((p) => p.line === 'FWD')!;
    const rucFill = analysis.positionFill.find((p) => p.line === 'RUC')!;
    const midFill = analysis.positionFill.find((p) => p.line === 'MID')!;
    expect(defFill).toEqual({ line: 'DEF', filled: 1, target: 2, remaining: 1 });
    expect(fwdFill).toEqual({ line: 'FWD', filled: 1, target: 2, remaining: 1 });
    expect(rucFill).toEqual({ line: 'RUC', filled: 0, target: 1, remaining: 1 });
    expect(midFill).toEqual({ line: 'MID', filled: 1, target: 3, remaining: 2 });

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
});
