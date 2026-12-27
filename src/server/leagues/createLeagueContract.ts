import { parseLeagueFormat } from '@/lib/leagueFormatOptions';
import { containsObjectionableWord } from '@/server/moderation/objectionableWords';
import {
  FANTASY_CATEGORIES,
  isFantasyCategoryKey,
  isSelectableFantasyCategory,
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import {
  LEAGUE_CONSTRAINTS,
  type CategoryDirection,
  type LeagueFixtureGenerationMode,
  type LeagueFormat,
  type LeagueScoringMode,
} from '@/types/leagues';

import { normalizeCategoryDirections } from './categoryDirections';
import { DEFAULT_ACTIVE_LINEUP_SLOTS, normalizeLineupSlots } from './lineupSettings';
import type { LineupSlotSettings } from './scoringTypes';

export interface CreateLeagueInput {
  name?: string;
  maxTeams?: number;
  teamCount?: number;
  categories?: FantasyCategoryKey[];
  scoringFormat?: string;
  privacy?: string;
  type?: string;
  visibility?: string;
  timeZone?: string;
  scoringMode?: LeagueScoringMode;
  fixtureGenerationMode?: LeagueFixtureGenerationMode;
  leagueFormat?: LeagueFormat;
  keeperCount?: number;
  lineupSlots?: Partial<LineupSlotSettings>;
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
}

export interface NormalizedCreateLeagueInput {
  name: string;
  maxTeams: number;
  categories: FantasyCategoryKey[];
  visibility: 'PUBLIC' | 'PRIVATE';
  timeZone: string;
  scoringMode: LeagueScoringMode;
  fixtureGenerationMode: LeagueFixtureGenerationMode;
  /** The Bloodsucker member is chosen later, in settings, once managers have joined. */
  leagueFormat: LeagueFormat;
  keeperCount: number;
  lineupSlots: LineupSlotSettings;
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
}

export type LeagueValidation<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * League names are 3-50 characters after trimming, on create and on every later edit. They name
 * teams too ("<league> Team 2"), so they meet the same wording rule.
 */
export function validateLeagueName(name: string): LeagueValidation<string> {
  const trimmed = name.trim();
  const { minLength, maxLength } = LEAGUE_CONSTRAINTS.name;
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    return { ok: false, error: `League name must be ${minLength}-${maxLength} characters` };
  }
  if (containsObjectionableWord(trimmed)) {
    return {
      ok: false,
      error: 'That league name has a word Statly does not allow. Choose another name.',
    };
  }
  return { ok: true, value: trimmed };
}

/**
 * A league scores 3-10 known, selectable categories. Unknown keys are rejected rather than dropped,
 * so a typo never silently becomes a different category set; a display-only stat (time on ground %)
 * is rejected by name.
 */
export function validateLeagueCategories(value: unknown): LeagueValidation<FantasyCategoryKey[]> {
  if (!Array.isArray(value) || value.some((key) => !isFantasyCategoryKey(key))) {
    return { ok: false, error: 'One or more scoring categories are invalid' };
  }
  const unselectable = (value as FantasyCategoryKey[]).find(
    (key) => !isSelectableFantasyCategory(key)
  );
  if (unselectable) {
    return {
      ok: false,
      error: `${FANTASY_CATEGORIES[unselectable].label} is not a scoring category`,
    };
  }
  const categories = normalizeFantasyCategoryKeys(value, []);
  const { min, max } = LEAGUE_CONSTRAINTS.categories;
  if (categories.length < min || categories.length > max) {
    return { ok: false, error: `Select ${min}-${max} scoring categories` };
  }
  return { ok: true, value: categories };
}

/** An IANA time zone name the runtime recognises, such as `Australia/Melbourne`. */
export function isSupportedTimeZone(value: string): boolean {
  if (!value.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value.trim() });
    return true;
  } catch {
    return false;
  }
}

function normalizeTimeZone(timeZone: unknown): string {
  if (typeof timeZone !== 'string' || !isSupportedTimeZone(timeZone)) {
    return 'UTC';
  }
  return timeZone.trim();
}

export function normalizeCreateLeagueInput(input: CreateLeagueInput): NormalizedCreateLeagueInput {
  const maxTeams = input.maxTeams ?? input.teamCount ?? 12;
  const categories = input.categories?.length
    ? input.categories
    : [...REAL_DATA_NINE_CATEGORY_PRESET];
  const scoringMode =
    input.scoringMode === 'H2H_MOST_CATEGORIES' ? 'H2H_MOST_CATEGORIES' : 'H2H_EACH_CATEGORY';
  const fixtureGenerationMode = input.fixtureGenerationMode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC';
  const leagueFormat = parseLeagueFormat(input.leagueFormat);
  const visibility =
    (input.visibility ?? input.privacy ?? input.type ?? 'private').toLowerCase() === 'public'
      ? 'PUBLIC'
      : 'PRIVATE';

  return {
    name: typeof input.name === 'string' ? input.name.trim() : '',
    maxTeams,
    categories,
    visibility,
    timeZone: normalizeTimeZone(input.timeZone),
    scoringMode,
    fixtureGenerationMode,
    leagueFormat,
    keeperCount: typeof input.keeperCount === 'number' ? input.keeperCount : 0,
    lineupSlots: input.lineupSlots
      ? normalizeLineupSlots(input.lineupSlots)
      : DEFAULT_ACTIVE_LINEUP_SLOTS,
    categoryDirections: normalizeCategoryDirections(categories, input.categoryDirections),
  };
}

export { normalizeCreateLeagueResponse } from '@/lib/leagues/createLeagueResponse';
