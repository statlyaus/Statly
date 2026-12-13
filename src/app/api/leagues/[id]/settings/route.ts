import type { Prisma } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { adminDb } from '@/lib/firebaseAdmin';
import { listActiveLeagueMembers } from '@/lib/leagueMembership';
import { logger } from '@/lib/logger';
import { inActiveSeason } from '@/server/leagues/activeSeason';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { ensureLeagueDraftSetupConverged } from '@/server/draft/services/DraftSetupConvergenceService';
import { syncDraftStartJobs } from '@/server/draft/services/DraftStartScheduleSync';
import {
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  isValidPickSeconds,
  normalizeDraftAutoPickRules,
  normalizeDraftPickOrderMode,
  normalizeDraftPositionLimits,
} from '@/lib/draftSettings';
import {
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import {
  isSupportedTimeZone,
  validateLeagueCategories,
  validateLeagueName,
} from '@/server/leagues/createLeagueContract';
import { lineupSlotsInputError, normalizeLineupSlots } from '@/server/leagues/lineupSettings';
import type { CategoryDirection, LeagueScoringMode, TradeReview } from '@/types/leagues';
import {
  MAX_LEAGUE_TEAMS,
  MIN_LEAGUE_TEAMS,
  getMaxTeamsUpdateError,
} from '@/server/leagues/leagueCapacity';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import {
  buildLeagueFormatAudit,
  getBloodsuckerLeagueSizeError,
  getLeagueFormatWaiverError,
  normalizeLeagueFormat,
} from '@/server/leagues/leagueFormat';
import {
  getLeagueSettingsLocks,
  getScoringSettingsLockedAt,
  type LeagueSettingsLocks,
} from '@/server/leagues/settingsLocks';
import { readDraftStarted } from '@/server/leagues/draftStarted';
import { lockLeagueRow } from '@/server/leagues/leagueRowLock';
import {
  BLOODSUCKER_UNAVAILABLE_MESSAGE,
  isBloodsuckerSelectable,
} from '@/lib/leagueFormatOptions';

type DraftTypeValue = 'SNAKE' | 'LINEAR';

async function authorizeLeagueSettingsRead(request: NextRequest, leagueId: string) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return null;
}

async function authorizeLeagueSettingsWrite(
  request: NextRequest,
  leagueId: string
): Promise<NextResponse | { actorMemberId: string | null }> {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.canManage) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return { actorMemberId: access.memberId ?? null };
}

function getNestedValue(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (key in source) return source[key];
  }

  return undefined;
}

function normalizeLeagueCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, REAL_DATA_NINE_CATEGORY_PRESET);
}

function normalizeLeagueScoringMode(
  value: unknown,
  fallback: LeagueScoringMode
): LeagueScoringMode {
  return value === 'H2H_MOST_CATEGORIES' ? 'H2H_MOST_CATEGORIES' : fallback;
}

function normalizeFixtureGenerationMode(value: unknown): 'AUTOMATIC' | 'MANUAL' {
  return value === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC';
}

function normalizeDraftType(value: unknown, fallback: DraftTypeValue): DraftTypeValue {
  return String(value ?? fallback)
    .trim()
    .toUpperCase() === 'LINEAR'
    ? 'LINEAR'
    : 'SNAKE';
}

function normalizeTradeReview(value: unknown, fallback: TradeReview = 'none'): TradeReview {
  const normalized = String(value ?? fallback)
    .trim()
    .toLowerCase();
  if (normalized === 'admin' || normalized === 'veto') return normalized;
  return 'none';
}

function toPrismaTradeReview(value: TradeReview): 'NONE' | 'ADMIN' | 'VETO' {
  return value.toUpperCase() as 'NONE' | 'ADMIN' | 'VETO';
}

function parseOptionalDate(value: unknown): Date | undefined | null {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0) return null;

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function firstDefinedValue(...values: unknown[]): unknown {
  return values.find((value) => value !== undefined);
}

function parseOptionalInteger(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? Math.floor(parsed) : undefined;
}

interface ParsedTradeSettingsUpdate {
  tradeLimit?: number;
  tradeReview?: TradeReview;
  tradeDeadline?: Date | null;
  offerExpiryHours?: number;
  reviewHours?: number;
  vetoThreshold?: number;
}

type TradeSettingsParseResult =
  { ok: true; data: ParsedTradeSettingsUpdate } | { ok: false; error: string };

function parseTradeSettingsUpdate(tradeInput: Record<string, unknown>): TradeSettingsParseResult {
  const ranges = [
    ['tradeLimit', 0, 100, 'Trade limit must be between 0 and 100'],
    ['offerExpiryHours', 1, 336, 'Trade offer expiry must be between 1 and 336 hours'],
    ['reviewHours', 1, 336, 'Trade review window must be between 1 and 336 hours'],
    ['vetoThreshold', 1, 20, 'Trade veto threshold must be between 1 and 20'],
  ] as const;
  const parsedIntegers: Partial<
    Record<'tradeLimit' | 'offerExpiryHours' | 'reviewHours' | 'vetoThreshold', number>
  > = {};

  for (const [key, minimum, maximum, error] of ranges) {
    const input = tradeInput[key];
    if (input === undefined) continue;

    const isIntegerInput =
      (typeof input === 'number' && Number.isInteger(input)) ||
      (typeof input === 'string' && /^-?\d+$/.test(input.trim()));
    const parsed = parseOptionalInteger(input);
    if (!isIntegerInput || parsed === undefined || parsed < minimum || parsed > maximum) {
      return { ok: false, error };
    }
    parsedIntegers[key] = parsed;
  }

  let tradeReview: TradeReview | undefined;
  if (tradeInput.tradeReview !== undefined) {
    const normalized = String(tradeInput.tradeReview).trim().toLowerCase();
    if (!['none', 'admin', 'veto'].includes(normalized)) {
      return { ok: false, error: 'Trade review must be none, admin, or veto' };
    }
    tradeReview = normalized as TradeReview;
  }

  let tradeDeadline: Date | null | undefined;
  if (
    tradeInput.tradeDeadline === null ||
    (typeof tradeInput.tradeDeadline === 'string' && tradeInput.tradeDeadline.trim().length === 0)
  ) {
    tradeDeadline = null;
  } else if (tradeInput.tradeDeadline !== undefined) {
    tradeDeadline = parseOptionalDate(tradeInput.tradeDeadline);
    if (tradeDeadline === null) {
      return { ok: false, error: 'Invalid trade deadline' };
    }
  }

  return {
    ok: true,
    data: {
      ...parsedIntegers,
      ...(tradeReview !== undefined ? { tradeReview } : {}),
      ...(tradeDeadline !== undefined ? { tradeDeadline } : {}),
    },
  };
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

// Active members, for the Bloodsucker picker. Prisma ids, because the setting stores a Prisma id.
const BLOODSUCKER_CANDIDATES = {
  where: { isActive: true },
  orderBy: { joinedAt: 'asc' },
  select: { id: true, teamName: true, isActive: true, status: true },
} satisfies Prisma.League$membersArgs;

function toSettingsResponse(
  league: {
    id: string;
    name: string;
    inviteCode: string;
    categoriesJson: unknown;
    members?: { id: string; teamName: string; isActive: boolean; status: string }[];
    settings: {
      maxTeams: number;
      rosterSize: number;
      benchSize: number;
      pickSeconds: number;
      allowAutoPick: boolean;
      positionLimitsJson: Prisma.JsonValue;
      autoPickRulesJson: Prisma.JsonValue;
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
  const autoPickRules = normalizeDraftAutoPickRules(league.settings.autoPickRulesJson);
  const categories = normalizeLeagueCategories(league.categoriesJson);

  return {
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
      pickOrder: league.settings.pickOrder.toLowerCase(),
      timeZone: league.settings.timeZone,
      autoPickRules,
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

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'League ID is required' }, { status: 400 });
    }

    const authError = await authorizeLeagueSettingsRead(request, id);
    if (authError) {
      return authError;
    }

    const prismaLeague = await prisma.league.findUnique({
      where: { id },
      include: { settings: true, members: BLOODSUCKER_CANDIDATES },
    });

    if (prismaLeague?.settings) {
      return NextResponse.json({
        success: true,
        data: toSettingsResponse(prismaLeague, await readDraftStarted(prisma, id)),
      });
    }

    const leagueRef = adminDb.collection('leagues').doc(id);
    const leagueDoc = await leagueRef.get();

    if (!leagueDoc.exists) {
      return NextResponse.json({ error: 'League not found' }, { status: 404 });
    }

    const data = leagueDoc.data() ?? {};
    return NextResponse.json({
      success: true,
      data: {
        league: {
          id,
          name: data.name ?? 'League',
          code: data.code ?? '',
          maxTeams: Number(data.maxTeams ?? 12),
          locked: false,
        },
        scoring: {
          scoringFormat: 'nine-category',
          categories: normalizeLeagueCategories(data.categories),
          scoringMode: normalizeLeagueScoringMode(data.scoringMode, 'H2H_EACH_CATEGORY'),
          fixtureGenerationMode: normalizeFixtureGenerationMode(data.fixtureGenerationMode),
          lineupSlots: normalizeLineupSlots(data.lineupSlots),
          categoryDirections: normalizeCategoryDirections(
            normalizeLeagueCategories(data.categories),
            data.categoryDirections as Partial<Record<FantasyCategoryKey, CategoryDirection>>
          ),
          scoringSettingsLockedAt:
            typeof data.scoringSettingsLockedAt === 'string' ? data.scoringSettingsLockedAt : null,
        },
        roster: {
          rosterSize: 18,
          benchSize: 4,
          positionLimits: normalizeDraftPositionLimits(data.positionLimits),
        },
        draft: {
          draftDate: data.draftDate ?? null,
          draftType: String(data.draftType ?? 'snake').toLowerCase(),
          timePerPick: Number(data.timePerPick ?? 120),
          pickOrder: normalizeDraftPickOrderMode(data.pickOrder),
          timeZone: data.timeZone ?? 'Australia/Melbourne',
          autoPickRules: normalizeDraftAutoPickRules(data.autoPickRules),
        },
        waiver: {
          waiverRule: 'rolling',
        },
        trade: {
          tradeLimit: Number(data.tradeSettings?.tradeLimit ?? 10),
          tradeReview: normalizeTradeReview(data.tradeSettings?.tradeReview),
          tradeDeadline: data.tradeSettings?.tradeDeadline ?? null,
          offerExpiryHours: Number(data.tradeSettings?.offerExpiryHours ?? 72),
          reviewHours: Number(data.tradeSettings?.reviewHours ?? 24),
          vetoThreshold: Number(data.tradeSettings?.vetoThreshold ?? 3),
        },
      },
    });
  } catch (error) {
    logger.error('Error fetching league settings:', error);
    return NextResponse.json({ error: 'Failed to fetch league settings' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'League ID is required' }, { status: 400 });
    }

    const writeAccess = await authorizeLeagueSettingsWrite(request, id);
    if (writeAccess instanceof NextResponse) {
      return writeAccess;
    }

    const body = (await request.json()) as Record<string, unknown>;
    const leagueInput = (
      body.league && typeof body.league === 'object' ? body.league : {}
    ) as Record<string, unknown>;
    const draftInput = (body.draft && typeof body.draft === 'object' ? body.draft : {}) as Record<
      string,
      unknown
    >;
    const rosterInput = (
      body.roster && typeof body.roster === 'object' ? body.roster : {}
    ) as Record<string, unknown>;
    const scoringInput = (
      body.scoring && typeof body.scoring === 'object' ? body.scoring : {}
    ) as Record<string, unknown>;
    const waiverInput = (
      body.waiver && typeof body.waiver === 'object' ? body.waiver : {}
    ) as Record<string, unknown>;
    const tradeInput = (body.trade && typeof body.trade === 'object' ? body.trade : {}) as Record<
      string,
      unknown
    >;
    const formatInput = (
      body.format && typeof body.format === 'object' ? body.format : {}
    ) as Record<string, unknown>;
    const bloodsuckerInput = formatInput.bloodsuckerMemberId;
    if (
      bloodsuckerInput !== undefined &&
      bloodsuckerInput !== null &&
      (typeof bloodsuckerInput !== 'string' || !bloodsuckerInput.trim())
    ) {
      return NextResponse.json(
        { error: 'bloodsuckerMemberId must be a member id, or null' },
        { status: 400 }
      );
    }
    const tradeSettingsResult = parseTradeSettingsUpdate(tradeInput);
    if (!tradeSettingsResult.ok) {
      return NextResponse.json({ error: tradeSettingsResult.error }, { status: 400 });
    }
    // A whole-number budget of at least 1 turns FAAB on; null turns it off; absent leaves it alone.
    const faabBudget = waiverInput.faabBudget;
    if (
      faabBudget !== undefined &&
      faabBudget !== null &&
      !(typeof faabBudget === 'number' && Number.isInteger(faabBudget) && faabBudget >= 1)
    ) {
      return NextResponse.json(
        { error: 'faabBudget must be a whole number of at least 1, or null' },
        { status: 400 }
      );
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
      return NextResponse.json({ error: 'Invalid draft date' }, { status: 400 });
    }

    const prismaLeague = await prisma.league.findUnique({
      where: { id },
      include: {
        settings: true,
        _count: { select: { members: { where: { isActive: true } } } },
      },
    });

    if (prismaLeague?.settings) {
      const nameInput =
        getNestedValue(leagueInput, ['name', 'leagueName']) ??
        getNestedValue(body, ['name', 'leagueName']);
      const nameResult = typeof nameInput === 'string' ? validateLeagueName(nameInput) : undefined;
      if (nameResult && !nameResult.ok) {
        return NextResponse.json({ error: nameResult.error }, { status: 400 });
      }
      const nextName = nameResult?.value;

      const categoriesInput = scoringInput.categories ?? body.categories;
      const categoriesResult =
        categoriesInput === undefined ? undefined : validateLeagueCategories(categoriesInput);
      if (categoriesResult && !categoriesResult.ok) {
        return NextResponse.json({ error: categoriesResult.error }, { status: 400 });
      }
      const categories =
        categoriesResult?.value ?? normalizeLeagueCategories(prismaLeague.categoriesJson);

      const timeZoneInput = draftInput.timeZone ?? body.timeZone;
      if (typeof timeZoneInput === 'string' && !isSupportedTimeZone(timeZoneInput)) {
        return NextResponse.json(
          { error: 'Time zone must be a valid IANA time zone, such as Australia/Melbourne' },
          { status: 400 }
        );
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
        return NextResponse.json({ error: lineupSlotsError }, { status: 400 });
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
      // The settings form sends every field on each save, so a lock refuses changed values only.
      const currentCategories = normalizeLeagueCategories(prismaLeague.categoriesJson);
      const scoringSettingsChanged =
        !sameValue(categories, currentCategories) ||
        scoringMode !== prismaLeague.settings.scoringMode ||
        !sameValue(lineupSlots, normalizeLineupSlots(prismaLeague.settings.lineupSlotsJson)) ||
        !sameValue(
          categoryDirections,
          normalizeCategoryDirections(
            currentCategories,
            prismaLeague.settings.categoryDirectionsJson
          )
        );
      if (scoringSettingsChanged && locks.scoring) {
        return NextResponse.json(
          { error: locks.scoring, code: 'SCORING_SETTINGS_LOCKED' },
          { status: 409 }
        );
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
        return NextResponse.json(
          { error: 'FAAB budget is locked once waiver claims exist' },
          { status: 409 }
        );
      }

      const timePerPickInput =
        draftInput.timePerPick ?? draftInput.pickSeconds ?? body.timePerPick ?? body.pickSeconds;
      const timePerPick = parseOptionalInteger(timePerPickInput);
      if (
        timePerPickInput !== undefined &&
        (timePerPick === undefined || !isValidPickSeconds(timePerPick))
      ) {
        return NextResponse.json(
          { error: 'Time per pick must be between 15 and 600 seconds' },
          { status: 400 }
        );
      }

      const maxTeamsInput = leagueInput.maxTeams ?? body.maxTeams;
      const maxTeams = parseOptionalInteger(maxTeamsInput);
      if (
        maxTeamsInput !== undefined &&
        (maxTeams === undefined || maxTeams < MIN_LEAGUE_TEAMS || maxTeams > MAX_LEAGUE_TEAMS)
      ) {
        return NextResponse.json(
          { error: `Max teams must be between ${MIN_LEAGUE_TEAMS} and ${MAX_LEAGUE_TEAMS}` },
          { status: 400 }
        );
      }

      const maxTeamsUpdateError = getMaxTeamsUpdateError({
        nextMaxTeams: maxTeams,
        activeMemberCount: prismaLeague._count.members,
      });
      if (maxTeamsUpdateError) {
        return NextResponse.json({ error: maxTeamsUpdateError }, { status: 400 });
      }

      const positionLimits = normalizeDraftPositionLimits(
        rosterInput.positionLimits ??
          body.positionLimits ??
          prismaLeague.settings.positionLimitsJson
      );
      const autoPickRules = normalizeDraftAutoPickRules(
        draftInput.autoPickRules ?? body.autoPickRules ?? prismaLeague.settings.autoPickRulesJson
      );
      const draftType = normalizeDraftType(
        draftInput.draftType ?? body.draftType,
        prismaLeague.settings.draftType
      );
      const pickOrder = normalizeDraftPickOrderMode(
        draftInput.pickOrder ?? body.pickOrder ?? prismaLeague.settings.pickOrder
      );
      // The format and the Bloodsucker belong to the draft structure (BR-05). Only a BLOODSUCKER
      // league has a Bloodsucker; STANDARD and NO_LOSERS clear it.
      const currentFormat = {
        leagueFormat: normalizeLeagueFormat(prismaLeague.settings.leagueFormat),
        bloodsuckerMemberId: prismaLeague.settings.bloodsuckerMemberId ?? null,
      };
      const leagueFormat = normalizeLeagueFormat(
        formatInput.leagueFormat,
        currentFormat.leagueFormat
      );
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
        return NextResponse.json(
          { error: BLOODSUCKER_UNAVAILABLE_MESSAGE, code: 'BLOODSUCKER_UNAVAILABLE' },
          { status: 400 }
        );
      }
      // The league size and the format are checked together, only when one of them changes, so a
      // save of other settings never trips over a stored size.
      const bloodsuckerSizeError =
        maxTeams !== undefined || leagueFormat !== currentFormat.leagueFormat
          ? getBloodsuckerLeagueSizeError(leagueFormat, maxTeams ?? prismaLeague.settings.maxTeams)
          : null;
      if (bloodsuckerSizeError) {
        return NextResponse.json(
          { error: bloodsuckerSizeError, code: 'BLOODSUCKER_INSUFFICIENT_TEAMS' },
          { status: 400 }
        );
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
        pickOrder !== normalizeDraftPickOrderMode(prismaLeague.settings.pickOrder) ||
        formatChanged;
      // No Losers changes how every round scores, so moving into or out of it is also a scoring change.
      const noLosersChanged =
        leagueFormat !== currentFormat.leagueFormat &&
        (leagueFormat === 'NO_LOSERS' || currentFormat.leagueFormat === 'NO_LOSERS');
      if (noLosersChanged && locks.scoring) {
        return NextResponse.json(
          { error: locks.scoring, code: 'SCORING_SETTINGS_LOCKED' },
          { status: 409 }
        );
      }
      if (draftStructureChanged && locks.draftStructure) {
        return NextResponse.json(
          { error: locks.draftStructure, code: 'DRAFT_STRUCTURE_LOCKED' },
          { status: 409 }
        );
      }
      // Every non-FAAB league uses rolling priority, so an incoming waiverRule (an old client may still
      // send the retired weekly rule) is not read: the stored rule is always ROLLING.
      const waiverFormatError = getLeagueFormatWaiverError({
        leagueFormat,
        faabBudget:
          faabBudget !== undefined
            ? (faabBudget as number | null)
            : prismaLeague.settings.faabBudget,
      });
      if (waiverFormatError) {
        return NextResponse.json(waiverFormatError, { status: 400 });
      }
      // Checked on every editable save, not only on change, so a Bloodsucker who left by a path that
      // could not clear the setting is caught instead of being resent forever.
      // A changed id under the lock has already been refused above.
      if (bloodsuckerMemberId && !locks.draftStructure) {
        const bloodsucker = await prisma.leagueMember.findFirst({
          where: { id: bloodsuckerMemberId, leagueId: id },
          select: { isActive: true, status: true },
        });
        if (!bloodsucker || !isActivePrismaMembership(bloodsucker)) {
          return NextResponse.json(
            { error: 'The Bloodsucker must be an active member of this league' },
            { status: 400 }
          );
        }
      }
      const timeZone =
        typeof timeZoneInput === 'string' ? timeZoneInput.trim() : prismaLeague.settings.timeZone;

      const nextTradeReview =
        tradeReview ?? normalizeTradeReview(prismaLeague.settings.tradeReviewMode);

      // The locks above were read outside any transaction, so a draft start or publication can land
      // between that read and this write. Re-read them under the League row lock (taken by draft
      // start too) and the settings row lock (taken by publication's write), then write.
      const saved = await prisma.$transaction(async (tx) => {
        await lockLeagueRow(tx, id);
        const [lockedSettings] = await tx.$queryRaw<
          { scoringSettingsLockedAt: Date | null; competitionPublishedAt: Date | null }[]
        >`SELECT "scoringSettingsLockedAt", "competitionPublishedAt" FROM "LeagueSettings"
          WHERE id = ${prismaLeague.settings.id} FOR UPDATE`;
        const lockedDraftStarted = await readDraftStarted(tx, id);
        const currentLocks = getLeagueSettingsLocks({
          scoringSettingsLockedAt: lockedSettings
            ? getScoringSettingsLockedAt(lockedSettings)
            : null,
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
            pickSeconds: timePerPick ?? prismaLeague.settings.pickSeconds,
            draftType,
            pickOrder: pickOrder === 'manual' ? 'MANUAL' : 'RANDOM',
            waiverRule: 'ROLLING',
            ...(faabBudget !== undefined ? { faabBudget: faabBudget as number | null } : {}),
            timeZone,
            allowAutoPick: autoPickRules.enabled,
            rosterSize: getRosterSizeFromPositionLimits(positionLimits),
            benchSize: getBenchSizeFromPositionLimits(positionLimits),
            positionLimitsJson: positionLimits,
            autoPickRulesJson: autoPickRules,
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
              actorMemberId: writeAccess.actorMemberId,
              before: currentFormat,
              after: { leagueFormat, bloodsuckerMemberId },
              reason: 'SETTINGS_UPDATED',
            }),
          });
        }
        return { refused: null, draftStarted: lockedDraftStarted };
      });
      if (saved.refused) {
        return NextResponse.json(saved.refused, { status: 409 });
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
        return NextResponse.json({ error: 'League not found' }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        data: toSettingsResponse(updatedLeague, saved.draftStarted),
      });
    }

    const leagueRef = adminDb.collection('leagues').doc(id);
    const leagueDoc = await leagueRef.get();

    if (!leagueDoc.exists) {
      return NextResponse.json({ error: 'League not found' }, { status: 404 });
    }

    const existingData = leagueDoc.data() ?? {};
    const existingTradeSettings =
      existingData.tradeSettings && typeof existingData.tradeSettings === 'object'
        ? (existingData.tradeSettings as Record<string, unknown>)
        : {};
    const maxTeamsInput = leagueInput.maxTeams ?? body.maxTeams;
    const maxTeams = parseOptionalInteger(maxTeamsInput);
    if (maxTeamsInput !== undefined && maxTeams === undefined) {
      return NextResponse.json(
        { error: `Max teams must be between ${MIN_LEAGUE_TEAMS} and ${MAX_LEAGUE_TEAMS}` },
        { status: 400 }
      );
    }

    if (maxTeamsInput !== undefined) {
      const maxTeamsUpdateError = getMaxTeamsUpdateError({
        nextMaxTeams: maxTeams,
        activeMemberCount: (await listActiveLeagueMembers(id)).length,
      });
      if (maxTeamsUpdateError) {
        return NextResponse.json({ error: maxTeamsUpdateError }, { status: 400 });
      }
    }

    const categories = normalizeLeagueCategories(scoringInput.categories ?? body.categories);
    const firestoreScoringMode = normalizeLeagueScoringMode(
      scoringInput.scoringMode ?? body.scoringMode,
      'H2H_EACH_CATEGORY'
    );
    const firestoreFixtureGenerationMode = normalizeFixtureGenerationMode(
      scoringInput.fixtureGenerationMode ?? body.fixtureGenerationMode
    );
    const firestoreLineupSlots = normalizeLineupSlots(scoringInput.lineupSlots ?? body.lineupSlots);
    const firestoreCategoryDirections = normalizeCategoryDirections(
      categories,
      (scoringInput.categoryDirections ?? body.categoryDirections) as Partial<
        Record<FantasyCategoryKey, CategoryDirection>
      >
    );
    await leagueRef.update({
      ...(typeof (leagueInput.name ?? body.name) === 'string' &&
      String(leagueInput.name ?? body.name).trim()
        ? { name: String(leagueInput.name ?? body.name).trim() }
        : {}),
      ...(maxTeamsInput !== undefined ? { maxTeams } : {}),
      categories,
      ...(draftDate !== undefined ? { draftDate: draftDate?.toISOString() ?? null } : {}),
      scoringMode: firestoreScoringMode,
      fixtureGenerationMode: firestoreFixtureGenerationMode,
      lineupSlots: firestoreLineupSlots,
      categoryDirections: firestoreCategoryDirections,
      draftType: draftInput.draftType ?? body.draftType ?? 'snake',
      timePerPick: draftInput.timePerPick ?? body.timePerPick ?? 120,
      pickOrder: normalizeDraftPickOrderMode(draftInput.pickOrder ?? body.pickOrder),
      waiverRule: 'rolling',
      positionLimits: normalizeDraftPositionLimits(
        rosterInput.positionLimits ?? body.positionLimits
      ),
      autoPickRules: normalizeDraftAutoPickRules(draftInput.autoPickRules ?? body.autoPickRules),
      tradeSettings: {
        ...existingTradeSettings,
        ...(tradeLimit !== undefined ? { tradeLimit } : {}),
        ...(tradeReview !== undefined ? { tradeReview } : {}),
        ...(tradeDeadline !== undefined
          ? { tradeDeadline: tradeDeadline?.toISOString() ?? null }
          : {}),
        ...(offerExpiryHours !== undefined ? { offerExpiryHours } : {}),
        ...(reviewHours !== undefined ? { reviewHours } : {}),
        ...(vetoThreshold !== undefined ? { vetoThreshold } : {}),
      },
      updatedAt: new Date().toISOString(),
    });

    const updatedDoc = await leagueRef.get();
    const data = updatedDoc.data() ?? {};

    return NextResponse.json({
      success: true,
      data: {
        league: {
          id,
          name: data.name ?? 'League',
          code: data.code ?? '',
          maxTeams: Number(data.maxTeams ?? 12),
          locked: false,
        },
        scoring: {
          scoringFormat: 'nine-category',
          categories: normalizeLeagueCategories(data.categories),
          scoringMode: normalizeLeagueScoringMode(data.scoringMode, 'H2H_EACH_CATEGORY'),
          fixtureGenerationMode: normalizeFixtureGenerationMode(data.fixtureGenerationMode),
          lineupSlots: normalizeLineupSlots(data.lineupSlots),
          categoryDirections: normalizeCategoryDirections(
            normalizeLeagueCategories(data.categories),
            data.categoryDirections as Partial<Record<FantasyCategoryKey, CategoryDirection>>
          ),
          scoringSettingsLockedAt:
            typeof data.scoringSettingsLockedAt === 'string' ? data.scoringSettingsLockedAt : null,
        },
        roster: {
          rosterSize: 18,
          benchSize: 4,
          positionLimits: normalizeDraftPositionLimits(data.positionLimits),
        },
        draft: {
          draftDate: data.draftDate ?? null,
          draftType: String(data.draftType ?? 'snake').toLowerCase(),
          timePerPick: Number(data.timePerPick ?? 120),
          pickOrder: normalizeDraftPickOrderMode(data.pickOrder),
          timeZone: data.timeZone ?? 'Australia/Melbourne',
          autoPickRules: normalizeDraftAutoPickRules(data.autoPickRules),
        },
        waiver: {
          waiverRule: 'rolling',
        },
        trade: {
          tradeLimit: Number(data.tradeSettings?.tradeLimit ?? 10),
          tradeReview: normalizeTradeReview(data.tradeSettings?.tradeReview),
          tradeDeadline: data.tradeSettings?.tradeDeadline ?? null,
          offerExpiryHours: Number(data.tradeSettings?.offerExpiryHours ?? 72),
          reviewHours: Number(data.tradeSettings?.reviewHours ?? 24),
          vetoThreshold: Number(data.tradeSettings?.vetoThreshold ?? 3),
        },
      },
    });
  } catch (error) {
    logger.error('Error updating league settings:', error);
    return NextResponse.json({ error: 'Failed to update league settings' }, { status: 500 });
  }
}
