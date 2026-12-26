import { describe, expect, it } from 'vitest';

import {
  CATEGORY_PRESETS,
  evaluateCustomCategoryBalance,
  getCategoryPreset,
  matchCategoryPreset,
  recommendCategoryPreset,
} from '@/lib/leagues/categoryPresets';
import { validateLeagueCategories } from '@/server/leagues/createLeagueContract';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

describe('categoryPresets', () => {
  it('defines six valid 9-category presets and keeps statly_standard aligned with the default preset', () => {
    expect(CATEGORY_PRESETS).toHaveLength(6);

    for (const preset of CATEGORY_PRESETS) {
      expect(preset.categories).toHaveLength(9);
      const validation = validateLeagueCategories([...preset.categories]);
      expect(validation.ok).toBe(true);
    }

    const standard = getCategoryPreset('statly_standard');
    expect(standard.categories).toEqual([...REAL_DATA_NINE_CATEGORY_PRESET]);
  });

  it('matches a league category and direction configuration back to its preset regardless of order', () => {
    const trench = getCategoryPreset('trench_warfare');
    const reversed = [...trench.categories].reverse();

    expect(matchCategoryPreset(reversed, { turnovers: 'LOW_WINS' })?.id).toBe('trench_warfare');
    // Flipping turnovers back to HIGH_WINS makes it a custom configuration rather than Trench Warfare.
    expect(matchCategoryPreset(reversed, { turnovers: 'HIGH_WINS' })).toBeNull();
    expect(matchCategoryPreset(['goals', 'tackles', 'clearances'], {})).toBeNull();
  });

  it('recommends the matching preset from the three plain-English admin questions', () => {
    expect(
      recommendCategoryPreset({
        experience: 'points',
        riskStyle: 'balanced_ratio',
        ruckRole: 'around_ground',
      })
    ).toBe('statly_standard');

    expect(
      recommendCategoryPreset({
        experience: 'points',
        riskStyle: 'balanced_ratio',
        ruckRole: 'hitouts',
      })
    ).toBe('classic_box_score');

    expect(
      recommendCategoryPreset({
        experience: 'categories',
        riskStyle: 'balanced_ratio',
        ruckRole: 'hitouts',
      })
    ).toBe('full_field_ruck');

    expect(
      recommendCategoryPreset({
        experience: 'points',
        riskStyle: 'counting',
        ruckRole: 'around_ground',
      })
    ).toBe('attack_and_territory');

    expect(
      recommendCategoryPreset({
        experience: 'categories',
        riskStyle: 'punish_errors',
        ruckRole: 'around_ground',
      })
    ).toBe('trench_warfare');

    expect(
      recommendCategoryPreset({
        experience: 'points',
        riskStyle: 'punish_errors',
        ruckRole: 'around_ground',
      })
    ).toBe('two_way_chess');
  });

  it.each([
    ['points', 'classic_box_score'],
    ['categories', 'full_field_ruck'],
  ] as const)(
    'recommends a preset that scores hitouts whenever a %s league asks for them',
    (experience, presetId) => {
      for (const riskStyle of ['counting', 'balanced_ratio', 'punish_errors'] as const) {
        const recommended = recommendCategoryPreset({ experience, riskStyle, ruckRole: 'hitouts' });
        expect(recommended).toBe(presetId);
        expect(getCategoryPreset(recommended).categories).toContain('hitouts');
      }
    }
  );

  it('flags missing defensive categories, all-counting builds, and multiple LOW_WINS stats', () => {
    const allAttackWarnings = evaluateCustomCategoryBalance(
      ['goals', 'goalAssists', 'inside50s', 'scoreInvolvements', 'clearances', 'kicks'],
      {}
    );
    expect(allAttackWarnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['no_defence', 'all_counting'])
    );

    const multiLowWarnings = evaluateCustomCategoryBalance(
      ['goals', 'intercepts', 'turnovers', 'clangers', 'tackles'],
      { turnovers: 'LOW_WINS', clangers: 'LOW_WINS' }
    );
    expect(multiLowWarnings.map((w) => w.code)).toContain('multiple_low_wins');

    const standardWarnings = evaluateCustomCategoryBalance(
      [...getCategoryPreset('statly_standard').categories],
      getCategoryPreset('statly_standard').categoryDirections
    );
    expect(standardWarnings).toEqual([]);
  });
});
