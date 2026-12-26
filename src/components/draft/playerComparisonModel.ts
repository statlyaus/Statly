import {
  describeClubChange,
  describePositionChange,
  type AflLineupPosition,
  type ClubChangeSummary,
  type PositionChangeSummary,
} from '@/lib/players/positionChange';
import { formatByeRoundsBadge, formatInjurySummary } from '@/lib/players/positionalVorp';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

import {
  resolveTransferSourceClub,
  type ProjectedResearchPlayer,
  type StatDisplayBasis,
} from './playerResearchModel';
import type { CategoryDirections } from './sortDraftPlayers';

export const MAX_COMPARISON_PLAYERS = 4;

export function toggleComparisonPlayerId(
  currentIds: readonly string[],
  playerId: string,
  maxPlayers: number = MAX_COMPARISON_PLAYERS
): string[] {
  if (currentIds.includes(playerId)) {
    return currentIds.filter((id) => id !== playerId);
  }
  if (currentIds.length >= maxPlayers) {
    return [...currentIds];
  }
  return [...currentIds, playerId];
}

export function formatComparisonStatValue(
  value: number | null | undefined,
  category: FantasyCategoryKey,
  statBasis: StatDisplayBasis
): string {
  const categoryData = FANTASY_CATEGORIES[category];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  if (categoryData.format === 'percentage') {
    return `${value.toFixed(1)}%`;
  }
  if (statBasis === 'totals') {
    return Number.isInteger(value)
      ? value.toLocaleString('en-AU')
      : value.toLocaleString('en-AU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  return value.toFixed(categoryData.format === 'decimal' ? 2 : 1);
}

export interface ComparisonPlayerSummary {
  player: ProjectedResearchPlayer;
  gamesPlayed: number;
  timeOnGroundPct: number | null;
  statlyZScore: number | null;
  vorpScore: number | null;
  vorpPosition: AflLineupPosition | null;
  yoyZDelta: number | null;
  adp: number | null;
  adpValueDelta: number | null;
  rosteredPct: number | null;
  byeBadge: string | null;
  injurySummary: string | null;
  isOverallLeader: boolean;
  isVorpLeader: boolean;
  categoryWins: number;
  categoryTies: number;
  positionChange: PositionChangeSummary;
  clubChange: ClubChangeSummary | null;
}

export interface ComparisonCategoryCell {
  playerId: string;
  rawValue: number | null;
  formattedValue: string;
  zScore: number | null;
  isWinner: boolean;
  isTiedTop: boolean;
}

export interface ComparisonCategoryRow {
  category: FantasyCategoryKey;
  label: string;
  abbrev: string;
  direction: CategoryDirection;
  isPunted: boolean;
  cells: ComparisonCategoryCell[];
}

export interface HeadToHeadComparisonResult {
  players: ComparisonPlayerSummary[];
  activeCategoryCount: number;
  rows: ComparisonCategoryRow[];
}

const COMPARISON_EPSILON = 1e-6;

export function buildHeadToHeadComparison(input: {
  players: readonly ProjectedResearchPlayer[];
  categories: readonly FantasyCategoryKey[];
  categoryDirections?: CategoryDirections;
  puntedCategories?: readonly FantasyCategoryKey[];
  statBasis: StatDisplayBasis;
}): HeadToHeadComparisonResult {
  const puntedSet = new Set<FantasyCategoryKey>(input.puntedCategories ?? []);
  const winsByPlayerId = new Map<string, number>();
  const tiesByPlayerId = new Map<string, number>();
  for (const player of input.players) {
    winsByPlayerId.set(player.id, 0);
    tiesByPlayerId.set(player.id, 0);
  }

  const breakdownsByPlayerId = new Map(
    input.players.map((player) => [
      player.id,
      new Map((player.statlyZBreakdown ?? []).map((entry) => [entry.category, entry.zScore])),
    ])
  );

  const rows: ComparisonCategoryRow[] = input.categories
    .filter((category) => Boolean(FANTASY_CATEGORIES[category]))
    .map((category) => {
      const meta = FANTASY_CATEGORIES[category];
      const direction: CategoryDirection =
        input.categoryDirections?.[category] === 'LOW_WINS' ? 'LOW_WINS' : 'HIGH_WINS';
      const isPunted = puntedSet.has(category);

      const rawCells = input.players.map((player) => {
        const hasGames = (player.gamesPlayed ?? 0) > 0;
        const source =
          input.statBasis === 'totals' ? (player.seasonTotals ?? player.stats) : player.stats;
        const candidate = hasGames ? source?.[category] : undefined;
        const rawValue =
          typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : null;
        const zScore = hasGames
          ? (breakdownsByPlayerId.get(player.id)?.get(category) ?? null)
          : null;
        return {
          playerId: player.id,
          rawValue,
          formattedValue: formatComparisonStatValue(rawValue, category, input.statBasis),
          zScore,
        };
      });

      const finiteValues = rawCells
        .map((cell) => cell.rawValue)
        .filter((value): value is number => value !== null);

      let topPlayerIds: string[] = [];
      if (!isPunted && input.players.length >= 2 && finiteValues.length >= 1) {
        const bestValue =
          direction === 'LOW_WINS' ? Math.min(...finiteValues) : Math.max(...finiteValues);
        topPlayerIds = rawCells
          .filter(
            (cell) =>
              cell.rawValue !== null && Math.abs(cell.rawValue - bestValue) <= COMPARISON_EPSILON
          )
          .map((cell) => cell.playerId);

        if (topPlayerIds.length === 1) {
          const winnerId = topPlayerIds[0]!;
          winsByPlayerId.set(winnerId, (winsByPlayerId.get(winnerId) ?? 0) + 1);
        } else if (topPlayerIds.length > 1) {
          for (const tiedId of topPlayerIds) {
            tiesByPlayerId.set(tiedId, (tiesByPlayerId.get(tiedId) ?? 0) + 1);
          }
        }
      }

      const cells: ComparisonCategoryCell[] = rawCells.map((cell) => ({
        ...cell,
        isWinner: topPlayerIds.length === 1 && topPlayerIds[0] === cell.playerId,
        isTiedTop: topPlayerIds.length > 1 && topPlayerIds.includes(cell.playerId),
      }));

      return {
        category,
        label: meta.label,
        abbrev: meta.abbrev ?? meta.shortLabel ?? meta.label,
        direction,
        isPunted,
        cells,
      };
    });

  const scoredZEntries = input.players.map((player) => {
    const hasScoredZ =
      (player.gamesPlayed ?? 0) > 0 &&
      typeof player.statlyZScore === 'number' &&
      Number.isFinite(player.statlyZScore) &&
      (player.statlyZBreakdown?.length ?? 0) > 0;
    return {
      playerId: player.id,
      zScore: hasScoredZ ? (player.statlyZScore ?? null) : null,
    };
  });
  const finiteZ = scoredZEntries
    .map((entry) => entry.zScore)
    .filter((value): value is number => value !== null);
  const bestZ = input.players.length >= 2 && finiteZ.length > 0 ? Math.max(...finiteZ) : null;

  const finiteVorp = input.players
    .map((player) =>
      (player.gamesPlayed ?? 0) > 0 &&
      typeof player.vorpScore === 'number' &&
      Number.isFinite(player.vorpScore)
        ? player.vorpScore
        : null
    )
    .filter((value): value is number => value !== null);
  const bestVorp =
    input.players.length >= 2 && finiteVorp.length > 0 ? Math.max(...finiteVorp) : null;

  const players: ComparisonPlayerSummary[] = input.players.map((player) => {
    const zEntry = scoredZEntries.find((entry) => entry.playerId === player.id);
    const statlyZScore = zEntry?.zScore ?? null;
    const vorpScore =
      (player.gamesPlayed ?? 0) > 0 &&
      typeof player.vorpScore === 'number' &&
      Number.isFinite(player.vorpScore)
        ? player.vorpScore
        : null;
    return {
      player,
      gamesPlayed: player.gamesPlayed ?? 0,
      timeOnGroundPct:
        (player.gamesPlayed ?? 0) > 0 &&
        typeof player.timeOnGroundPct === 'number' &&
        Number.isFinite(player.timeOnGroundPct)
          ? player.timeOnGroundPct
          : null,
      statlyZScore,
      vorpScore,
      vorpPosition: vorpScore !== null ? (player.vorpPosition ?? null) : null,
      yoyZDelta: typeof player.yoyZDelta === 'number' ? player.yoyZDelta : null,
      adp: typeof player.adp === 'number' && Number.isFinite(player.adp) ? player.adp : null,
      adpValueDelta:
        typeof player.adpValueDelta === 'number' && Number.isFinite(player.adpValueDelta)
          ? player.adpValueDelta
          : null,
      rosteredPct:
        typeof player.rosteredPct === 'number' && Number.isFinite(player.rosteredPct)
          ? player.rosteredPct
          : null,
      byeBadge: formatByeRoundsBadge(player.byeRounds),
      injurySummary: formatInjurySummary(player),
      isOverallLeader:
        bestZ !== null &&
        statlyZScore !== null &&
        Math.abs(statlyZScore - bestZ) <= COMPARISON_EPSILON,
      isVorpLeader:
        bestVorp !== null &&
        vorpScore !== null &&
        Math.abs(vorpScore - bestVorp) <= COMPARISON_EPSILON,
      categoryWins: winsByPlayerId.get(player.id) ?? 0,
      categoryTies: tiesByPlayerId.get(player.id) ?? 0,
      positionChange: describePositionChange(player.position, player.previousPosition),
      clubChange: describeClubChange(player.club, resolveTransferSourceClub(player)),
    };
  });

  const activeCategoryCount = rows.filter((row) => !row.isPunted).length;

  return {
    players,
    activeCategoryCount,
    rows,
  };
}
