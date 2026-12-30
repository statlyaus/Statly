import 'server-only';

import type { InjuryReturnStatus } from '@prisma/client';

import { normalizeDraftPositionLimits, type DraftPositionLimits } from '@/lib/draftSettings';
import { prisma } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { loadKeptPlayers } from '@/server/leagues/keptPlayers';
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
import { getTransactionWindow } from '@/server/leagues/transactionWindow';
import {
  loadDraftPoolIntelligence,
  normalizeInjuryText,
  resolveClubByeRounds,
} from '@/server/players/draftPoolIntelligence';
import { loadLeaguePlayerStatuses, type LeaguePlayerStatus } from '@/server/players/leaguePlayers';
import { getAvailabilityActionHref } from '@/server/players/playerAvailabilityReadModel';
import type { DraftPlayer, ResearchLeagueStatus } from '@/types/draft';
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

export interface LeaguePlayerResearchWatchlistEntry {
  playerId: string;
  priority: number;
  notes?: string;
}

export interface LeaguePlayerResearchSnapshot {
  leagueId: string;
  seasonYear: number | null;
  teamCount: number;
  positionLimits: DraftPositionLimits;
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
  statSeason: number;
  statSeasons: number[];
  draft: LeaguePlayerResearchDraftContext | null;
  queuePlayerIds: string[];
  watchedPlayerIds: string[];
  watchlistItems: LeaguePlayerResearchWatchlistEntry[];
  /** Kept for a draft that has not started, so nobody can draft them. */
  keptPlayerIds: string[];
  /** After the draft, why nobody can add, claim or trade right now. */
  closedReason?: string;
  players: DraftPlayer[];
}

export interface MatchedPlayerInjury {
  status: NonNullable<DraftPlayer['injuryStatus']>;
  detail?: string;
  returnLabel?: string;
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
  detailsByPlayerId: Map<string, MatchedPlayerInjury>;
  confirmedAt: Date | null;
}

export async function loadLatestMatchedInjuriesWithMeta(): Promise<LatestMatchedInjuriesResult> {
  const snapshotFinder = (
    prisma as unknown as {
      injuryListSnapshot?: { findFirst?: (...args: unknown[]) => Promise<unknown> };
    }
  ).injuryListSnapshot?.findFirst;

  if (typeof snapshotFinder !== 'function') {
    return { byPlayerId: new Map(), detailsByPlayerId: new Map(), confirmedAt: null };
  }

  try {
    const snapshot = (await snapshotFinder({
      where: { source: 'footywire' },
      orderBy: { confirmedAt: 'desc' },
      select: {
        confirmedAt: true,
        entries: {
          where: { matchStatus: 'MATCHED', playerId: { not: null } },
          select: {
            playerId: true,
            status: true,
            injuryRaw: true,
            returnRaw: true,
          },
        },
      },
    })) as {
      confirmedAt?: Date | string | null;
      entries?: Array<{
        playerId: string | null;
        status: string;
        injuryRaw?: string | null;
        returnRaw?: string | null;
      }>;
    } | null;

    const byPlayerId = new Map<string, NonNullable<DraftPlayer['injuryStatus']>>();
    const detailsByPlayerId = new Map<string, MatchedPlayerInjury>();
    for (const entry of snapshot?.entries ?? []) {
      if (!entry.playerId) continue;
      const mapped = mapInjuryReturnStatus(entry.status);
      if (mapped && !byPlayerId.has(entry.playerId)) {
        byPlayerId.set(entry.playerId, mapped);
        const detail = normalizeInjuryText(entry.injuryRaw);
        const returnLabel = normalizeInjuryText(entry.returnRaw);
        detailsByPlayerId.set(entry.playerId, {
          status: mapped,
          ...(detail ? { detail } : {}),
          ...(returnLabel ? { returnLabel } : {}),
        });
      }
    }
    const rawConfirmedAt = snapshot?.confirmedAt;
    const confirmedAt =
      rawConfirmedAt instanceof Date
        ? rawConfirmedAt
        : typeof rawConfirmedAt === 'string' && !Number.isNaN(Date.parse(rawConfirmedAt))
          ? new Date(rawConfirmedAt)
          : null;
    return { byPlayerId, detailsByPlayerId, confirmedAt };
  } catch {
    return { byPlayerId: new Map(), detailsByPlayerId: new Map(), confirmedAt: null };
  }
}

/** The selected season's stats, null when they cannot be read, then the recent seasons beside it. */
async function loadResearchStatLookups(
  leagueId: string,
  { selectedSeason, availableSeasons }: Awaited<ReturnType<typeof loadDraftStatSeasonOptions>>
) {
  let primaryLookup: DraftPlayerStatsLookup | null = null;
  try {
    primaryLookup = await loadDraftPlayerStatsLookup({ season: selectedSeason });
  } catch (error) {
    logger.warn('League player research stat enrichment unavailable', {
      leagueId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  const recent = await loadRecentDraftSeasonLookups({
    selectedSeason,
    availableSeasons,
    primaryLookup,
  });
  return { primaryLookup, ...recent };
}

/** After the draft every player stays listed, so each one says who has them and what a coach can do. */
async function loadResearchOwnership(leagueId: string, memberId: string, playerIds: string[]) {
  // The guard the add, claim and trade routes ask, so research never offers what they refuse.
  const window = await getTransactionWindow(leagueId, prisma, { memberId });
  const statuses = await loadLeaguePlayerStatuses(
    {
      leagueId,
      memberId,
      ignoresWaivers: window.open && window.bloodsuckerExclusive === true,
    },
    playerIds
  );
  return {
    closedReason: window.open ? null : window.reason,
    statusOf: (playerId: string) =>
      describeLeagueStatus(
        leagueId,
        playerId,
        statuses.get(playerId) ?? { kind: 'free_agent' },
        window.open
      ),
  };
}

function describeLeagueStatus(
  leagueId: string,
  playerId: string,
  status: LeaguePlayerStatus,
  open: boolean
): ResearchLeagueStatus {
  const href = (type: 'trade' | 'waiver' | 'add' | 'roster', ownerMemberId?: string) =>
    getAvailabilityActionHref(leagueId, playerId, type, ownerMemberId);
  switch (status.kind) {
    case 'yours':
      return {
        kind: 'yours',
        label: 'On your roster',
        action: { label: 'View roster', href: href('roster') },
      };
    case 'owned':
      return {
        kind: 'owned',
        label: `Owned by ${status.teamName}`,
        action: open ? { label: 'Trade', href: href('trade', status.memberId) } : null,
      };
    case 'waivers':
      return {
        kind: 'waivers',
        label: 'On waivers',
        action: open ? { label: 'Claim', href: href('waiver') } : null,
      };
    case 'free_agent':
      return {
        kind: 'free_agent',
        label: 'Free agent',
        action: open ? { label: 'Add', href: href('add') } : null,
      };
  }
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

  const [league, memberRecord, statSeasonOptions, injuriesMeta] = await Promise.all([
    prisma.league.findUnique({
      where: { id: input.leagueId },
      select: {
        id: true,
        categoriesJson: true,
        activeSeason: { select: { id: true, year: true, label: true } },
        settings: {
          select: {
            maxTeams: true,
            positionLimitsJson: true,
            categoryDirectionsJson: true,
          },
        },
        drafts: {
          ...ACTIVE_SEASON_DRAFT,
          select: {
            id: true,
            status: true,
            orders: { select: { memberId: true } },
          },
        },
      },
    }),
    prisma.leagueMember.findFirst({
      where: { leagueId: input.leagueId, userId: input.userId },
      select: { id: true, isActive: true, status: true },
    }),
    loadDraftStatSeasonOptions(input.requestedStatSeason),
    loadLatestMatchedInjuriesWithMeta(),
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

  const [
    rawPlayers,
    queueRows,
    watchlistRows,
    poolIntelligence,
    { primaryLookup, recentSeasonYears, lookupsBySeason },
    keptPlayers,
  ] = await Promise.all([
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
          select: { playerId: true, priority: true, notes: true },
        })
      : Promise.resolve([]),
    loadDraftPoolIntelligence({
      statsSeason: statSeasonOptions.selectedSeason,
      targetSeasonYear: league.activeSeason?.year ?? null,
    }),
    loadResearchStatLookups(input.leagueId, statSeasonOptions),
    loadKeptPlayers(prisma, { leagueIds: [league.id] }),
  ]);

  const ownership =
    activeMember && activeDraft?.status === 'COMPLETED'
      ? await loadResearchOwnership(
          league.id,
          activeMember.id,
          rawPlayers.map((player) => player.id)
        )
      : null;

  const researchSources: AvailableDraftPlayerSource[] = rawPlayers.map((player) => {
    const injury = injuriesMeta.detailsByPlayerId.get(player.id);
    const adpMetric = poolIntelligence.adpByPlayerId.get(player.id);
    const rosteredPct = poolIntelligence.rosteredPctByPlayerId.get(player.id);
    const byeRounds = resolveClubByeRounds(poolIntelligence.byeRoundsByClub, player.club);

    return {
      id: player.id,
      name: player.name,
      club: player.club,
      position: player.position,
      previousPosition: player.previousPosition ?? null,
      ...(adpMetric ? { adp: adpMetric.adp, adpDraftCount: adpMetric.draftCount } : {}),
      ...(rosteredPct !== undefined ? { rosteredPct } : {}),
      ...(byeRounds.length > 0 ? { byeRounds } : {}),
      ...(injury
        ? {
            injuryStatus: injury.status,
            ...(injury.detail ? { injuryDetail: injury.detail } : {}),
            ...(injury.returnLabel ? { injuryReturn: injury.returnLabel } : {}),
          }
        : {}),
    };
  });

  const cohortPlayers = researchSources.map((player) =>
    buildAvailableDraftPlayer(player, primaryLookup)
  );
  const statlyZScores = calculateStatlyZScores(
    cohortPlayers,
    selectedCategories,
    categoryDirections
  );
  const multiSeasonSummaries = buildMultiSeasonPlayerSummaries({
    cohortPlayers: researchSources,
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
      ...(ownership ? { leagueStatus: ownership.statusOf(player.id) } : {}),
    };
  });

  // Value over replacement counts the teams that draft, as the draft room does. Until a draft lists
  // them, the league may still fill, so it counts the most teams it can hold.
  const draftingTeams = activeDraft?.orders?.length || (league.settings?.maxTeams ?? 8);
  const teamCount = Math.min(18, Math.max(2, draftingTeams));
  const positionLimits = normalizeDraftPositionLimits(league.settings?.positionLimitsJson);

  return {
    leagueId: league.id,
    seasonYear: league.activeSeason?.year ?? null,
    teamCount,
    positionLimits,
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
    watchlistItems: watchlistRows.map((row) => ({
      playerId: row.playerId,
      priority: row.priority ?? 1,
      ...(row.notes ? { notes: row.notes } : {}),
    })),
    keptPlayerIds: keptPlayers.map((row) => row.playerId),
    ...(ownership?.closedReason ? { closedReason: ownership.closedReason } : {}),
    players,
  };
}
