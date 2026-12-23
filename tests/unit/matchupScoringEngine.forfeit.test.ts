import { describe, expect, it } from 'vitest';

import { isDoubleForfeit, mirrorForfeit } from '@/lib/leagues/forfeit';
import { mirrorCategoryRows, parseStoredCategoryRows } from '@/server/leagues/matchupReadModel';
import { scoreForfeit, scoreHeadToHeadCategories } from '@/server/leagues/matchupScoringEngine';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

const categories: FantasyCategoryKey[] = ['goals', 'clangers', 'disposalEffPct'];
const categoryDirections = {
  goals: 'HIGH_WINS',
  clangers: 'LOW_WINS',
  disposalEffPct: 'HIGH_WINS',
} as const;
const played = {
  goals: 3,
  clangers: 12,
  effectiveDisposals: 60,
  disposals: 80,
  disposalEffPct: 75,
};

describe('scoreForfeit', () => {
  it('gives the opponent every category, lower-wins ones included, on its real totals', () => {
    const result = scoreForfeit({
      categories,
      categoryDirections,
      totals: played,
      forfeit: 'away',
    });

    expect(result).toMatchObject({
      forfeit: 'away',
      homeCategoryWins: 3,
      awayCategoryWins: 0,
      homeCategoryLosses: 0,
      awayCategoryLosses: 3,
      drawnCategories: 0,
      homeMatchupWin: true,
      awayMatchupWin: false,
      homeMatchupLoss: false,
      awayMatchupLoss: true,
      matchupDraw: false,
    });
    expect(
      result.categories.map((row) => [row.category, row.homeValue, row.awayValue, row.winner])
    ).toEqual([
      ['goals', 3, null, 'home'],
      ['clangers', 12, null, 'home'],
      ['disposalEffPct', 75, null, 'home'],
    ]);
    expect(result.categories.every((row) => row.forfeit === 'away')).toBe(true);
    // The season DE% still counts the opponent's round.
    expect(result.categories[2]).toMatchObject({
      homeRatio: { numerator: 60, denominator: 80 },
      awayRatio: { numerator: 0, denominator: 0 },
    });
  });

  it('puts the opponent on the away side when the home side forfeits', () => {
    const result = scoreForfeit({
      categories,
      categoryDirections,
      totals: played,
      forfeit: 'home',
    });

    expect(result).toMatchObject({
      homeCategoryWins: 0,
      awayCategoryWins: 3,
      homeCategoryLosses: 3,
      homeMatchupLoss: true,
      awayMatchupWin: true,
      awayMatchupLoss: false,
    });
    expect(result.categories[1]).toMatchObject({ homeValue: null, awayValue: 12, winner: 'away' });
  });

  it('gives the opponent a category it has no value in', () => {
    const result = scoreForfeit({ categories, categoryDirections, totals: {}, forfeit: 'away' });

    expect(result.categories[2]).toMatchObject({
      homeValue: null,
      awayValue: null,
      winner: 'home',
    });
    expect(result.homeCategoryWins).toBe(3);
  });

  it('gives both sides a loss in every category when both forfeit, never a draw', () => {
    const result = scoreForfeit({ categories, categoryDirections, totals: {}, forfeit: 'both' });

    expect(result).toMatchObject({
      homeCategoryWins: 0,
      awayCategoryWins: 0,
      homeCategoryLosses: 3,
      awayCategoryLosses: 3,
      drawnCategories: 0,
      homeMatchupWin: false,
      awayMatchupWin: false,
      homeMatchupLoss: true,
      awayMatchupLoss: true,
      matchupDraw: false,
    });
    expect(result.categories.every((row) => row.homeValue === null && row.awayValue === null)).toBe(
      true
    );
  });
});

describe('a side with no players in an ordinary comparison', () => {
  it('has no values, so a zero never wins it a lower-wins category', () => {
    const result = scoreHeadToHeadCategories({
      categories: ['goals', 'clangers'],
      categoryDirections,
      homeTotals: { goals: 0, clangers: 12 },
      awayTotals: null,
      scoringMode: 'H2H_EACH_CATEGORY',
    });

    expect(result.categories.map((row) => [row.awayValue, row.winner])).toEqual([
      [null, 'home'],
      [null, 'home'],
    ]);
  });

  it('keeps the loss flags of a normal result in step with the wins', () => {
    const result = scoreHeadToHeadCategories({
      categories: ['goals', 'clangers'],
      categoryDirections,
      homeTotals: { goals: 2, clangers: 1 },
      awayTotals: { goals: 1, clangers: 1 },
      scoringMode: 'H2H_EACH_CATEGORY',
    });

    expect(result).toMatchObject({
      homeCategoryLosses: 0,
      awayCategoryLosses: 1,
      homeMatchupLoss: false,
      awayMatchupLoss: true,
    });
    expect(result.forfeit).toBeUndefined();
    expect(result.categories[0]).not.toHaveProperty('forfeit');
  });
});

describe('the stored forfeit mark', () => {
  const rows = scoreForfeit({
    categories,
    categoryDirections,
    totals: played,
    forfeit: 'away',
  }).categories;

  it('survives being stored and read', () => {
    expect(parseStoredCategoryRows(JSON.parse(JSON.stringify(rows)))).toEqual(rows);
  });

  it('swaps sides when the rows are mirrored for the away team', () => {
    const mirrored = parseStoredCategoryRows(JSON.parse(JSON.stringify(mirrorCategoryRows(rows))));

    expect(mirrored.every((row) => row.forfeit === 'home')).toBe(true);
    expect(mirrored[1]).toMatchObject({ homeValue: null, awayValue: 12, winner: 'away' });
    expect(mirrorForfeit('both')).toBe('both');
  });

  it('ignores anything that is not a known mark', () => {
    expect(
      parseStoredCategoryRows([{ category: 'goals', forfeit: 'neither' }])[0]
    ).not.toHaveProperty('forfeit');
  });
});

describe('isDoubleForfeit', () => {
  const both = {
    status: 'FINAL',
    homeMemberId: 'a',
    awayMemberId: 'b',
    winnerMemberId: null,
    homeCategoryWins: 0,
    awayCategoryWins: 0,
    drawnCategories: 0,
  };

  it('is a final matchup nobody won, lost or drew a category in', () => {
    expect(isDoubleForfeit(both)).toBe(true);
    expect(isDoubleForfeit({ ...both, drawnCategories: 9 })).toBe(false);
    expect(isDoubleForfeit({ ...both, homeCategoryWins: 9, winnerMemberId: 'a' })).toBe(false);
    expect(isDoubleForfeit({ ...both, status: 'SCHEDULED' })).toBe(false);
    expect(isDoubleForfeit({ ...both, awayMemberId: null })).toBe(false);
  });
});
