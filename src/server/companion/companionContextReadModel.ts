import 'server-only';

import { normalizeCategoryDirections } from '@/lib/leagues/categoryDirections';
import { matchCategoryPreset } from '@/lib/leagues/categoryPresets';
import { prisma } from '@/lib/prisma';
import {
  loadLeagueMatchupReadModel,
  type LeagueMatchupCard,
  type LeagueMatchupCategoryRow,
  type LeagueMatchupReadModel,
} from '@/server/leagues/matchupReadModel';
import { getTransactionWindow } from '@/server/leagues/transactionWindow';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { loadLeaguePlayerStatuses } from '@/server/players/leaguePlayers';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';
import {
  FANTASY_CATEGORIES,
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

export class CompanionContextError extends Error {
  constructor(
    public readonly code: 'FORBIDDEN',
    message: string,
    public readonly status: 403
  ) {
    super(message);
    this.name = 'CompanionContextError';
  }
}

export interface CompanionLeagueSummary {
  id: string;
  name: string;
  teamName: string;
  presetName: string | null;
  categories: FantasyCategoryKey[];
}

export type CompanionPlayerAvailability = 'your-team' | 'owned' | 'waivers' | 'free-agent';

export interface CompanionPlayerCategoryStat {
  key: FantasyCategoryKey;
  shortLabel: string;
  perGame: number | null;
  zScore: number | null;
}

export interface CompanionPlayerBadgeEntry {
  id: string;
  name: string;
  club: string;
  position: string;
  games: number;
  rank: number | null;
  overallZ: number | null;
  topCategories: string[];
  categoryStats: CompanionPlayerCategoryStat[];
  availability: CompanionPlayerAvailability;
  ownerTeamName: string | null;
}

export interface CompanionMatchupCategorySummary {
  key: FantasyCategoryKey;
  shortLabel: string;
  myValue: number | null;
  opponentValue: number | null;
  state: 'winning' | 'losing' | 'tied';
  margin: number | null;
}

export interface CompanionMatchupSummary {
  round: number;
  status: 'SCHEDULED' | 'LIVE' | 'FINAL';
  provisional: boolean;
  myTeamName: string;
  opponentTeamName: string;
  wins: number;
  losses: number;
  draws: number;
  categories: CompanionMatchupCategorySummary[];
  swingCategories: CompanionMatchupCategorySummary[];
}

export interface CompanionContextPayload {
  leagues: CompanionLeagueSummary[];
  activeLeagueId: string | null;
  players: CompanionPlayerBadgeEntry[];
  matchup: CompanionMatchupSummary | null;
  /** Why `matchup` is null for the active league, with the round when there is one to name. */
  matchupState: CompanionMatchupState | null;
  matchupRound: number | null;
}

export type CompanionMatchupState = 'bye' | 'not-playing' | 'pre-season';

const TOP_CATEGORY_Z_THRESHOLD = 0.35;

function roundDisplayStat(value: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Number(value.toFixed(2)) : null;
}

function mapViewerMatchup(
  card: LeagueMatchupCard,
  viewerMemberId: string
): CompanionMatchupSummary | null {
  const isHome = card.homeMember?.id === viewerMemberId;
  const isAway = card.awayMember?.id === viewerMemberId;
  if (!isHome && !isAway) return null;
  if (!card.homeMember || !card.awayMember) return null;

  const myMember = isHome ? card.homeMember : card.awayMember;
  const oppMember = isHome ? card.awayMember : card.homeMember;
  const wins = isHome ? card.homeCategoryWins : card.awayCategoryWins;
  const losses = isHome ? card.awayCategoryWins : card.homeCategoryWins;

  const mapRow = (row: LeagueMatchupCategoryRow): CompanionMatchupCategorySummary => {
    const rawMy = isHome ? row.homeValue : row.awayValue;
    const rawOpp = isHome ? row.awayValue : row.homeValue;
    const myValue = roundDisplayStat(rawMy);
    const opponentValue = roundDisplayStat(rawOpp);
    const state: 'winning' | 'losing' | 'tied' =
      row.winner === 'draw'
        ? 'tied'
        : (isHome && row.winner === 'home') || (!isHome && row.winner === 'away')
          ? 'winning'
          : 'losing';

    let margin: number | null = null;
    if (typeof rawMy === 'number' && typeof rawOpp === 'number') {
      const signedDiff = row.direction === 'LOW_WINS' ? rawOpp - rawMy : rawMy - rawOpp;
      margin = Number(signedDiff.toFixed(2));
    }

    return {
      key: row.category,
      shortLabel: row.shortLabel,
      myValue,
      opponentValue,
      state,
      margin,
    };
  };

  const categories = card.categoryRows.map(mapRow);

  // Before bounce-down (SCHEDULED), every category is 0 vs 0 so listing swing categories is noise.
  const swingCategories =
    card.status === 'SCHEDULED'
      ? []
      : [...categories]
          .filter((cat) => cat.myValue !== null && cat.opponentValue !== null)
          .sort((a, b) => {
            const denomA = Math.max(Math.abs(a.myValue ?? 0) + Math.abs(a.opponentValue ?? 0), 1);
            const denomB = Math.max(Math.abs(b.myValue ?? 0) + Math.abs(b.opponentValue ?? 0), 1);
            const ratioA = Math.abs(a.margin ?? 0) / denomA;
            const ratioB = Math.abs(b.margin ?? 0) / denomB;
            return ratioA - ratioB;
          })
          .slice(0, 3);

  return {
    round: card.round,
    status: card.status,
    provisional: card.provisional,
    myTeamName: myMember.teamName,
    opponentTeamName: oppMember.teamName,
    wins,
    losses,
    draws: card.drawnCategories,
    categories,
    swingCategories,
  };
}

function describeMissingMatchup(
  model: LeagueMatchupReadModel | null
): Pick<CompanionContextPayload, 'matchupState' | 'matchupRound'> {
  if (model?.viewerBye) return { matchupState: 'bye', matchupRound: model.round };
  const hasStarted =
    model?.competitionStatus === 'ACTIVE' || model?.competitionStatus === 'COMPLETE';
  return hasStarted && model.roundContext
    ? { matchupState: 'not-playing', matchupRound: model.round }
    : { matchupState: 'pre-season', matchupRound: null };
}

export async function loadCompanionContext(input: {
  userId: string;
  requestedLeagueId?: string | null;
}): Promise<CompanionContextPayload> {
  const memberships = await prisma.leagueMember.findMany({
    where: {
      userId: input.userId,
      isActive: true,
      status: 'ACTIVE',
    },
    orderBy: [{ joinedAt: 'desc' }],
    select: {
      id: true,
      teamName: true,
      league: {
        select: {
          id: true,
          name: true,
          categoriesJson: true,
          settings: {
            select: {
              categoryDirectionsJson: true,
            },
          },
        },
      },
    },
  });

  if (memberships.length === 0) {
    return {
      leagues: [],
      activeLeagueId: null,
      players: [],
      matchup: null,
      matchupState: null,
      matchupRound: null,
    };
  }

  const leagues: CompanionLeagueSummary[] = memberships.map((membership) => {
    const categories = normalizeFantasyCategoryKeys(
      Array.isArray(membership.league.categoriesJson)
        ? (membership.league.categoriesJson as string[])
        : [],
      [...REAL_DATA_NINE_CATEGORY_PRESET]
    );
    const directions = normalizeCategoryDirections(
      categories,
      membership.league.settings?.categoryDirectionsJson as
        Partial<Record<FantasyCategoryKey, CategoryDirection>> | null | undefined
    );
    const preset = matchCategoryPreset(categories, directions);
    return {
      id: membership.league.id,
      name: membership.league.name,
      teamName: membership.teamName,
      presetName: preset?.name ?? null,
      categories,
    };
  });

  const activeIndex = input.requestedLeagueId
    ? memberships.findIndex((m) => m.league.id === input.requestedLeagueId)
    : 0;
  if (activeIndex < 0) {
    throw new CompanionContextError(
      'FORBIDDEN',
      'You are not an active member of that league.',
      403
    );
  }

  const activeMembership = memberships[activeIndex]!;
  const activeLeagueSummary = leagues[activeIndex]!;
  const activeCategories = activeLeagueSummary.categories;
  const activeDirections = normalizeCategoryDirections(
    activeCategories,
    activeMembership.league.settings?.categoryDirectionsJson as
      Partial<Record<FantasyCategoryKey, CategoryDirection>> | null | undefined
  );

  const season = await resolveCurrentStatsSeason();

  // Fail closed on Prisma or live-stats errors (AGENTS.md Review Rule 4) rather than caching degraded state.
  const [window, rankingsResult, activePlayers, matchupModel] = await Promise.all([
    getTransactionWindow(activeLeagueSummary.id, prisma, { memberId: activeMembership.id }),
    getCategoryRankings({
      season,
      limit: 0,
      categories: activeCategories,
      categoryDirections: activeDirections,
    }),
    prisma.player.findMany({
      where: { active: true },
      orderBy: [{ name: 'asc' }],
      select: { id: true, name: true, club: true, position: true },
    }),
    loadLeagueMatchupReadModel({
      leagueId: activeLeagueSummary.id,
      userId: input.userId,
      canManage: false,
    }),
  ]);

  const statuses = await loadLeaguePlayerStatuses(
    {
      leagueId: activeLeagueSummary.id,
      memberId: activeMembership.id,
      // BR-12: inside its exclusive window the Bloodsucker takes anyone unowned, held or not.
      ignoresWaivers: window.open && window.bloodsuckerExclusive === true,
    },
    [
      ...new Set([
        ...rankingsResult.players.map((player) => player.playerId),
        ...activePlayers.map((player) => player.id),
      ]),
    ]
  );

  const resolveAvailability = (
    playerId: string
  ): { availability: CompanionPlayerAvailability; ownerTeamName: string | null } => {
    const status = statuses.get(playerId);
    switch (status?.kind) {
      case 'yours':
        return { availability: 'your-team', ownerTeamName: activeMembership.teamName };
      case 'owned':
        return { availability: 'owned', ownerTeamName: status.teamName };
      case 'waivers':
        return { availability: 'waivers', ownerTeamName: null };
      default:
        return { availability: 'free-agent', ownerTeamName: null };
    }
  };

  const seenPlayerIds = new Set<string>();
  const players: CompanionPlayerBadgeEntry[] = [];

  for (const ranked of rankingsResult.players) {
    seenPlayerIds.add(ranked.playerId);
    const categoryStats: CompanionPlayerCategoryStat[] = activeCategories
      .map((cat) => {
        const entry = ranked.categories[cat];
        return {
          key: cat,
          shortLabel: FANTASY_CATEGORIES[cat]?.shortLabel ?? cat,
          perGame: roundDisplayStat(entry?.perGame ?? null),
          zScore: roundDisplayStat(entry?.zScore ?? null),
        };
      })
      .filter((item) => item.perGame !== null || item.zScore !== null);

    const topCategories = categoryStats
      .filter(
        (entry): entry is CompanionPlayerCategoryStat & { zScore: number } =>
          typeof entry.zScore === 'number' && entry.zScore >= TOP_CATEGORY_Z_THRESHOLD
      )
      .sort((a, b) => b.zScore - a.zScore)
      .slice(0, 2)
      .map((entry) => entry.shortLabel);

    const { availability, ownerTeamName } = resolveAvailability(ranked.playerId);
    players.push({
      id: ranked.playerId,
      name: ranked.playerName,
      club: ranked.team,
      position: ranked.position,
      games: typeof ranked.games === 'number' && Number.isFinite(ranked.games) ? ranked.games : 0,
      rank: ranked.rank,
      overallZ: Number(ranked.overall.toFixed(2)),
      topCategories,
      categoryStats,
      availability,
      ownerTeamName,
    });
  }

  // Merge active players who have not played a match yet this season (Opening Round / bye / rookies)
  // so they still receive accurate Your team / Owned / FA availability badges.
  for (const player of activePlayers) {
    if (seenPlayerIds.has(player.id)) continue;
    const { availability, ownerTeamName } = resolveAvailability(player.id);
    players.push({
      id: player.id,
      name: player.name,
      club: player.club,
      position: player.position,
      games: 0,
      rank: null,
      overallZ: null,
      topCategories: [],
      categoryStats: [],
      availability,
      ownerTeamName,
    });
  }

  const viewerCard =
    matchupModel?.matchups.find(
      (card) =>
        card.homeMember?.id === activeMembership.id || card.awayMember?.id === activeMembership.id
    ) ?? null;
  const matchup = viewerCard ? mapViewerMatchup(viewerCard, activeMembership.id) : null;

  return {
    leagues,
    activeLeagueId: activeLeagueSummary.id,
    players,
    matchup,
    ...(matchup
      ? { matchupState: null, matchupRound: null }
      : describeMissingMatchup(matchupModel)),
  };
}
