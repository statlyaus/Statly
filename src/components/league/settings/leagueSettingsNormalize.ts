import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import {
  isLeagueScoringMode,
  type CategoryDirection,
  type League,
  type LeagueFixtureGenerationMode,
  type LeagueLineupSlotSettings,
  type LeagueScoringMode,
} from '@/types/leagues';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  DEFAULT_DRAFT_POSITION_LIMITS,
  maxPositionLimit,
  POSITION_LIMIT_KEYS,
  type DraftPickOrderMode,
  type DraftPositionLimits,
  type PositionLimitKey,
} from '@/lib/draftSettings';
import { parseLeagueFormat } from '@/lib/leagueFormatOptions';
import { isValidTimeZone } from '@/lib/timezone';
import {
  isRecord,
  LEAGUE_CATEGORY_PRESET,
  normalizeFantasyCategoryList,
} from '../leagueTabPanelUtils';
import type { LeagueFormatSettingsValue } from './ScoringSettingsPanel';

export type LeagueSettingsDraftType = 'snake' | 'linear';
/** Non-FAAB waivers always run in rolling priority order. */
export type LeagueSettingsWaiverRule = 'rolling';

export interface LeagueSettingsResponse {
  // The season these settings were loaded in; the server refuses a save from an earlier one.
  seasonId: string | null;
  league: {
    id: string;
    name: string;
    code: string;
    maxTeams: number;
    locked: boolean;
  };
  scoring: {
    scoringFormat: 'nine-category';
    categories: FantasyCategoryKey[];
    scoringMode: LeagueScoringMode;
    fixtureGenerationMode: LeagueFixtureGenerationMode;
    lineupSlots: LeagueLineupSlotSettings;
    categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
    scoringSettingsLockedAt: string | null;
  };
  // League format (Bloodsucker, epic #1275); locks with the draft structure.
  format: LeagueFormatSettingsValue;
  // Why scoring or draft structure can no longer change; null while it is still editable.
  locks: {
    scoring: string | null;
    draftStructure: string | null;
  };
  roster: {
    rosterSize: number;
    benchSize: number;
    positionLimits: DraftPositionLimits;
  };
  draft: {
    // Blank when no draft is scheduled; the settings service clears the start time on a blank.
    draftDate: string;
    draftType: LeagueSettingsDraftType;
    timePerPick: number;
    overnightPauseStartHour: number | null;
    overnightPauseEndHour: number | null;
    keeperCount: number;
    keeperLockAt: string | null;
    pickOrder: DraftPickOrderMode;
    timeZone: string;
  };
  waiver: {
    waiverRule: LeagueSettingsWaiverRule;
    // FAAB budget per member; null means the league uses waiver priority order.
    faabBudget: number | null;
  };
}

export type LeagueSettingsMessage = {
  type: 'success' | 'error';
  text: string;
};

export const POSITION_LIMIT_LABELS: Record<PositionLimitKey, string> = {
  DEF: 'Defenders',
  MID: 'Midfielders',
  RUC: 'Rucks',
  FWD: 'Forwards',
  BENCH: 'Bench',
};

const DEFAULT_LINEUP_SLOTS: LeagueLineupSlotSettings = {
  FWD: 5,
  DEF: 5,
  MID: 5,
  RUC: 1,
  UTIL: 3,
};

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asDraftType(value: unknown, fallback: LeagueSettingsDraftType): LeagueSettingsDraftType {
  return String(value ?? fallback).toLowerCase() === 'linear' ? 'linear' : 'snake';
}

function asPickOrder(value: unknown, fallback: DraftPickOrderMode): DraftPickOrderMode {
  return String(value ?? fallback).toLowerCase() === 'manual' ? 'manual' : 'random';
}

function normalizeLineupSlotSettings(value: unknown): LeagueLineupSlotSettings {
  const source = isRecord(value) ? value : {};
  return {
    FWD: asNumber(source.FWD, DEFAULT_LINEUP_SLOTS.FWD),
    DEF: asNumber(source.DEF, DEFAULT_LINEUP_SLOTS.DEF),
    MID: asNumber(source.MID, DEFAULT_LINEUP_SLOTS.MID),
    RUC: asNumber(source.RUC, DEFAULT_LINEUP_SLOTS.RUC),
    UTIL: asNumber(source.UTIL, DEFAULT_LINEUP_SLOTS.UTIL),
  };
}

function normalizeCategoryDirectionSettings(
  categories: readonly FantasyCategoryKey[],
  value: unknown
): Partial<Record<FantasyCategoryKey, CategoryDirection>> {
  const source = isRecord(value) ? value : {};
  return Object.fromEntries(
    categories.map((category) => [
      category,
      source[category] === 'LOW_WINS' ? 'LOW_WINS' : 'HIGH_WINS',
    ])
  ) as Partial<Record<FantasyCategoryKey, CategoryDirection>>;
}

function normalizePositionLimits(value: unknown): DraftPositionLimits {
  const source = isRecord(value) ? value : {};
  return POSITION_LIMIT_KEYS.reduce<DraftPositionLimits>((limits, key) => {
    const parsed = asNumber(source[key], DEFAULT_DRAFT_POSITION_LIMITS[key]);
    limits[key] = Math.max(0, Math.min(parsed, maxPositionLimit(key)));
    return limits;
  }, {} as DraftPositionLimits);
}

export function createFallbackLeagueSettings(league: League): LeagueSettingsResponse {
  return {
    seasonId: null,
    league: {
      id: league.id,
      name: league.name,
      code: league.code,
      maxTeams: league.maxTeams,
      locked: false,
    },
    scoring: {
      scoringFormat: 'nine-category',
      categories: league.categories?.length ? league.categories : [...LEAGUE_CATEGORY_PRESET],
      scoringMode: league.scoringMode ?? 'H2H_EACH_CATEGORY',
      fixtureGenerationMode: league.fixtureGenerationMode ?? 'AUTOMATIC',
      lineupSlots: league.lineupSlots ?? DEFAULT_LINEUP_SLOTS,
      categoryDirections: normalizeCategoryDirectionSettings(
        league.categories?.length ? league.categories : LEAGUE_CATEGORY_PRESET,
        league.categoryDirections
      ),
      scoringSettingsLockedAt: league.scoringSettingsLockedAt ?? null,
    },
    locks: { scoring: null, draftStructure: null },
    format: {
      leagueFormat: league.leagueFormat ?? 'STANDARD',
      bloodsuckerMemberId: null,
      candidates: [],
    },
    roster: {
      rosterSize: 18,
      benchSize: DEFAULT_DRAFT_POSITION_LIMITS.BENCH,
      positionLimits: { ...DEFAULT_DRAFT_POSITION_LIMITS },
    },
    draft: {
      draftDate: league.draftDate ?? '',
      draftType: league.draftType ?? 'snake',
      timePerPick: 120,
      overnightPauseStartHour: null,
      overnightPauseEndHour: null,
      keeperCount: 0,
      keeperLockAt: null,
      pickOrder: league.pickOrder ?? 'random',
      timeZone: 'Australia/Melbourne',
    },
    waiver: {
      waiverRule: 'rolling',
      faabBudget: null,
    },
  };
}

function normalizeLeagueFormatSettings(
  value: unknown,
  fallback: LeagueFormatSettingsValue
): LeagueFormatSettingsValue {
  const source = isRecord(value) ? value : {};
  return {
    leagueFormat: parseLeagueFormat(source.leagueFormat, fallback.leagueFormat),
    bloodsuckerMemberId:
      typeof source.bloodsuckerMemberId === 'string' ? source.bloodsuckerMemberId : null,
    candidates: Array.isArray(source.candidates)
      ? source.candidates.filter(
          (candidate): candidate is LeagueFormatSettingsValue['candidates'][number] =>
            isRecord(candidate) &&
            typeof candidate.memberId === 'string' &&
            typeof candidate.teamName === 'string'
        )
      : [],
  };
}

export function normalizeLeagueSettingsPayload(
  value: unknown,
  league: League
): LeagueSettingsResponse {
  const fallback = createFallbackLeagueSettings(league);
  const source = isRecord(value) ? value : {};
  const leagueSource = isRecord(source.league) ? source.league : {};
  const rosterSource = isRecord(source.roster) ? source.roster : {};
  const scoringSource = isRecord(source.scoring) ? source.scoring : {};
  const draftSource = isRecord(source.draft) ? source.draft : {};
  const waiverSource = isRecord(source.waiver) ? source.waiver : {};
  const locksSource = isRecord(source.locks) ? source.locks : {};

  return {
    seasonId: typeof source.seasonId === 'string' ? source.seasonId : null,
    league: {
      id: league.id,
      name: asString(leagueSource.name, fallback.league.name),
      code: asString(leagueSource.code, fallback.league.code),
      maxTeams: asNumber(leagueSource.maxTeams, fallback.league.maxTeams),
      locked: Boolean(leagueSource.locked ?? fallback.league.locked),
    },
    scoring: {
      scoringFormat: 'nine-category',
      categories: normalizeFantasyCategoryList(
        scoringSource.categories,
        fallback.scoring.categories
      ),
      scoringMode: isLeagueScoringMode(scoringSource.scoringMode)
        ? scoringSource.scoringMode
        : fallback.scoring.scoringMode,
      fixtureGenerationMode:
        scoringSource.fixtureGenerationMode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC',
      lineupSlots: normalizeLineupSlotSettings(scoringSource.lineupSlots),
      categoryDirections: normalizeCategoryDirectionSettings(
        normalizeFantasyCategoryList(scoringSource.categories, fallback.scoring.categories),
        scoringSource.categoryDirections
      ),
      scoringSettingsLockedAt:
        typeof scoringSource.scoringSettingsLockedAt === 'string'
          ? scoringSource.scoringSettingsLockedAt
          : null,
    },
    format: normalizeLeagueFormatSettings(source.format, fallback.format),
    locks: {
      scoring: typeof locksSource.scoring === 'string' ? locksSource.scoring : null,
      draftStructure:
        typeof locksSource.draftStructure === 'string' ? locksSource.draftStructure : null,
    },
    roster: {
      rosterSize: asNumber(rosterSource.rosterSize, fallback.roster.rosterSize),
      benchSize: asNumber(rosterSource.benchSize, fallback.roster.benchSize),
      positionLimits: normalizePositionLimits(rosterSource.positionLimits),
    },
    draft: {
      // Null is the server saying no draft is scheduled; the page's league can still hold an old date.
      draftDate:
        draftSource.draftDate === null
          ? ''
          : asString(draftSource.draftDate, fallback.draft.draftDate),
      draftType: asDraftType(draftSource.draftType, fallback.draft.draftType),
      timePerPick: asNumber(draftSource.timePerPick, fallback.draft.timePerPick),
      overnightPauseStartHour:
        typeof draftSource.overnightPauseStartHour === 'number'
          ? draftSource.overnightPauseStartHour
          : null,
      overnightPauseEndHour:
        typeof draftSource.overnightPauseEndHour === 'number'
          ? draftSource.overnightPauseEndHour
          : null,
      keeperCount: Math.max(0, asNumber(draftSource.keeperCount, fallback.draft.keeperCount)),
      keeperLockAt:
        typeof draftSource.keeperLockAt === 'string' && draftSource.keeperLockAt.trim()
          ? draftSource.keeperLockAt
          : null,
      pickOrder: asPickOrder(draftSource.pickOrder, fallback.draft.pickOrder),
      timeZone: asString(draftSource.timeZone, fallback.draft.timeZone),
    },
    waiver: {
      waiverRule: 'rolling',
      faabBudget: typeof waiverSource.faabBudget === 'number' ? waiverSource.faabBudget : null,
    },
  };
}

function changedFields<T extends object>(before: T, after: T): Partial<T> {
  const keys = Object.keys(after) as (keyof T)[];
  return Object.fromEntries(
    keys
      .filter((key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]))
      .map((key) => [key, after[key]])
  ) as Partial<T>;
}

/**
 * The save for a form that loaded `before` and now holds `after`: only what changed. The settings
 * route leaves a missing field as it is stored, so nothing the form did not touch is written back.
 */
export function changedLeagueSettings(
  before: LeagueSettingsResponse,
  after: LeagueSettingsResponse
): Record<string, unknown> {
  const { overnightPauseStartHour, overnightPauseEndHour } = after.draft;
  const draft = changedFields(before.draft, after.draft);
  // The route checks the overnight pause as a pair.
  const pauseChanged = 'overnightPauseStartHour' in draft || 'overnightPauseEndHour' in draft;
  return {
    seasonId: after.seasonId,
    league: changedFields(before.league, after.league),
    scoring: changedFields(before.scoring, after.scoring),
    format: changedFields(before.format, after.format),
    roster: changedFields(before.roster, after.roster),
    draft: {
      ...draft,
      ...(pauseChanged ? { overnightPauseStartHour, overnightPauseEndHour } : {}),
    },
    waiver: changedFields(before.waiver, after.waiver),
  };
}

export function toDateTimeLocalValue(value: string, timeZone?: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  if (timeZone && isValidTimeZone(timeZone)) {
    return formatInTimeZone(parsed, timeZone, "yyyy-MM-dd'T'HH:mm");
  }
  return parsed.toISOString().slice(0, 16);
}

export function fromDateTimeLocalValue(value: string, timeZone?: string): string {
  if (!value) return '';
  if (timeZone && isValidTimeZone(timeZone)) {
    const parsed = fromZonedTime(value, timeZone);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}
