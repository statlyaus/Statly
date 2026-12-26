import { normalizeCategoryDirections } from '@/lib/leagues/categoryDirections';
import {
  categoryAggregation,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

export type CategoryPresetId =
  | 'statly_standard'
  | 'full_field_ruck'
  | 'trench_warfare'
  | 'attack_and_territory'
  | 'two_way_chess'
  | 'classic_box_score';

export interface PresetLineProfile {
  FWD: number;
  MID: number;
  DEF: number;
  RUC: number;
}

export interface CategoryPreset {
  id: CategoryPresetId;
  name: string;
  badge?: string;
  tagline: string;
  boostedSummary: string;
  categories: readonly FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  lineProfile: PresetLineProfile;
}

export const CATEGORY_PRESETS: readonly CategoryPreset[] = [
  {
    id: 'statly_standard',
    name: 'Statly Standard',
    badge: 'Recommended',
    tagline: 'Modern impact footy — every line matters and clean ball use beats cheap touches.',
    boostedSummary:
      'Rewards intercept defenders, line-breaking wingers, contested mids, and clean ball users.',
    categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
    categoryDirections: {},
    lineProfile: { FWD: 26, MID: 32, DEF: 24, RUC: 18 },
  },
  {
    id: 'full_field_ruck',
    name: 'Full-Field Ruck',
    tagline: 'Statly Standard with pure tap rucks elevated into early-round difference-makers.',
    boostedSummary:
      'Turns elite tap rucks into Round 1–2 anchors while keeping every other line balanced.',
    categories: [
      'goals',
      'scoreInvolvements',
      'metresGained',
      'contestedPossessions',
      'tackles',
      'intercepts',
      'contestedMarks',
      'hitouts',
      'disposalEffPct',
    ],
    categoryDirections: {},
    lineProfile: { FWD: 24, MID: 24, DEF: 24, RUC: 28 },
  },
  {
    id: 'trench_warfare',
    name: 'Trench Warfare',
    tagline: 'Contested footy, spoils, and turnovers hurt — NBA 9-cat intensity.',
    boostedSummary:
      'Boosts key spoil defenders (1%) and disciplined contested bulls while punishing high-turnover volume.',
    categories: [
      'goals',
      'scoreInvolvements',
      'contestedPossessions',
      'clearances',
      'tackles',
      'intercepts',
      'onePercenters',
      'contestedMarks',
      'turnovers',
    ],
    categoryDirections: { turnovers: 'LOW_WINS' },
    lineProfile: { FWD: 24, MID: 28, DEF: 30, RUC: 18 },
  },
  {
    id: 'attack_and_territory',
    name: 'Attack & Territory',
    tagline: 'Pure highlights and forward momentum — zero percentages, zero negative stats.',
    boostedSummary:
      'Rewards goal creators, line-breakers, and scoreboard threats — higher always wins.',
    categories: [
      'goals',
      'goalAssists',
      'scoreInvolvements',
      'inside50s',
      'metresGained',
      'clearances',
      'tackles',
      'contestedMarks',
      'effectiveDisposals',
    ],
    categoryDirections: {},
    lineProfile: { FWD: 36, MID: 34, DEF: 16, RUC: 14 },
  },
  {
    id: 'two_way_chess',
    name: 'Two-Way Chess',
    tagline: 'Precision over volume — clean disposal, defensive structure, and punishing clangers.',
    boostedSummary:
      'Elevates surgical kickers, intercept backs, and disciplined defenders over messy accumulators.',
    categories: [
      'goals',
      'goalAssists',
      'metresGained',
      'tackles',
      'intercepts',
      'rebound50s',
      'onePercenters',
      'disposalEffPct',
      'clangers',
    ],
    categoryDirections: { clangers: 'LOW_WINS' },
    lineProfile: { FWD: 24, MID: 22, DEF: 40, RUC: 14 },
  },
  {
    id: 'classic_box_score',
    name: 'Classic Box Score',
    tagline: 'Traditional AFL box-score staples with a pooled disposal efficiency check.',
    boostedSummary:
      'Familiar kicks, handballs, marks, tackles, and hitouts — with DE% stopping junk touches.',
    categories: [
      'goals',
      'kicks',
      'handballs',
      'marks',
      'tackles',
      'hitouts',
      'clearances',
      'inside50s',
      'disposalEffPct',
    ],
    categoryDirections: {},
    lineProfile: { FWD: 22, MID: 36, DEF: 18, RUC: 24 },
  },
];

const PRESET_BY_ID: Record<CategoryPresetId, CategoryPreset> = Object.fromEntries(
  CATEGORY_PRESETS.map((preset) => [preset.id, preset])
) as Record<CategoryPresetId, CategoryPreset>;

export function getCategoryPreset(id: CategoryPresetId): CategoryPreset {
  return PRESET_BY_ID[id];
}

export function matchCategoryPreset(
  categories: readonly FantasyCategoryKey[],
  directions?: Partial<Record<FantasyCategoryKey, CategoryDirection>>
): CategoryPreset | null {
  const inputSet = new Set(categories);
  const inputDirections = normalizeCategoryDirections(categories, directions);

  for (const preset of CATEGORY_PRESETS) {
    if (preset.categories.length !== inputSet.size) continue;
    if (!preset.categories.every((cat) => inputSet.has(cat))) continue;

    const presetDirections = normalizeCategoryDirections(
      preset.categories,
      preset.categoryDirections
    );
    const sameDirections = preset.categories.every(
      (cat) => inputDirections[cat] === presetDirections[cat]
    );
    if (sameDirections) return preset;
  }

  return null;
}

export interface PresetRecommenderAnswers {
  experience: 'points' | 'categories';
  riskStyle: 'counting' | 'balanced_ratio' | 'punish_errors';
  ruckRole: 'around_ground' | 'hitouts';
}

/**
 * Asking for hitouts is asking for one category, so it decides first: every other preset leaves
 * hitouts out. No preset scores both hitouts and an error category; the two with hitouts score
 * disposal efficiency, and the higher total wins every category in them.
 */
export function recommendCategoryPreset(answers: PresetRecommenderAnswers): CategoryPresetId {
  if (answers.ruckRole === 'hitouts') {
    return answers.experience === 'categories' ? 'full_field_ruck' : 'classic_box_score';
  }
  if (answers.riskStyle === 'counting') {
    return 'attack_and_territory';
  }
  if (answers.riskStyle === 'punish_errors') {
    return answers.experience === 'categories' ? 'trench_warfare' : 'two_way_chess';
  }
  return 'statly_standard';
}

export interface PresetDiff {
  added: FantasyCategoryKey[];
  removed: FantasyCategoryKey[];
}

export function diffPresetFromStandard(preset: CategoryPreset): PresetDiff {
  const standardSet = new Set<FantasyCategoryKey>(REAL_DATA_NINE_CATEGORY_PRESET);
  const presetSet = new Set<FantasyCategoryKey>(preset.categories);

  return {
    added: preset.categories.filter((cat) => !standardSet.has(cat)),
    removed: REAL_DATA_NINE_CATEGORY_PRESET.filter((cat) => !presetSet.has(cat)),
  };
}

export interface CategoryBalanceWarning {
  code: 'no_defence' | 'all_counting' | 'multiple_low_wins';
  message: string;
}

const DEFENSIVE_SPECIALIST_CATEGORIES = new Set<FantasyCategoryKey>([
  'intercepts',
  'rebound50s',
  'onePercenters',
  'contestedMarks',
]);

export function evaluateCustomCategoryBalance(
  categories: readonly FantasyCategoryKey[],
  directions?: Partial<Record<FantasyCategoryKey, CategoryDirection>>
): CategoryBalanceWarning[] {
  const warnings: CategoryBalanceWarning[] = [];
  const normalizedDirections = normalizeCategoryDirections(categories, directions);

  const hasDefence = categories.some((cat) => DEFENSIVE_SPECIALIST_CATEGORIES.has(cat));
  if (!hasDefence) {
    warnings.push({
      code: 'no_defence',
      message:
        'No defensive-specialist category selected — consider Intercepts, Rebound 50s, or One Percenters so defenders stay valuable.',
    });
  }

  const lowWinsCount = categories.filter((cat) => normalizedDirections[cat] === 'LOW_WINS').length;
  const hasRatio = categories.some((cat) => categoryAggregation(cat).kind === 'ratio');

  if (!hasRatio && lowWinsCount === 0) {
    warnings.push({
      code: 'all_counting',
      message:
        'All selected categories are pure counting stats — adding Disposal Efficiency % or Turnovers (lower wins) rewards efficiency.',
    });
  }

  if (lowWinsCount >= 2) {
    warnings.push({
      code: 'multiple_low_wins',
      message:
        'Two or more lower-wins categories selected — great for strategy, though managers may bench late-round players to protect leads.',
    });
  }

  return warnings;
}
