import type { Prisma } from '@prisma/client';

import { validateOvernightPauseInput } from '@/lib/draftQuietHours';
import { isValidKeeperCount, MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import {
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  isSlowDraftPickSeconds,
  isValidPickSeconds,
  MAX_PICK_SECONDS,
  MIN_PICK_SECONDS,
  normalizeDraftPickOrderMode,
  normalizeDraftPositionLimits,
} from '@/lib/draftSettings';
import {
  BLOODSUCKER_UNAVAILABLE_MESSAGE,
  isBloodsuckerSelectable,
} from '@/lib/leagueFormatOptions';
import { prisma } from '@/lib/prisma';
import { redrawScheduledDraftOrder } from '@/server/draft/draftOrderCommands';
import { ensureLeagueDraftSetupConverged } from '@/server/draft/services/DraftSetupConvergenceService';
import { syncDraftStartJobs } from '@/server/draft/services/DraftStartScheduleSync';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { inActiveSeason } from '@/server/leagues/activeSeason';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import {
  isSupportedTimeZone,
  validateLeagueCategories,
  validateLeagueName,
} from '@/server/leagues/createLeagueContract';
import { findActiveSeasonDraft } from '@/server/draft/activeSeasonDraft';
import { readDraftStarted } from '@/server/leagues/draftStarted';
import {
  getMaxTeamsUpdateError,
  MAX_LEAGUE_TEAMS,
  MIN_LEAGUE_TEAMS,
} from '@/server/leagues/leagueCapacity';
import {
  buildLeagueFormatAudit,
  getBloodsuckerLeagueSizeError,
  getLeagueFormatWaiverError,
  normalizeLeagueFormat,
} from '@/server/leagues/leagueFormat';
import { lockLeagueRow } from '@/server/leagues/leagueRowLock';
import {
  BLOODSUCKER_CANDIDATES,
  firstDefinedValue,
  getNestedValue,
  normalizeDraftType,
  normalizeFixtureGenerationMode,
  normalizeLeagueScoringMode,
  normalizeTradeReview,
  parseOptionalDate,
  parseOptionalInteger,
  parseTradeSettingsUpdate,
  sameValue,
  toPrismaTradeReview,
} from '@/server/leagues/leagueSettingsHelpers';
import { lineupSlotsInputError, normalizeLineupSlots } from '@/server/leagues/lineupSettings';
import {
  getLeagueSettingsLocks,
  getScoringSettingsLockedAt,
  type LeagueSettingsLocks,
} from '@/server/leagues/settingsLocks';
import {
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { CategoryDirection, LeagueScoringMode } from '@/types/leagues';

export type LeagueSettingsServiceResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly status: 400 | 404 | 409;
      readonly body: { readonly error: string; readonly code?: string };
    };

function normalizeLeagueCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, REAL_DATA_NINE_CATEGORY_PRESET);
}

export function toSettingsResponse(
  league: {
    id: string;
    activeSeasonId: string | null;
    name: string;
    inviteCode: string;
    categoriesJson: unknown;
    members?: { id: string; teamName: string; isActive: boolean; status: string }[];
    settings: {
      maxTeams: number;
      rosterSize: number;
      benchSize: number;
      pickSeconds: number;
      overnightPauseStartHour?: number | null;
      overnightPauseEndHour?: number | null;
      keeperCount?: number;
      keeperLockAt?: Date | null;
      positionLimitsJson: Prisma.JsonValue;
      draftType: string;
      pickOrder: string;
      waiverRule: string;
      faabBudget: number | null;
      startAt: Date | null;
      timeZone: string;
      locked: boolean;
      scoringMode: string;
      fixtureGenerationMode: string;
      leagueFormat?: string;
      bloodsuckerMemberId?: string | null;
      lineupSlotsJson: Prisma.JsonValue;
      categoryDirectionsJson: Prisma.JsonValue;
      scoringSettingsLockedAt: Date | null;
      competitionPublishedAt?: Date | null;
      tradeLimit: number;
      tradeReviewMode: string;
      tradeDeadline: Date | null;
      tradeOfferExpiryHours: number;
      tradeReviewHours: number;
      tradeVetoThreshold: number;
    };
  },
  draftStarted: boolean
) {
  const scoringSettingsLockedAt = getScoringSettingsLockedAt(league.settings);
  const locks: LeagueSettingsLocks = getLeagueSettingsLocks({
    scoringSettingsLockedAt,
    draftStarted,
  });
  const positionLimits = normalizeDraftPositionLimits(league.settings.positionLimitsJson);
  const categories = normalizeLeagueCategories(league.categoriesJson);

  return {
    // Sent back on save, so a form loaded before the league's next season is refused.
    seasonId: league.activeSeasonId,
    league: {
      id: league.id,
      name: league.name,
      code: league.inviteCode,
      maxTeams: league.settings.maxTeams,
      locked: league.settings.locked,
    },
    scoring: {
      scoringFormat: 'nine-category',
      categories,
      scoringMode: normalizeLeagueScoringMode(league.settings.scoringMode, 'H2H_EACH_CATEGORY'),
      fixtureGenerationMode: normalizeFixtureGenerationMode(league.settings.fixtureGenerationMode),
      lineupSlots: normalizeLineupSlots(league.settings.lineupSlotsJson),
      categoryDirections: normalizeCategoryDirections(
        categories,
        league.settings.categoryDirectionsJson
      ),
      scoringSettingsLockedAt: scoringSettingsLockedAt?.toISOString() ?? null,
    },
    locks,
    format: {
      leagueFormat: normalizeLeagueFormat(league.settings.leagueFormat),
      bloodsuckerMemberId: league.settings.bloodsuckerMemberId ?? null,
      candidates: (league.members ?? [])
        .filter(isActivePrismaMembership)
        .map((member) => ({ memberId: member.id, teamName: member.teamName })),
    },
    roster: {
      rosterSize: league.settings.rosterSize,
      benchSize: league.settings.benchSize,
      positionLimits,
    },
    draft: {
      draftDate: league.settings.startAt?.toISOString() ?? null,
      draftType: league.settings.draftType.toLowerCase(),
      timePerPick: league.settings.pickSeconds,
      overnightPauseStartHour: league.settings.overnightPauseStartHour ?? null,
      overnightPauseEndHour: league.settings.overnightPauseEndHour ?? null,
      keeperCount: league.settings.keeperCount ?? 0,
      keeperLockAt: league.settings.keeperLockAt?.toISOString() ?? null,
      pickOrder: league.settings.pickOrder.toLowerCase(),
      timeZone: league.settings.timeZone,
    },
    waiver: {
      waiverRule: league.settings.waiverRule.toLowerCase(),
      faabBudget: league.settings.faabBudget,
    },
    trade: {
      tradeLimit: league.settings.tradeLimit,
      tradeReview: normalizeTradeReview(league.settings.tradeReviewMode),
      tradeDeadline: league.settings.tradeDeadline?.toISOString() ?? null,
      offerExpiryHours: league.settings.tradeOfferExpiryHours,
      reviewHours: league.settings.tradeReviewHours,
      vetoThreshold: league.settings.tradeVetoThreshold,
    },
  };
}

/**
 * Refused when the league has started a new season since the form was loaded or the save began. It
 * could put last season's draft time, trade deadline or Bloodsucker into the new one.
 */
const SEASON_CHANGED = {
  error:
    'This league has started a new season since these settings loaded. Refresh the page, then make your change again.',
  code: 'SEASON_CHANGED',
} as const;

export type LeagueSettingsResponseData = ReturnType<typeof toSettingsResponse>;

export async function getLeagueSettings(
  leagueId: string
): Promise<LeagueSettingsServiceResult<LeagueSettingsResponseData>> {
  const prismaLeague = await prisma.league.findUnique({
    where: { id: leagueId },
    include: { settings: true, members: BLOODSUCKER_CANDIDATES },
  });

  if (!prismaLeague?.settings) {
    return { ok: false, status: 404, body: { error: 'League not found' } };
  }

  return {
    ok: true,
    data: toSettingsResponse(prismaLeague, await readDraftStarted(prisma, leagueId)),
  };
}

export async function updateLeagueSettings(input: {
  leagueId: string;
  actorMemberId: string | null;
  body: Record<string, unknown>;
}): Promise<LeagueSettingsServiceResult<LeagueSettingsResponseData>> {
  const { leagueId: id, actorMemberId, body } = input;

  const leagueInput = (body.league && typeof body.league === 'object' ? body.league : {}) as Record<
    string,
    unknown
  >;
  const draftInput = (body.draft && typeof body.draft === 'object' ? body.draft : {}) as Record<
    string,
    unknown
  >;
  const rosterInput = (body.roster && typeof body.roster === 'object' ? body.roster : {}) as Record<
    string,
    unknown
  >;
  const scoringInput = (
    body.scoring && typeof body.scoring === 'object' ? body.scoring : {}
  ) as Record<string, unknown>;
  const waiverInput = (body.waiver && typeof body.waiver === 'object' ? body.waiver : {}) as Record<
    string,
    unknown
  >;
  const tradeInput = (body.trade && typeof body.trade === 'object' ? body.trade : {}) as Record<
    string,
    unknown
  >;
  const formatInput = (body.format && typeof body.format === 'object' ? body.format : {}) as Record<
    string,
    unknown
  >;

  const bloodsuckerInput = formatInput.bloodsuckerMemberId;
  if (
    bloodsuckerInput !== undefined &&
    bloodsuckerInput !== null &&
    (typeof bloodsuckerInput !== 'string' || !bloodsuckerInput.trim())
  ) {
    return {
      ok: false,
      status: 400,
      body: { error: 'bloodsuckerMemberId must be a member id, or null' },
    };
  }

  const tradeSettingsResult = parseTradeSettingsUpdate(tradeInput);
  if (!tradeSettingsResult.ok) {
    return { ok: false, status: 400, body: { error: tradeSettingsResult.error } };
  }

  // A whole-number budget of at least 1 turns FAAB on; null turns it off; absent leaves it alone.
  const faabBudget = waiverInput.faabBudget;
  if (
    faabBudget !== undefined &&
    faabBudget !== null &&
    !(typeof faabBudget === 'number' && Number.isInteger(faabBudget) && faabBudget >= 1)
  ) {
    return {
      ok: false,
      status: 400,
      body: { error: 'faabBudget must be a whole number of at least 1, or null' },
    };
  }

  const { tradeLimit, tradeReview, tradeDeadline, offerExpiryHours, reviewHours, vetoThreshold } =
    tradeSettingsResult.data;

  const draftDateInput = firstDefinedValue(
    draftInput.draftDate,
    draftInput.scheduledTime,
    body.draftDate,
    body.startAt
  );
  const draftDateShouldClear =
    draftDateInput === null ||
    (typeof draftDateInput === 'string' && draftDateInput.trim().length === 0);
  const draftDate = draftDateShouldClear ? null : parseOptionalDate(draftDateInput);
  if (draftDate === null && !draftDateShouldClear) {
    return { ok: false, status: 400, body: { error: 'Invalid draft date' } };
  }

  const prismaLeague = await prisma.league.findUnique({
    where: { id },
    include: {
      settings: true,
      _count: { select: { members: { where: { isActive: true } } } },
    },
  });

  if (!prismaLeague?.settings) {
    return { ok: false, status: 404, body: { error: 'League not found' } };
  }

  if (typeof body.seasonId === 'string' && body.seasonId !== prismaLeague.activeSeasonId) {
    return { ok: false, status: 409, body: SEASON_CHANGED };
  }

  const nameInput =
    getNestedValue(leagueInput, ['name', 'leagueName']) ??
    getNestedValue(body, ['name', 'leagueName']);
  const nameResult = typeof nameInput === 'string' ? validateLeagueName(nameInput) : undefined;
  if (nameResult && !nameResult.ok) {
    return { ok: false, status: 400, body: { error: nameResult.error } };
  }
  const nextName = nameResult?.value;

  const categoriesInput = scoringInput.categories ?? body.categories;
  const categoriesResult =
    categoriesInput === undefined ? undefined : validateLeagueCategories(categoriesInput);
  if (categoriesResult && !categoriesResult.ok) {
    return { ok: false, status: 400, body: { error: categoriesResult.error } };
  }
  const categories =
    categoriesResult?.value ?? normalizeLeagueCategories(prismaLeague.categoriesJson);

  const timeZoneInput = draftInput.timeZone ?? body.timeZone;
  if (typeof timeZoneInput === 'string' && !isSupportedTimeZone(timeZoneInput)) {
    return {
      ok: false,
      status: 400,
      body: { error: 'Time zone must be a valid IANA time zone, such as Australia/Melbourne' },
    };
  }

  const scoringMode = normalizeLeagueScoringMode(
    scoringInput.scoringMode ?? body.scoringMode,
    prismaLeague.settings.scoringMode as LeagueScoringMode
  );
  const fixtureGenerationMode = normalizeFixtureGenerationMode(
    scoringInput.fixtureGenerationMode ??
      body.fixtureGenerationMode ??
      prismaLeague.settings.fixtureGenerationMode
  );
  const lineupSlotsInput = scoringInput.lineupSlots ?? body.lineupSlots;
  const lineupSlotsError =
    lineupSlotsInput === undefined
      ? null
      : lineupSlotsInputError(
          lineupSlotsInput,
          normalizeLineupSlots(prismaLeague.settings.lineupSlotsJson)
        );
  if (lineupSlotsError) {
    return { ok: false, status: 400, body: { error: lineupSlotsError } };
  }
  const lineupSlots =
    scoringInput.lineupSlots === undefined && body.lineupSlots === undefined
      ? normalizeLineupSlots(prismaLeague.settings.lineupSlotsJson)
      : normalizeLineupSlots(scoringInput.lineupSlots ?? body.lineupSlots);

  const categoryDirectionsInput = scoringInput.categoryDirections ?? body.categoryDirections;
  const categoryDirections =
    categoryDirectionsInput === undefined
      ? normalizeCategoryDirections(categories, prismaLeague.settings.categoryDirectionsJson)
      : normalizeCategoryDirections(
          categories,
          categoryDirectionsInput as Partial<Record<FantasyCategoryKey, CategoryDirection>>
        );

  const draftStarted = await readDraftStarted(prisma, id);
  const locks = getLeagueSettingsLocks({
    scoringSettingsLockedAt: getScoringSettingsLockedAt(prismaLeague.settings),
    draftStarted,
  });

  // A caller may send a field it did not change, so a lock refuses changed values only.
  const currentCategories = normalizeLeagueCategories(prismaLeague.categoriesJson);
  const scoringSettingsChanged =
    !sameValue(categories, currentCategories) ||
    scoringMode !== prismaLeague.settings.scoringMode ||
    !sameValue(lineupSlots, normalizeLineupSlots(prismaLeague.settings.lineupSlotsJson)) ||
    !sameValue(
      categoryDirections,
      normalizeCategoryDirections(currentCategories, prismaLeague.settings.categoryDirectionsJson)
    );
  if (scoringSettingsChanged && locks.scoring) {
    return {
      ok: false,
      status: 409,
      body: { error: locks.scoring, code: 'SCORING_SETTINGS_LOCKED' },
    };
  }

  // Balances are derived from the budget when a claim first touches them, so once any claim
  // exists a new budget would leave members on different starting balances.
  if (
    faabBudget !== undefined &&
    faabBudget !== prismaLeague.settings.faabBudget &&
    (await prisma.teamAction.count({
      where: { leagueId: id, ...inActiveSeason(id), actionType: 'WAIVER_CLAIM' },
    })) > 0
  ) {
    return {
      ok: false,
      status: 409,
      body: { error: 'FAAB budget is locked once waiver claims exist' },
    };
  }

  // Nothing starts a draft whose time has already passed, so a new time has to be ahead. The stored
  // time is let through: other settings are still saved on and after draft day.
  if (
    draftDate &&
    !draftStarted &&
    draftDate.getTime() !== prismaLeague.settings.startAt?.getTime() &&
    draftDate.getTime() <= Date.now()
  ) {
    return {
      ok: false,
      status: 400,
      body: { error: 'Choose a draft start time in the future.' },
    };
  }

  const timePerPickInput =
    draftInput.timePerPick ?? draftInput.pickSeconds ?? body.timePerPick ?? body.pickSeconds;
  const timePerPick = parseOptionalInteger(timePerPickInput);
  if (
    timePerPickInput !== undefined &&
    (timePerPick === undefined || !isValidPickSeconds(timePerPick))
  ) {
    return {
      ok: false,
      status: 400,
      body: {
        error: `Time per pick must be between ${MIN_PICK_SECONDS} and ${MAX_PICK_SECONDS} seconds`,
      },
    };
  }

  const effectivePickSeconds = timePerPick ?? prismaLeague.settings.pickSeconds;
  const hasOvernightPauseInput =
    'overnightPauseStartHour' in draftInput ||
    'overnightPauseEndHour' in draftInput ||
    'overnightPauseStartHour' in body ||
    'overnightPauseEndHour' in body;
  let nextOvernightPauseStartHour: number | null | undefined;
  let nextOvernightPauseEndHour: number | null | undefined;
  if (!isSlowDraftPickSeconds(effectivePickSeconds)) {
    nextOvernightPauseStartHour = null;
    nextOvernightPauseEndHour = null;
  } else if (hasOvernightPauseInput) {
    const validatedQuietHours = validateOvernightPauseInput(
      draftInput.overnightPauseStartHour ?? body.overnightPauseStartHour,
      draftInput.overnightPauseEndHour ?? body.overnightPauseEndHour
    );
    if (!validatedQuietHours.ok) {
      return { ok: false, status: 400, body: { error: validatedQuietHours.error } };
    }
    nextOvernightPauseStartHour = validatedQuietHours.value?.startHour ?? null;
    nextOvernightPauseEndHour = validatedQuietHours.value?.endHour ?? null;
  }

  const maxTeamsInput = leagueInput.maxTeams ?? body.maxTeams;
  const maxTeams = parseOptionalInteger(maxTeamsInput);
  if (
    maxTeamsInput !== undefined &&
    (maxTeams === undefined || maxTeams < MIN_LEAGUE_TEAMS || maxTeams > MAX_LEAGUE_TEAMS)
  ) {
    return {
      ok: false,
      status: 400,
      body: { error: `Max teams must be between ${MIN_LEAGUE_TEAMS} and ${MAX_LEAGUE_TEAMS}` },
    };
  }

  const maxTeamsUpdateError = getMaxTeamsUpdateError({
    nextMaxTeams: maxTeams,
    activeMemberCount: prismaLeague._count.members,
  });
  if (maxTeamsUpdateError) {
    return { ok: false, status: 400, body: { error: maxTeamsUpdateError } };
  }

  const positionLimits = normalizeDraftPositionLimits(
    rosterInput.positionLimits ?? body.positionLimits ?? prismaLeague.settings.positionLimitsJson
  );
  const totalRosterSpots =
    getRosterSizeFromPositionLimits(positionLimits) +
    getBenchSizeFromPositionLimits(positionLimits);
  const currentKeeperCount = prismaLeague.settings.keeperCount ?? 0;
  const keeperCountInput = draftInput.keeperCount ?? body.keeperCount;
  const isWholeKeeperInput =
    (typeof keeperCountInput === 'number' && Number.isInteger(keeperCountInput)) ||
    (typeof keeperCountInput === 'string' && /^\d+$/.test(keeperCountInput.trim()));
  const parsedKeeperCount = isWholeKeeperInput ? parseOptionalInteger(keeperCountInput) : undefined;
  if (
    keeperCountInput !== undefined &&
    (parsedKeeperCount === undefined || !isValidKeeperCount(parsedKeeperCount, totalRosterSpots))
  ) {
    const cap = Math.min(MAX_KEEPER_COUNT, totalRosterSpots);
    return {
      ok: false,
      status: 400,
      body: { error: `Keepers per team must be a whole number between 0 and ${cap}` },
    };
  }
  const nextKeeperCount =
    parsedKeeperCount !== undefined
      ? parsedKeeperCount
      : Math.min(currentKeeperCount, MAX_KEEPER_COUNT, totalRosterSpots);
  const keeperCountChanged = nextKeeperCount !== currentKeeperCount;

  const keeperLockAtInput =
    'keeperLockAt' in draftInput
      ? draftInput.keeperLockAt
      : 'keeperLockAt' in body
        ? body.keeperLockAt
        : undefined;
  let nextKeeperLockAt: Date | null | undefined;
  if (nextKeeperCount === 0) {
    nextKeeperLockAt = null;
  } else if (keeperLockAtInput !== undefined) {
    if (
      keeperLockAtInput === null ||
      (typeof keeperLockAtInput === 'string' && keeperLockAtInput.trim().length === 0)
    ) {
      nextKeeperLockAt = null;
    } else {
      const parsedLockAt = parseOptionalDate(keeperLockAtInput);
      if (!parsedLockAt) {
        return {
          ok: false,
          status: 400,
          body: { error: 'Keeper lock deadline must be a valid date and time' },
        };
      }
      nextKeeperLockAt = parsedLockAt;
    }
  }
  const currentKeeperLockAtMs = prismaLeague.settings.keeperLockAt?.getTime() ?? null;
  const nextKeeperLockAtMs =
    nextKeeperLockAt === undefined ? currentKeeperLockAtMs : (nextKeeperLockAt?.getTime() ?? null);
  const keeperLockAtChanged = nextKeeperLockAtMs !== currentKeeperLockAtMs;

  const draftType = normalizeDraftType(
    draftInput.draftType ?? body.draftType,
    prismaLeague.settings.draftType
  );
  const pickOrder = normalizeDraftPickOrderMode(
    draftInput.pickOrder ?? body.pickOrder ?? prismaLeague.settings.pickOrder
  );

  const pickOrderChanged =
    pickOrder !== normalizeDraftPickOrderMode(prismaLeague.settings.pickOrder);

  // The format and the Bloodsucker belong to the draft structure (BR-05). Only a BLOODSUCKER
  // league has a Bloodsucker; STANDARD and NO_LOSERS clear it.
  const currentFormat = {
    leagueFormat: normalizeLeagueFormat(prismaLeague.settings.leagueFormat),
    bloodsuckerMemberId: prismaLeague.settings.bloodsuckerMemberId ?? null,
  };
  const leagueFormat = normalizeLeagueFormat(formatInput.leagueFormat, currentFormat.leagueFormat);
  const bloodsuckerMemberId =
    leagueFormat !== 'BLOODSUCKER'
      ? null
      : bloodsuckerInput === undefined
        ? currentFormat.bloodsuckerMemberId
        : (bloodsuckerInput as string | null);

  // Choosing Bloodsucker is held back behind its flag; a league already stored as one keeps it.
  if (
    leagueFormat === 'BLOODSUCKER' &&
    currentFormat.leagueFormat !== 'BLOODSUCKER' &&
    !isBloodsuckerSelectable()
  ) {
    return {
      ok: false,
      status: 400,
      body: { error: BLOODSUCKER_UNAVAILABLE_MESSAGE, code: 'BLOODSUCKER_UNAVAILABLE' },
    };
  }

  // The league size and the format are checked together, only when one of them changes, so a
  // save of other settings never trips over a stored size.
  const bloodsuckerSizeError =
    maxTeams !== undefined || leagueFormat !== currentFormat.leagueFormat
      ? getBloodsuckerLeagueSizeError(leagueFormat, maxTeams ?? prismaLeague.settings.maxTeams)
      : null;
  if (bloodsuckerSizeError) {
    return {
      ok: false,
      status: 400,
      body: { error: bloodsuckerSizeError, code: 'BLOODSUCKER_INSUFFICIENT_TEAMS' },
    };
  }

  const formatChanged =
    leagueFormat !== currentFormat.leagueFormat ||
    bloodsuckerMemberId !== currentFormat.bloodsuckerMemberId;
  const draftStructureChanged =
    !sameValue(
      positionLimits,
      normalizeDraftPositionLimits(prismaLeague.settings.positionLimitsJson)
    ) ||
    draftType !== prismaLeague.settings.draftType ||
    pickOrderChanged ||
    keeperCountChanged ||
    keeperLockAtChanged ||
    formatChanged;

  // No Losers changes how every round scores, so moving into or out of it is also a scoring change.
  const noLosersChanged =
    leagueFormat !== currentFormat.leagueFormat &&
    (leagueFormat === 'NO_LOSERS' || currentFormat.leagueFormat === 'NO_LOSERS');
  if (noLosersChanged && locks.scoring) {
    return {
      ok: false,
      status: 409,
      body: { error: locks.scoring, code: 'SCORING_SETTINGS_LOCKED' },
    };
  }
  if (draftStructureChanged && locks.draftStructure) {
    return {
      ok: false,
      status: 409,
      body: { error: locks.draftStructure, code: 'DRAFT_STRUCTURE_LOCKED' },
    };
  }

  // Every non-FAAB league uses rolling priority, so an incoming waiverRule (an old client may still
  // send the retired weekly rule) is not read: the stored rule is always ROLLING.
  const waiverFormatError = getLeagueFormatWaiverError({
    leagueFormat,
    faabBudget:
      faabBudget !== undefined ? (faabBudget as number | null) : prismaLeague.settings.faabBudget,
  });
  if (waiverFormatError) {
    return { ok: false, status: 400, body: waiverFormatError };
  }

  // Checked on every editable save, not only on change, so a Bloodsucker who left by a path that
  // could not clear the setting is caught instead of being resent forever.
  if (bloodsuckerMemberId && !locks.draftStructure) {
    const bloodsucker = await prisma.leagueMember.findFirst({
      where: { id: bloodsuckerMemberId, leagueId: id },
      select: { isActive: true, status: true },
    });
    if (!bloodsucker || !isActivePrismaMembership(bloodsucker)) {
      return {
        ok: false,
        status: 400,
        body: { error: 'The Bloodsucker must be an active member of this league' },
      };
    }
  }

  const timeZone =
    typeof timeZoneInput === 'string' ? timeZoneInput.trim() : prismaLeague.settings.timeZone;
  const nextTradeReview =
    tradeReview ?? normalizeTradeReview(prismaLeague.settings.tradeReviewMode);

  // Pausing works out the time left from the stored overnight pause and time zone, so changing them
  // under a running clock would shorten or stretch the turn it is on.
  const clockHoursChanged =
    (isSlowDraftPickSeconds(effectivePickSeconds) ||
      isSlowDraftPickSeconds(prismaLeague.settings.pickSeconds)) &&
    ((nextOvernightPauseStartHour !== undefined &&
      nextOvernightPauseStartHour !== (prismaLeague.settings.overnightPauseStartHour ?? null)) ||
      (nextOvernightPauseEndHour !== undefined &&
        nextOvernightPauseEndHour !== (prismaLeague.settings.overnightPauseEndHour ?? null)) ||
      (timeZone !== prismaLeague.settings.timeZone &&
        typeof prismaLeague.settings.overnightPauseStartHour === 'number'));

  // The locks above were read outside any transaction, so a draft start or publication can land
  // between that read and this write. Re-read them under the League row lock (taken by draft
  // start too) and the settings row lock (taken by publication's write), then write. The values
  // written include ones read above, so a season that started since then refuses the save.
  const saved = await prisma.$transaction(async (tx) => {
    await lockLeagueRow(tx, id);
    const current = await tx.league.findUnique({
      where: { id },
      select: { activeSeasonId: true },
    });
    if (current?.activeSeasonId !== prismaLeague.activeSeasonId) {
      return { refused: SEASON_CHANGED, draftStarted: false };
    }
    const [lockedSettings] = await tx.$queryRaw<
      { scoringSettingsLockedAt: Date | null; competitionPublishedAt: Date | null }[]
    >`SELECT "scoringSettingsLockedAt", "competitionPublishedAt" FROM "LeagueSettings"
      WHERE id = ${prismaLeague.settings.id} FOR UPDATE`;
    const lockedDraftStarted = await readDraftStarted(tx, id);
    const currentLocks = getLeagueSettingsLocks({
      scoringSettingsLockedAt: lockedSettings ? getScoringSettingsLockedAt(lockedSettings) : null,
      draftStarted: lockedDraftStarted,
    });
    // A No Losers move is a scoring change too: publication may have locked scoring meanwhile.
    if ((scoringSettingsChanged || noLosersChanged) && currentLocks.scoring) {
      return {
        refused: { error: currentLocks.scoring, code: 'SCORING_SETTINGS_LOCKED' },
        draftStarted: lockedDraftStarted,
      };
    }
    if (draftStructureChanged && currentLocks.draftStructure) {
      return {
        refused: { error: currentLocks.draftStructure, code: 'DRAFT_STRUCTURE_LOCKED' },
        draftStarted: lockedDraftStarted,
      };
    }
    if (clockHoursChanged && lockedDraftStarted) {
      const running = await findActiveSeasonDraft(tx, id, { status: true });
      if (running?.status === 'LIVE') {
        return {
          refused: {
            error:
              'Pause the draft before you change its pick clock, overnight pause or time zone.',
            code: 'DRAFT_CLOCK_RUNNING',
          },
          draftStarted: lockedDraftStarted,
        };
      }
    }
    // Past this point nobody can claim or remove an imported team, so it holds no spot.
    const stillForming = !lockedDraftStarted && !lockedSettings?.competitionPublishedAt;
    if (maxTeams !== undefined && stillForming) {
      const [lockedMemberCount, lockedUnclaimedCount] = await Promise.all([
        tx.leagueMember.count({ where: { leagueId: id, isActive: true } }),
        tx.leagueMigrationSlot.count({ where: { leagueId: id, status: 'UNCLAIMED' } }),
      ]);
      const requiredCapacity = lockedMemberCount + lockedUnclaimedCount;
      if (lockedUnclaimedCount > 0 && maxTeams < requiredCapacity) {
        return {
          refused: {
            error: `This league needs room for ${requiredCapacity} teams, counting imported teams nobody has claimed. Remove some of those first.`,
          },
          draftStarted: lockedDraftStarted,
        };
      }
    }
    await tx.league.update({
      where: { id },
      data: {
        ...(nextName ? { name: nextName } : {}),
        categoriesJson: categories,
      },
    });
    await tx.leagueSettings.update({
      where: { id: prismaLeague.settings.id },
      data: {
        maxTeams: maxTeams ?? prismaLeague.settings.maxTeams,
        ...(draftDate !== undefined ? { startAt: draftDate } : {}),
        pickSeconds: effectivePickSeconds,
        ...(nextOvernightPauseStartHour !== undefined
          ? { overnightPauseStartHour: nextOvernightPauseStartHour }
          : {}),
        ...(nextOvernightPauseEndHour !== undefined
          ? { overnightPauseEndHour: nextOvernightPauseEndHour }
          : {}),
        ...(keeperCountChanged ? { keeperCount: nextKeeperCount } : {}),
        ...(nextKeeperLockAt !== undefined ? { keeperLockAt: nextKeeperLockAt } : {}),
        draftType,
        // Setting the order on the Draft tab writes this too, so an unchanged value is left alone.
        ...(pickOrderChanged ? { pickOrder: pickOrder === 'manual' ? 'MANUAL' : 'RANDOM' } : {}),
        waiverRule: 'ROLLING',
        ...(faabBudget !== undefined ? { faabBudget: faabBudget as number | null } : {}),
        timeZone,
        rosterSize: getRosterSizeFromPositionLimits(positionLimits),
        benchSize: getBenchSizeFromPositionLimits(positionLimits),
        positionLimitsJson: positionLimits,
        scoringMode,
        fixtureGenerationMode,
        leagueFormat,
        bloodsuckerMemberId,
        lineupSlotsJson: lineupSlots,
        categoryDirectionsJson: categoryDirections,
        tradeLimit: tradeLimit ?? prismaLeague.settings.tradeLimit,
        tradeReviewMode: toPrismaTradeReview(nextTradeReview),
        ...(tradeDeadline !== undefined ? { tradeDeadline } : {}),
        tradeOfferExpiryHours: offerExpiryHours ?? prismaLeague.settings.tradeOfferExpiryHours,
        tradeReviewHours: reviewHours ?? prismaLeague.settings.tradeReviewHours,
        tradeVetoThreshold: vetoThreshold ?? prismaLeague.settings.tradeVetoThreshold,
      },
    });
    if (formatChanged) {
      await tx.leagueCompetitionAudit.create({
        data: buildLeagueFormatAudit({
          leagueId: id,
          seasonId: prismaLeague.activeSeasonId,
          actorMemberId,
          before: currentFormat,
          after: { leagueFormat, bloodsuckerMemberId },
          reason: 'SETTINGS_UPDATED',
        }),
      });
    }
    if (pickOrderChanged && pickOrder === 'random') {
      await redrawScheduledDraftOrder(tx, { leagueId: id, actorMemberId });
    }
    if (
      keeperCountChanged &&
      nextKeeperCount < currentKeeperCount &&
      prismaLeague.activeSeasonId &&
      tx.leagueKeeper
    ) {
      if (nextKeeperCount === 0) {
        await tx.leagueKeeper.deleteMany({
          where: { leagueId: id, seasonId: prismaLeague.activeSeasonId },
        });
      } else {
        const existingKeepers = await tx.leagueKeeper.findMany({
          where: { leagueId: id, seasonId: prismaLeague.activeSeasonId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, memberId: true },
        });
        const countByMember = new Map<string, number>();
        const excessIds: string[] = [];
        for (const row of existingKeepers) {
          const seen = countByMember.get(row.memberId) ?? 0;
          if (seen >= nextKeeperCount) {
            excessIds.push(row.id);
          } else {
            countByMember.set(row.memberId, seen + 1);
          }
        }
        if (excessIds.length > 0) {
          await tx.leagueKeeper.deleteMany({ where: { id: { in: excessIds } } });
        }
      }
    }
    return { refused: null, draftStarted: lockedDraftStarted };
  });

  if (saved.refused) {
    return { ok: false, status: 409, body: saved.refused };
  }

  await ensureLeagueDraftSetupConverged({
    prismaClient: prisma,
    leagueId: id,
  });
  // Every save, not only a start-time change: the first save is what creates the draft.
  await syncDraftStartJobs({ client: prisma, leagueId: id });

  const updatedLeague = await prisma.league.findUnique({
    where: { id },
    include: { settings: true, members: BLOODSUCKER_CANDIDATES },
  });

  if (!updatedLeague?.settings) {
    return { ok: false, status: 404, body: { error: 'League not found' } };
  }

  return {
    ok: true,
    data: toSettingsResponse(updatedLeague, saved.draftStarted),
  };
}
