import { describe, expect, it } from 'vitest';
import { computeSeasonCategoryBaselines, scoreMatchStatlyZ } from '@/server/players/matchStatlyZ';

describe('matchStatlyZ', () => {
  it('computes 9-category Statly Z-scores relative to season baselines rather than points totals', () => {
    const baselines = computeSeasonCategoryBaselines([
      {
        season: 2026,
        statsJson: {
          goals: 0,
          tackles: 2,
          inside_50s: 1,
          intercepts: 2,
          contested_marks: 0,
          rebound_50s: 1,
          contested_possessions: 4,
          effective_disposals: 8,
          score_involvements: 2,
        },
      },
      {
        season: 2026,
        statsJson: {
          goals: 2,
          tackles: 6,
          inside_50s: 5,
          intercepts: 6,
          contested_marks: 2,
          rebound_50s: 5,
          contested_possessions: 12,
          effective_disposals: 20,
          score_involvements: 8,
        },
      },
    ]);

    const baseline = baselines.get(2026);
    expect(baseline).toBeDefined();

    // Exact league-average game across all 9 categories -> 0.00 Z
    const averageResult = scoreMatchStatlyZ(
      {
        goals: 1,
        tackles: 4,
        inside_50s: 3,
        intercepts: 4,
        contested_marks: 1,
        rebound_50s: 3,
        contested_possessions: 8,
        effective_disposals: 14,
        score_involvements: 5,
      },
      baseline
    );
    expect(averageResult.statlyZScore).toBe(0);
    expect(averageResult.categoriesScored).toBe(9);

    // +1 SD in every category -> +9.00 Z (not a ~100 points-league score)
    const eliteResult = scoreMatchStatlyZ(
      {
        goals: 2,
        tackles: 6,
        inside_50s: 5,
        intercepts: 6,
        contested_marks: 2,
        rebound_50s: 5,
        contested_possessions: 12,
        effective_disposals: 20,
        score_involvements: 8,
      },
      baseline
    );
    expect(eliteResult.statlyZScore).toBe(9);
    expect(eliteResult.categoryZScores.goals).toBe(1);
    expect(eliteResult.categoryZScores.intercepts).toBe(1);

    // -1 SD in every category -> -9.00 Z (negative Z-scores are preserved)
    const quietResult = scoreMatchStatlyZ(
      {
        goals: 0,
        tackles: 2,
        inside_50s: 1,
        intercepts: 2,
        contested_marks: 0,
        rebound_50s: 1,
        contested_possessions: 4,
        effective_disposals: 8,
        score_involvements: 2,
      },
      baseline
    );
    expect(quietResult.statlyZScore).toBe(-9);
    expect(quietResult.categoryZScores.goals).toBe(-1);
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
