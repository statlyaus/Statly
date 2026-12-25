import { describe, expect, it } from 'vitest';
import { computeSeasonCategoryBaselines, scoreMatchStatlyZ } from '@/server/players/matchStatlyZ';

describe('matchStatlyZ', () => {
  it('computes 9-category Statly Z-scores relative to season baselines including volume-weighted DE%', () => {
    const baselines = computeSeasonCategoryBaselines([
      {
        season: 2026,
        statsJson: {
          goals: 0,
          score_involvements: 2,
          metres_gained: 150,
          contested_possessions: 4,
          clearances: 1,
          tackles: 2,
          intercepts: 2,
          contested_marks: 0,
          effective_disposals: 10,
          disposals: 20, // 50% DE -> impact -4 vs 70% league DE
        },
      },
      {
        season: 2026,
        statsJson: {
          goals: 2,
          score_involvements: 8,
          metres_gained: 450,
          contested_possessions: 12,
          clearances: 7,
          tackles: 6,
          intercepts: 6,
          contested_marks: 2,
          effective_disposals: 18,
          disposals: 20, // 90% DE -> impact +4 vs 70% league DE
        },
      },
    ]);

    const baseline = baselines.get(2026);
    expect(baseline).toBeDefined();

    // Exact league-average game across all 9 categories -> 0.00 Z
    const averageResult = scoreMatchStatlyZ(
      {
        goals: 1,
        score_involvements: 5,
        metres_gained: 300,
        contested_possessions: 8,
        clearances: 4,
        tackles: 4,
        intercepts: 4,
        contested_marks: 1,
        effective_disposals: 14,
        disposals: 20,
      },
      baseline
    );
    expect(averageResult.statlyZScore).toBe(0);
    expect(averageResult.categoriesScored).toBe(9);

    // +1 SD in every category -> +9.00 Z (not a ~100 points-league score)
    const eliteResult = scoreMatchStatlyZ(
      {
        goals: 2,
        score_involvements: 8,
        metres_gained: 450,
        contested_possessions: 12,
        clearances: 7,
        tackles: 6,
        intercepts: 6,
        contested_marks: 2,
        effective_disposals: 18,
        disposals: 20,
      },
      baseline
    );
    expect(eliteResult.statlyZScore).toBe(9);
    expect(eliteResult.categoryZScores.goals).toBe(1);
    expect(eliteResult.categoryZScores.disposalEffPct).toBe(1);

    // -1 SD in every category -> -9.00 Z (negative Z-scores are preserved)
    const quietResult = scoreMatchStatlyZ(
      {
        goals: 0,
        score_involvements: 2,
        metres_gained: 150,
        contested_possessions: 4,
        clearances: 1,
        tackles: 2,
        intercepts: 2,
        contested_marks: 0,
        effective_disposals: 10,
        disposals: 20,
      },
      baseline
    );
    expect(quietResult.statlyZScore).toBe(-9);
    expect(quietResult.categoryZScores.disposalEffPct).toBe(-1);
  });

  it('negates z-scores for LOW_WINS categories when custom directions are supplied', () => {
    const baselines = computeSeasonCategoryBaselines(
      [
        { season: 2026, statsJson: { turnovers: 1 } },
        { season: 2026, statsJson: { turnovers: 5 } },
      ],
      ['turnovers']
    );

    const lowTurnovers = scoreMatchStatlyZ({ turnovers: 1 }, baselines.get(2026), {
      categories: ['turnovers'],
      categoryDirections: { turnovers: 'LOW_WINS' },
    });
    expect(lowTurnovers.categoryZScores.turnovers).toBe(1);
    expect(lowTurnovers.statlyZScore).toBe(1);
  });

  it('returns null when no 9-category stats are reported for a match', () => {
    const baselines = computeSeasonCategoryBaselines([
      { season: 2026, statsJson: { goals: 1, tackles: 4 } },
    ]);
    const result = scoreMatchStatlyZ({ disposals: 15 }, baselines.get(2026));
    expect(result.statlyZScore).toBeNull();
    expect(result.categoriesScored).toBe(0);
  });
});
