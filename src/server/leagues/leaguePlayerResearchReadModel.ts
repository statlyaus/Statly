import 'server-only';

import type { InjuryReturnStatus } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import {
  buildAvailableDraftPlayer,
  buildMultiSeasonPlayerSummaries,
  calculateStatlyZScores,
  loadDraftPlayerStatsLookup,
  loadDraftStatSeasonOptions,
  loadRecentDraftSeasonLookups,
  parseSelectedCategories,
  type AvailableDraftPlayerSource,
  type DraftPlayerStatsLookup,
} from '@/server/draft/readModels/draftPlayerReadModel';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import type { DraftPlayer } from '@/types/draft';
import { REAL_DATA_NINE_CATEGORY_PRESET, type FantasyCategoryKey } from '@/types/fantasyCategories';

export class LeaguePlayerResearchAccessError extends Error {
  readonly code = 'FORBIDDEN';

  constructor(message = 'League membership required') {
    super(message);
    this.name = 'LeaguePlayerResearchAccessError';
  }
}

export interface LeaguePlayerResearchDraftContext {
  id: string;
  status: string;
  canWatchlist: boolean;
  canQueue: boolean;
}

export interface LeaguePlayerResearchSnapshot {
  leagueId: string;
  seasonYear: number | null;
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
  statSeason: number;
  statSeasons: number[];
  draft: LeaguePlayerResearchDraftContext | null;
  queuePlayerIds: string[];
  watchedPlayerIds: string[];
  players: DraftPlayer[];
}

export function mapInjuryReturnStatus(
  status: InjuryReturnStatus | string | null | undefined
): DraftPlayer['injuryStatus'] {
  switch (status) {
    case 'SEASON':
      return 'out';
    case 'WEEKS':
    case 'PROTOCOLS':
      return 'injured';
    case 'TEST':
    case 'DAYS':
    case 'TBC':
    case 'UNKNOWN':
      return 'questionable';
    default:
      return undefined;
  }
}

export interface LatestMatchedInjuriesResult {
  byPlayerId: Map<string, NonNullable<DraftPlayer['injuryStatus']>>;
  confirmedAt: Date | null;
}

export async function loadLatestMatchedInjuriesWithMeta(): Promise<LatestMatchedInjuriesResult> {
  const snapshotFinder = (
    prisma as unknown as {
      injuryListSnapshot?: { findFirst?: (...args: unknown[]) => Promise<unknown> };
    }
  ).injuryListSnapshot?.findFirst;

  if (typeof snapshotFinder !== 'function') {
    return { byPlayerId: new Map(), confirmedAt: null };
  }

  try {
    const snapshot = (await snapshotFinder({
      where: { source: 'footywire' },
      orderBy: { confirmedAt: 'desc' },
      select: {
        confirmedAt: true,
        entries: {
          where: { matchStatus: 'MATCHED', playerId: { not: null } },
          select: { playerId: true, status: true },
        },
      },
    })) as {
      confirmedAt?: Date | string | null;
      entries?: Array<{ playerId: string | null; status: string }>;
    } | null;

    const byPlayerId = new Map<string, NonNullable<DraftPlayer['injuryStatus']>>();
    for (const entry of snapshot?.entries ?? []) {
      if (!entry.playerId) continue;
      const mapped = mapInjuryReturnStatus(entry.status);
      if (mapped && !byPlayerId.has(entry.playerId)) {
        byPlayerId.set(entry.playerId, mapped);
      }
    }
    const rawConfirmedAt = snapshot?.confirmedAt;
    const confirmedAt =
      rawConfirmedAt instanceof Date
        ? rawConfirmedAt
        : typeof rawConfirmedAt === 'string' && !Number.isNaN(Date.parse(rawConfirmedAt))
          ? new Date(rawConfirmedAt)
          : null;
    return { byPlayerId, confirmedAt };
  } catch {
    return { byPlayerId: new Map(), confirmedAt: null };
  }
}

export async function loadLatestMatchedInjuries(): Promise<
  Map<string, NonNullable<DraftPlayer['injuryStatus']>>
> {
  const { byPlayerId } = await loadLatestMatchedInjuriesWithMeta();
  return byPlayerId;
}

export async function loadLeaguePlayerResearchSnapshot(input: {
  leagueId: string;
  userId: string;
  requestedStatSeason?: number | null;
}): Promise<LeaguePlayerResearchSnapshot | null> {
  // Enforce league membership at the shared server/data boundary (AGENTS.md review rule 1).
  const access = await getLeagueMembershipAccess(input.leagueId, input.userId);
  if (!access.isMember) {
    throw new LeaguePlayerResearchAccessError();
  }

  const [league, memberRecord, statSeasonOptions, injuryByPlayerId] = await Promise.all([
    prisma.league.findUnique({
      where: { id: input.leagueId },
      select: {
        id: true,
        categoriesJson: true,
        activeSeason: { select: { id: true, year: true, label: true } },
        settings: { select: { categoryDirectionsJson: true } },
        drafts: {
          ...ACTIVE_SEASON_DRAFT,
          select: {
            id: true,
            status: true,
            orders: { select: { memberId: true } },
          },
        },
        rosterPlayers: {
          select: { playerId: true },
        },
      },
    }),
    prisma.leagueMember.findFirst({
      where: { leagueId: input.leagueId, userId: input.userId },
      select: { id: true, isActive: true, status: true },
    }),
    loadDraftStatSeasonOptions(input.requestedStatSeason),
    loadLatestMatchedInjuries(),
  ]);

  if (!league) return null;

  const activeMember =
    memberRecord &&
    isActivePrismaMembership({
      isActive: memberRecord.isActive ?? true,
      status: memberRecord.status ?? 'ACTIVE',
    })
      ? memberRecord
      : null;

  const parsedCategories = parseSelectedCategories(league.categoriesJson);
  const selectedCategories: FantasyCategoryKey[] =
    parsedCategories.length > 0 ? parsedCategories : [...REAL_DATA_NINE_CATEGORY_PRESET];
  const categoryDirections = normalizeCategoryDirections(
    selectedCategories,
    league.settings?.categoryDirectionsJson
  );

  const activeDraft = activeSeasonDraftOf(league);
  const draftNotCompleted = Boolean(activeDraft && activeDraft.status !== 'COMPLETED');
  const canWatchlist = Boolean(activeMember && draftNotCompleted);
  const isInDraftOrder =
    !activeDraft?.orders ||
    activeDraft.orders.length === 0 ||
    Boolean(activeMember && activeDraft.orders.some((order) => order.memberId === activeMember.id));
  const canQueue = Boolean(canWatchlist && isInDraftOrder);
  const rosteredPlayerIds = new Set(league.rosterPlayers.map((row) => row.playerId));

  const [rawPlayers, queueRows, watchlistRows] = await Promise.all([
    prisma.player.findMany({
      where: {
        active: true,
        ...(activeDraft && activeDraft.status !== 'COMPLETED'
          ? { picks: { none: { draftId: activeDraft.id } } }
          : {}),
      },
      orderBy: [{ name: 'asc' }],
      select: {
        id: true,
        name: true,
        club: true,
        position: true,
        previousPosition: true,
      },
    }),
    activeDraft && activeMember && canQueue
      ? prisma.preDraftQueue.findMany({
          where: {
            draftId: activeDraft.id,
            memberId: activeMember.id,
            player: {
              active: true,
              picks: { none: { draftId: activeDraft.id } },
            },
          },
          orderBy: { rank: 'asc' },
          select: { playerId: true },
        })
      : Promise.resolve([]),
    activeDraft && activeMember && canWatchlist
      ? prisma.draftWatchlist.findMany({
          where: {
            draftId: activeDraft.id,
            memberId: activeMember.id,
            player: { active: true },
          },
          orderBy: { priority: 'asc' },
          select: { playerId: true },
        })
      : Promise.resolve([]),
  ]);

  const availableSources: AvailableDraftPlayerSource[] = rawPlayers
    .filter((player) => !(activeDraft?.status === 'COMPLETED' && rosteredPlayerIds.has(player.id)))
    .map((player) => ({
      id: player.id,
      name: player.name,
      club: player.club,
      position: player.position,
      previousPosition: player.previousPosition ?? null,
      ...(injuryByPlayerId.has(player.id) ? { injuryStatus: injuryByPlayerId.get(player.id) } : {}),
    }));

  let primaryLookup: DraftPlayerStatsLookup | null = null;
  try {
    primaryLookup = await loadDraftPlayerStatsLookup({ season: statSeasonOptions.selectedSeason });
  } catch (error) {
    logger.warn('League player research stat enrichment unavailable', {
      leagueId: input.leagueId,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  const { recentSeasonYears, lookupsBySeason } = await loadRecentDraftSeasonLookups({
    selectedSeason: statSeasonOptions.selectedSeason,
    availableSeasons: statSeasonOptions.availableSeasons,
    primaryLookup,
  });

  const cohortPlayers = availableSources.map((player) =>
    buildAvailableDraftPlayer(player, primaryLookup)
  );
  const statlyZScores = calculateStatlyZScores(
    cohortPlayers,
    selectedCategories,
    categoryDirections
  );
  const multiSeasonSummaries = buildMultiSeasonPlayerSummaries({
    cohortPlayers: availableSources,
    recentSeasonYears,
    lookupsBySeason,
    selectedCategories,
    categoryDirections,
  });

  const players: DraftPlayer[] = cohortPlayers.map((player) => {
    const statlyZ = statlyZScores.get(player.id);
    const { statsTotal: _unusedStatsTotal, ...rest } = player;
    return {
      ...rest,
      recentSeasons: multiSeasonSummaries.get(player.id) ?? [],
      statlyZScore: statlyZ?.score ?? 0,
      statlyZBreakdown: statlyZ?.breakdown ?? [],
      statlyZMissingCategories: statlyZ?.missingCategories ?? selectedCategories,
    };
  });

  return {
    leagueId: league.id,
    seasonYear: league.activeSeason?.year ?? null,
    selectedCategories,
    categoryDirections,
    statSeason: statSeasonOptions.selectedSeason,
    statSeasons: statSeasonOptions.availableSeasons,
    draft: activeDraft
      ? {
          id: activeDraft.id,
          status: activeDraft.status,
          canWatchlist,
          canQueue,
        }
      : null,
    queuePlayerIds: queueRows.map((row) => row.playerId),
    watchedPlayerIds: watchlistRows.map((row) => row.playerId),
    players,
  };
}
