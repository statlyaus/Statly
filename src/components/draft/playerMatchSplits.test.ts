import { describe, expect, it } from 'vitest';

import {
  buildPlayerSeasonMatchAnalysis,
  readSingleMatchCategoryValue,
  type PlayerMatchLogItem,
} from './playerMatchSplits';

function makeMatch(
  round: number,
  overrides: Partial<PlayerMatchLogItem> & {
    tackles: number;
    clearances: number;
    effective_disposals: number;
    disposals: number;
    statlyZScore: number;
  }
): PlayerMatchLogItem {
  return {
    season: overrides.season ?? 2025,
    round,
    opponent: overrides.opponent ?? 'Carlton',
    statlyZScore: overrides.statlyZScore,
    stats: {
      tackles: overrides.tackles,
      clearances: overrides.clearances,
      effective_disposals: overrides.effective_disposals,
      disposals: overrides.disposals,
      // Deliberately set an unpooled match % to verify pooledRatio is used instead.
      disposal_efficiency: 99,
    },
  };
}

describe('buildPlayerSeasonMatchAnalysis', () => {
  it('computes full-season, post-R13 role-shift, and last-5 splits with volume-pooled DE% and consistency floor/ceiling', () => {
    const earlyRounds = [1, 2, 3, 4, 5].map((round) =>
      makeMatch(round, {
        opponent: 'Essendon',
        tackles: 2,
        clearances: 1,
        effective_disposals: 4,
        disposals: 4, // 100% on tiny volume (4/4)
        statlyZScore: -0.4,
      })
    );
    const lateBreakoutRounds = [15, 16, 17, 18, 19].map((round, index) =>
      makeMatch(round, {
        opponent: index === 4 ? 'Geelong' : 'Sydney',
        tackles: 7,
        clearances: 6,
        effective_disposals: 15,
        disposals: 25, // 60% on heavy midfield volume (15/25)
        statlyZScore: 1.2 + index * 0.2, // 1.2, 1.4, 1.6, 1.8, 2.0 -> mean 1.6
      })
    );

    const analysis = buildPlayerSeasonMatchAnalysis({
      matches: [...earlyRounds, ...lateBreakoutRounds],
      season: 2025,
      categories: ['tackles', 'clearances', 'disposalEffPct'],
    })!;

    expect(analysis.season).toBe(2025);
    expect(analysis.matches[0]?.round).toBe(19);
    expect(analysis.splits.map((s) => s.id)).toEqual(['season', 'secondHalf', 'last5']);

    const fullSeason = analysis.splits[0]!;
    const secondHalf = analysis.splits[1]!;
    const last5 = analysis.splits[2]!;

    // Full season: tackles (5*2 + 5*7)/10 = 4.5, clearances (5*1 + 5*6)/10 = 3.5
    // Pooled DE%: (5*4 + 5*15) / (5*4 + 5*25) = 95 / 145 = 65.5% (NOT average of 100% and 60% = 80%!)
    expect(fullSeason.values).toEqual({
      tackles: 4.5,
      clearances: 3.5,
      disposalEffPct: 65.5,
    });
    expect(fullSeason.avgMatchZ).toBe(0.6); // (-2.0 + 8.0) / 10 = 0.6

    // Post-R13 & Last 5 show the midfield role jump (+1.00 Z vs season!)
    expect(secondHalf.values).toEqual({
      tackles: 7,
      clearances: 6,
      disposalEffPct: 60,
    });
    expect(secondHalf.avgMatchZ).toBe(1.6);
    expect(secondHalf.zDeltaVsSeason).toBe(1);
    expect(last5.zDeltaVsSeason).toBe(1);

    // Consistency: 10 games, 5 positive Z, median between -0.4 and 1.2 = 0.4, best R19 vs Geelong (+2.0), floor (-0.4)
    expect(analysis.consistency).toEqual({
      games: 10,
      medianMatchZ: 0.4,
      positiveZGames: 5,
      scoredZGames: 10,
      bestMatch: { round: 19, opponent: 'Geelong', zScore: 2 },
      floorMatch: { round: 1, opponent: 'Essendon', zScore: -0.4 },
    });

    expect(readSingleMatchCategoryValue(lateBreakoutRounds[0]!, 'disposalEffPct')).toBe(60);
  });

  it('surfaces average TOG%, adds an automatic >=50% TOG split when sub-affected games exist, and supports excluding <50% TOG games', () => {
    const vestMatches = [1, 2].map((round) => ({
      ...makeMatch(round, {
        opponent: 'Hawthorn',
        tackles: 1,
        clearances: 0,
        effective_disposals: 3,
        disposals: 4,
        statlyZScore: -1.4,
      }),
      stats: {
        tackles: 1,
        clearances: 0,
        effective_disposals: 3,
        disposals: 4,
        time_on_ground_percentage: 28,
      },
    }));

    const fullMatches = [3, 4, 5, 6].map((round) => ({
      ...makeMatch(round, {
        opponent: 'Melbourne',
        tackles: 6,
        clearances: 5,
        effective_disposals: 16,
        disposals: 20,
        statlyZScore: 1.3,
      }),
      stats: {
        tackles: 6,
        clearances: 5,
        effective_disposals: 16,
        disposals: 20,
        time_on_ground_percentage: 84,
      },
    }));

    const withVest = buildPlayerSeasonMatchAnalysis({
      matches: [...vestMatches, ...fullMatches],
      season: 2025,
      categories: ['tackles', 'clearances', 'disposalEffPct'],
    })!;

    expect(withVest.subAffectedGames).toBe(2);
    const fullTogSplit = withVest.splits.find((s) => s.id === 'fullTog')!;
    expect(fullTogSplit).toBeDefined();
    expect(fullTogSplit.games).toBe(4);
    expect(fullTogSplit.avgTogPct).toBe(84);
    expect(fullTogSplit.avgMatchZ).toBe(1.3);
    // Season avgMatchZ = (2*-1.4 + 4*1.3) / 6 = 2.4 / 6 = 0.4 -> delta = +0.9
    expect(fullTogSplit.zDeltaVsSeason).toBe(0.9);
    expect(fullTogSplit.values).toEqual({
      tackles: 6,
      clearances: 5,
      disposalEffPct: 80,
    });

    const excluded = buildPlayerSeasonMatchAnalysis({
      matches: [...vestMatches, ...fullMatches],
      season: 2025,
      categories: ['tackles', 'clearances', 'disposalEffPct'],
      excludeSubAffected: true,
    })!;

    expect(excluded.subAffectedGames).toBe(2);
    expect(excluded.consistency.games).toBe(4);
    expect(excluded.consistency.positiveZGames).toBe(4);
    expect(excluded.consistency.floorMatch?.zScore).toBe(1.3);
    expect(excluded.splits[0]?.avgMatchZ).toBe(1.3);
  });
});
