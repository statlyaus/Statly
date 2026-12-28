import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { parseFocusCategories } from '@/lib/waivers/freeAgentOrder';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import { getTransactionWindow } from '@/server/leagues/transactionWindow';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import {
  loadLatestMatchedInjuriesWithMeta,
  type MatchedPlayerInjury,
} from '@/server/leagues/leaguePlayerResearchReadModel';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import {
  loadTeamCategoryProfile,
  type TeamCategoryProfile,
  type TeamCategoryStanding,
} from '@/server/leagues/teamCategoryProfile';
import {
  buildAvailableDraftPlayer,
  calculateStatlyZScores,
  loadDraftPlayerStatsLookup,
  parseSelectedCategories,
  type DraftPlayerStatsLookup,
} from '@/server/draft/readModels/draftPlayerReadModel';
import {
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
  type PlayerStats,
} from '@/types/fantasyCategories';
import { loadNoLosersClubFacts, type NoLosersClubFact } from '@/server/leagues/noLosersClubFacts';
import { loadDraftPoolIntelligence } from '@/server/players/draftPoolIntelligence';
import { resolveCanonicalPlayerIds } from '@/server/players/playerIdentityService';
import { normalizeAvailableWaiverPlayers } from '@/server/waivers/waiverPlayerIdentity';
import { PrismaWaiverClaimStore } from '@/server/waivers/WaiverProcessingService';
import {
  encodeWaiverActivityCursor,
  loadWaiverOutcomes,
  parseWaiverActivityCursor,
} from '@/server/waivers/waiverActivity';
import { pageAvailablePlayers } from '@/server/waivers/availablePlayerPage';
import { loadClaimDecisionTimes, loadWaiverOnlyHolds } from '@/server/waivers/waiverOnlyPlayers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Claims, balances and activity change with every claim, so a browser must never reuse a response.
const NO_STORE = { 'Cache-Control': 'no-store' };

const DEFAULT_PLAYERS_LIMIT = 100;
const MAX_PLAYERS_LIMIT = 200;
const DEFAULT_ACTIVITY_LIMIT = 50;
const MAX_ACTIVITY_LIMIT = 100;
const MAX_MIN_GAMES = 50;

interface PlayerLite {
  id: string;
  name: string;
  team?: string;
  club?: string;
  position?: string;
  ownership?: number;
  rosteredPct?: number;
  avgPoints?: number;
  averagePoints?: number;
  fantasyPoints?: number;
  gamesPlayed?: number;
  stats?: Partial<PlayerStats>;
  statsTotal?: Partial<PlayerStats>;
  statlyZScore?: number;
  statlyZBreakdown?: Array<{ category: FantasyCategoryKey; value: number; zScore: number }>;
  statlyZMissingCategories?: FantasyCategoryKey[];
  injuryStatus?: MatchedPlayerInjury['status'];
  injuryDetail?: string;
  injuryReturn?: string;
  /** No Losers leagues only: club season record and this round's game (BR-42). */
  noLosersClub?: NoLosersClubFact;
  /** True when the player has a pending claim or recent drop hold and must go through waivers. */
  waiverOnly?: boolean;
  waiverOnlyReason?: 'PENDING_CLAIM' | 'RECENT_DROP';
}

interface WaiverTeamCategoryProfile {
  roundsPlayed: number;
  teamCount: number;
  categories: TeamCategoryStanding[];
  weakCategories: FantasyCategoryKey[];
}

interface RosterLite {
  id: string;
  userId: string;
  teamName: string;
  playerIds: string[];
  bench: string[];
  emergencies: string[];
  leagueId: string;
  updatedAt: string;
  createdAt: string;
}

function readBoundedInt(raw: string | null, fallback: number, max: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(max, parsed));
}

function toPlayerLite(player: {
  id: string;
  name: string;
  club?: string | null;
  position?: string | null;
}): PlayerLite {
  return {
    id: player.id,
    name: player.name,
    team: player.club ?? undefined,
    position: player.position ?? undefined,
  };
}

function toWaiverTeamCategoryProfile(
  profile: TeamCategoryProfile | null
): WaiverTeamCategoryProfile | null {
  if (!profile || profile.roundsPlayed <= 0 || profile.categories.length === 0) return null;
  const bottomHalfFloor = Math.ceil(profile.teamCount / 2);
  const bottomHalf = profile.categories.filter((cat) => cat.rank > bottomHalfFloor);
  const candidates =
    bottomHalf.length > 0 ? bottomHalf : profile.categories.filter((cat) => cat.rank > 1);
  const weakCategories = [...candidates]
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 3)
    .map((cat) => cat.key);
  return {
    roundsPlayed: profile.roundsPlayed,
    teamCount: profile.teamCount,
    categories: profile.categories,
    weakCategories,
  };
}

async function loadCurrentRoster(leagueId: string, userId: string): Promise<RosterLite | null> {
  const member = await prisma.leagueMember.findFirst({
    where: { leagueId, userId },
    select: { id: true, teamName: true },
  });
  if (!member) return null;

  const rosterRows = await prisma.leagueRosterPlayer.findMany({
    where: { leagueId, memberId: member.id },
    orderBy: [{ acquiredAt: 'asc' }, { createdAt: 'asc' }],
    select: { playerId: true, benchPosition: true, createdAt: true, updatedAt: true },
  });

  const playerIds = rosterRows.map((row) => row.playerId);

  // Derive bench order from benchPosition (players with non-null benchPosition, sorted)
  const benchRows = rosterRows
    .filter((row) => row.benchPosition !== null)
    .sort((a, b) => (a.benchPosition ?? 0) - (b.benchPosition ?? 0));
  const bench = benchRows.map((row) => row.playerId);

  const latestUpdate = rosterRows.reduce(
    (latest, row) => (row.updatedAt > latest ? row.updatedAt : latest),
    new Date(0)
  );
  const earliestCreate = rosterRows.reduce(
    (earliest, row) => (row.createdAt < earliest ? row.createdAt : earliest),
    new Date()
  );

  return {
    id: member.id,
    userId,
    teamName: member.teamName,
    playerIds,
    bench,
    emergencies: [],
    leagueId,
    updatedAt: (rosterRows.length > 0 ? latestUpdate : new Date()).toISOString(),
    createdAt: (rosterRows.length > 0 ? earliestCreate : new Date()).toISOString(),
  };
}

interface AvailablePlayers {
  items: PlayerLite[];
  nextCursor: string | null;
  /** Counts over the whole pool; null when no players were asked for. */
  pool: { total: number; poolSize: number; positions: string[] } | null;
  cohortPlayers: Array<ReturnType<typeof buildAvailableDraftPlayer>>;
}

async function loadAvailablePlayers(input: {
  leagueId: string;
  limit: number;
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
  statsLookup: DraftPlayerStatsLookup | null;
  rosteredPctByPlayerId: ReadonlyMap<string, number>;
  injuriesByPlayerId: ReadonlyMap<string, MatchedPlayerInjury>;
  cursor?: string;
  search?: string;
  position?: string;
  availability?: string;
  minGames?: number;
  sort?: string;
  sortDir?: string;
  focusCategories?: readonly FantasyCategoryKey[];
  requestedPlayerId?: string;
}): Promise<AvailablePlayers> {
  if (input.limit <= 0) {
    return { items: [], nextCursor: null, pool: null, cohortPlayers: [] };
  }

  const playerSelect = { id: true, name: true, club: true, position: true } as const;
  const [ownerships, activePlayers] = await Promise.all([
    prisma.leagueRosterPlayer.findMany({
      where: { leagueId: input.leagueId },
      select: { playerId: true },
    }),
    prisma.player.findMany({
      where: { active: true },
      orderBy: { id: 'asc' },
      select: playerSelect,
    }),
  ]);
  // Only rostered players are left out. A player with a pending claim or a recent drop is
  // waiver-only (loadWaiverOnlyHolds): free-agent Add refuses him, so this list is where he is won.
  const unavailablePlayerIds = new Set(ownerships.map((ownership) => ownership.playerId));
  // Keep the name/club grouping only as a transition guard for databases that
  // have not completed the reviewed identity consolidation yet.
  const normalizedPlayers = normalizeAvailableWaiverPlayers(activePlayers, unavailablePlayerIds);
  const waiverHolds = await loadWaiverOnlyHolds(prisma, {
    leagueIds: [input.leagueId],
    playerIds: normalizedPlayers.map((player) => player.id),
  });
  const holdByPlayerId = new Map(waiverHolds.map((hold) => [hold.playerId, hold]));
  const draftPlayersById = new Map(
    normalizedPlayers.map((player) => [
      player.id,
      buildAvailableDraftPlayer(player, input.statsLookup),
    ])
  );
  const statlyZCohortPlayers = [...draftPlayersById.values()];
  const statlyZScores = calculateStatlyZScores(
    statlyZCohortPlayers,
    input.selectedCategories,
    input.categoryDirections
  );
  // With no category to score him on, the total is an empty sum, not an average player's 0.
  const readScore = (playerId: string): number | undefined => {
    const statlyZ = statlyZScores.get(playerId);
    return statlyZ?.breakdown.length ? statlyZ.score : undefined;
  };
  const {
    page: players,
    nextCursor,
    ...pool
  } = pageAvailablePlayers(
    normalizedPlayers.map((player) => {
      const draftPlayer = draftPlayersById.get(player.id);
      const statlyZ = statlyZScores.get(player.id);
      const rosteredPct = input.rosteredPctByPlayerId.get(player.id);
      return {
        ...player,
        statlyZScore: readScore(player.id),
        statlyZBreakdown: statlyZ?.breakdown ?? [],
        stats: draftPlayer?.stats,
        gamesPlayed: draftPlayer?.gamesPlayed,
        rosteredPct,
        waiverOnly: holdByPlayerId.has(player.id),
      };
    }),
    input
  );
  const items = players.map((player) => {
    const draftPlayer =
      draftPlayersById.get(player.id) ?? buildAvailableDraftPlayer(player, input.statsLookup);
    const statlyZScore = statlyZScores.get(player.id);
    const hold = holdByPlayerId.get(player.id);
    const rosteredPct = input.rosteredPctByPlayerId.get(player.id);
    const injury = input.injuriesByPlayerId.get(player.id);

    return {
      id: draftPlayer.id,
      name: draftPlayer.name,
      team: draftPlayer.club,
      club: draftPlayer.club,
      position: draftPlayer.position,
      ownership: rosteredPct ?? 0,
      ...(rosteredPct !== undefined ? { rosteredPct } : {}),
      avgPoints: draftPlayer.avgPoints,
      averagePoints: draftPlayer.averagePoints,
      fantasyPoints: draftPlayer.fantasyPoints,
      gamesPlayed: draftPlayer.gamesPlayed,
      stats: draftPlayer.stats,
      statsTotal: draftPlayer.statsTotal,
      statlyZScore: readScore(player.id),
      statlyZBreakdown: statlyZScore?.breakdown ?? [],
      statlyZMissingCategories: statlyZScore?.missingCategories ?? input.selectedCategories,
      ...(injury
        ? {
            injuryStatus: injury.status,
            ...(injury.detail ? { injuryDetail: injury.detail } : {}),
            ...(injury.returnLabel ? { injuryReturn: injury.returnLabel } : {}),
          }
        : {}),
      waiverOnly: Boolean(hold),
      ...(hold ? { waiverOnlyReason: hold.reason } : {}),
    };
  });

  return { items, nextCursor, pool, cohortPlayers: statlyZCohortPlayers };
}

async function loadLeagueCategories(leagueId: string): Promise<{
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
  noLosers: boolean;
  seasonYear: number | null;
}> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      categoriesJson: true,
      activeSeason: { select: { year: true } },
      settings: { select: { categoryDirectionsJson: true, leagueFormat: true } },
    },
  });
  const parsedCategories = parseSelectedCategories(league?.categoriesJson);
  const selectedCategories =
    parsedCategories.length > 0 ? parsedCategories : [...REAL_DATA_NINE_CATEGORY_PRESET];

  return {
    selectedCategories,
    categoryDirections: normalizeCategoryDirections(
      selectedCategories,
      league?.settings?.categoryDirectionsJson
    ),
    noLosers: league?.settings?.leagueFormat === 'NO_LOSERS',
    seasonYear: league?.activeSeason?.year ?? null,
  };
}

async function loadStatsLookup(leagueId: string): Promise<DraftPlayerStatsLookup | null> {
  try {
    return await loadDraftPlayerStatsLookup();
  } catch (error) {
    logger.warn('Waiver player stat enrichment unavailable', {
      leagueId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: leagueId } = await params;
  const userId = await getAuthenticatedUserId(req);

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) {
    return NextResponse.json({ error: 'League membership required' }, { status: 403 });
  }

  try {
    const url = new URL(req.url);
    const playersLimit = readBoundedInt(
      url.searchParams.get('playersLimit'),
      DEFAULT_PLAYERS_LIMIT,
      MAX_PLAYERS_LIMIT
    );
    const activityLimit = readBoundedInt(
      url.searchParams.get('activityLimit'),
      DEFAULT_ACTIVITY_LIMIT,
      MAX_ACTIVITY_LIMIT
    );
    const playersCursor = url.searchParams.get('playersCursor') || undefined;
    const playersSearch = url.searchParams.get('playersSearch')?.slice(0, 100) || undefined;
    const playersPosition = url.searchParams.get('playersPosition')?.toUpperCase() || undefined;
    const playersAvailability =
      url.searchParams.get('playersAvailability')?.toUpperCase() || undefined;
    const playersMinGames = readBoundedInt(
      url.searchParams.get('playersMinGames'),
      0,
      MAX_MIN_GAMES
    );
    const playersSort = url.searchParams.get('playersSort') || undefined;
    const playersSortDir = url.searchParams.get('playersSortDir') || undefined;
    const rawPlayersFocus = url.searchParams.get('playersFocus');
    const requestedPlayerId = url.searchParams.get('playerId') || undefined;
    const activityCursor = url.searchParams.get('activityCursor') || undefined;
    const activityBefore = activityCursor ? parseWaiverActivityCursor(activityCursor) : null;
    // Claims and the FAAB balance come from Prisma. The member is looked up there too: the
    // membership check can return a Firestore member id for leagues that exist only in Firestore.
    const [
      { selectedCategories, categoryDirections, noLosers, seasonYear },
      statsLookup,
      member,
      injuriesMeta,
      rawTeamProfile,
    ] = await Promise.all([
      loadLeagueCategories(leagueId),
      // Only the player list shows stats, and the league overview asks for no players.
      playersLimit > 0 ? loadStatsLookup(leagueId) : null,
      prisma.leagueMember.findFirst({
        where: { leagueId, userId },
        select: { id: true },
      }),
      playersLimit > 0 ? loadLatestMatchedInjuriesWithMeta() : null,
      playersLimit > 0
        ? loadTeamCategoryProfile({ leagueId, viewerUserId: userId }).catch((error: unknown) => {
            logger.warn('Waiver team category profile unavailable', { leagueId, error });
            return null;
          })
        : null,
    ]);

    const focusCategories = parseFocusCategories(rawPlayersFocus, selectedCategories);
    const statsSeason = statsLookup?.byId.values().next().value?.statsSeason ?? null;
    const poolIntelligence =
      playersLimit > 0
        ? await loadDraftPoolIntelligence({
            statsSeason,
            targetSeasonYear: seasonYear,
          }).catch((error: unknown) => {
            logger.warn('Waiver pool market intelligence unavailable', { leagueId, error });
            return null;
          })
        : null;

    const waiverStore = new PrismaWaiverClaimStore();
    const [memberClaims, rawActivity, waiverSettings, roster, availablePlayersResult] =
      await Promise.all([
        member ? waiverStore.loadMemberClaims(leagueId, member.id) : Promise.resolve([]),
        // Activity is the league's published waiver outcomes, from Prisma.
        loadWaiverOutcomes(leagueId, {
          limit: activityLimit,
          ...(activityBefore ?? {}),
        }),
        waiverStore.loadWaiverSettings(leagueId),
        loadCurrentRoster(leagueId, userId),
        loadAvailablePlayers({
          leagueId,
          limit: playersLimit,
          cursor: playersCursor,
          search: playersSearch,
          position: playersPosition,
          availability: playersAvailability,
          minGames: playersMinGames,
          sort: playersSort,
          sortDir: playersSortDir,
          focusCategories,
          requestedPlayerId,
          selectedCategories,
          categoryDirections,
          statsLookup,
          rosteredPctByPlayerId: poolIntelligence?.rosteredPctByPlayerId ?? new Map(),
          injuriesByPlayerId: injuriesMeta?.detailsByPlayerId ?? new Map(),
        }),
      ]);

    // BR-42: in a No Losers league each free agent shows his club's record and next game.
    if (noLosers && availablePlayersResult.items.length > 0) {
      const facts = await loadNoLosersClubFacts({
        leagueId,
        players: availablePlayersResult.items,
      }).catch((error: unknown) => {
        logger.warn('No Losers club facts unavailable', { leagueId, error });
        return null;
      });
      if (facts) {
        availablePlayersResult.items = availablePlayersResult.items.map((player) =>
          facts[player.id] ? { ...player, noLosersClub: facts[player.id] } : player
        );
      }
    }

    const [remainingFAAB, waiverPriority, transactionWindow, decisionTimes] = await Promise.all([
      member
        ? waiverStore.loadRemainingFaab(leagueId, member.id, waiverSettings)
        : Promise.resolve(undefined),
      member
        ? waiverStore.loadMemberWaiverPriority(leagueId, member.id)
        : Promise.resolve(undefined),
      // The guard the claim and add routes ask, so the tab never offers a move they will refuse.
      getTransactionWindow(leagueId, prisma, { memberId: member?.id }),
      // A failed read here only leaves the days off the claims; the page still loads.
      memberClaims.some((claim) => claim.status === 'PENDING')
        ? loadClaimDecisionTimes(prisma, leagueId).catch((error: unknown) => {
            logger.warn('Waiver decision days unavailable', { leagueId, error });
            return new Map<string, Date>();
          })
        : Promise.resolve(new Map<string, Date>()),
    ]);
    const rawClaims = memberClaims.map((claim) => ({
      id: claim.id,
      userId: claim.userId,
      teamId: claim.teamId,
      playerId: claim.playerId,
      ...(claim.dropPlayerId ? { dropPlayerId: claim.dropPlayerId } : {}),
      priority: claim.priority,
      status: claim.status,
      createdAt: claim.createdAt.toISOString(),
      processingAt: claim.processingAt?.toISOString(),
      ...(claim.status === 'PENDING' && decisionTimes.has(claim.playerId)
        ? { settlesAt: decisionTimes.get(claim.playerId)?.toISOString() }
        : {}),
      processedAt: claim.processedAt?.toISOString(),
      ...(typeof claim.bidAmount === 'number' ? { bidAmount: claim.bidAmount } : {}),
    }));

    const responsePlayerIds = [
      ...rawClaims.flatMap((claim) => [claim.playerId, claim.dropPlayerId].filter(Boolean)),
      ...rawActivity.flatMap((item) => [item.playerId, item.dropPlayerId].filter(Boolean)),
    ] as string[];
    const canonicalPlayerIds = await resolveCanonicalPlayerIds(responsePlayerIds);
    const canonicalizePlayerId = (playerId: string) =>
      canonicalPlayerIds.get(playerId.trim()) ?? playerId;
    const claims = rawClaims.map((claim) => ({
      ...claim,
      playerId: canonicalizePlayerId(claim.playerId),
      ...(claim.dropPlayerId ? { dropPlayerId: canonicalizePlayerId(claim.dropPlayerId) } : {}),
    }));
    const activity = rawActivity.map((item) => ({
      ...item,
      ...(item.playerId ? { playerId: canonicalizePlayerId(item.playerId) } : {}),
      ...(item.dropPlayerId ? { dropPlayerId: canonicalizePlayerId(item.dropPlayerId) } : {}),
    }));

    const playerIdsForIndex = new Set<string>();
    for (const player of availablePlayersResult.items) playerIdsForIndex.add(player.id);
    for (const playerId of roster?.playerIds ?? []) playerIdsForIndex.add(playerId);
    for (const claim of claims) {
      playerIdsForIndex.add(claim.playerId);
      if (claim.dropPlayerId) playerIdsForIndex.add(claim.dropPlayerId);
    }
    for (const item of activity) {
      if (item.playerId) playerIdsForIndex.add(item.playerId);
      if (item.dropPlayerId) playerIdsForIndex.add(item.dropPlayerId);
    }

    const indexPlayers =
      playerIdsForIndex.size > 0
        ? await prisma.player.findMany({
            where: { id: { in: [...playerIdsForIndex] } },
            select: { id: true, name: true, club: true, position: true },
          })
        : [];
    const playersIndex: Record<string, PlayerLite> = Object.fromEntries(
      indexPlayers.map((player) => [player.id, toPlayerLite(player)])
    );
    if (statsLookup && (roster?.playerIds.length ?? 0) > 0) {
      const rosterIdSet = new Set(roster?.playerIds ?? []);
      const rosterDraftPlayers = indexPlayers
        .filter((player) => rosterIdSet.has(player.id))
        .map((player) =>
          buildAvailableDraftPlayer(
            {
              id: player.id,
              name: player.name,
              club: player.club ?? '',
              position: player.position ?? '',
            },
            statsLookup
          )
        );
      const rosterZScores = calculateStatlyZScores(
        [...availablePlayersResult.cohortPlayers, ...rosterDraftPlayers],
        selectedCategories,
        categoryDirections
      );
      for (const draftPlayer of rosterDraftPlayers) {
        if (!statsLookup.byId.has(draftPlayer.id)) continue;
        const statlyZ = rosterZScores.get(draftPlayer.id);
        playersIndex[draftPlayer.id] = {
          ...playersIndex[draftPlayer.id],
          id: draftPlayer.id,
          name: draftPlayer.name,
          team: draftPlayer.club || playersIndex[draftPlayer.id]?.team,
          position: draftPlayer.position || playersIndex[draftPlayer.id]?.position,
          gamesPlayed: draftPlayer.gamesPlayed,
          stats: draftPlayer.stats,
          ...(statlyZ?.breakdown.length
            ? {
                statlyZScore: statlyZ.score,
                statlyZBreakdown: statlyZ.breakdown,
              }
            : {}),
        };
      }
    }
    for (const player of availablePlayersResult.items) {
      playersIndex[player.id] = player;
    }

    const lastActivity = activity[activity.length - 1];
    const teamCategoryProfile = toWaiverTeamCategoryProfile(rawTeamProfile);

    return NextResponse.json(
      {
        claims,
        roster,
        activity,
        selectedCategories,
        categoryDirections,
        ...(teamCategoryProfile ? { teamCategoryProfile } : {}),
        remainingFAAB,
        waiverPriority,
        initialSettings: { waiverSettings },
        availablePlayers: availablePlayersResult.items,
        playersIndex,
        nextPlayersCursor: availablePlayersResult.nextCursor,
        ...(availablePlayersResult.pool ? { playerPool: availablePlayersResult.pool } : {}),
        activityNextCursor: lastActivity ? encodeWaiverActivityCursor(lastActivity) : null,
        activityHasMore: activity.length === activityLimit,
        ...(transactionWindow.open ? {} : { closedReason: transactionWindow.reason }),
      },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    logger.error('Failed to load league waivers', {
      leagueId,
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ error: 'Failed to load waiver data' }, { status: 500 });
  }
}
