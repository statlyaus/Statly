import 'server-only';

import { getPlayerPosition } from '@/lib/playerPositionMapping';
import { prisma } from '@/lib/prisma';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import {
  categoryAggregation,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
  type ScoringStatKey,
} from '@/types/fantasyCategories';

/** Any selectable fantasy scoring category (defaults to the nine-category Statly Standard preset). */
export type RankingCategory = FantasyCategoryKey;

/**
 * Each scoring stat's key under `statsJson` in a PostgreSQL `PlayerMatchStat` row (written by
 * `etl/processFootywireData.ts` with the keys of `etl/normalizePlayerRow.ts`).
 * Only this key is read: a stat the row does not report is missing, never estimated.
 */
export const RANKING_ETL_KEY: Record<ScoringStatKey, string> = {
  goals: 'goals',
  kicks: 'kicks',
  handballs: 'handballs',
  disposals: 'disposals',
  marks: 'marks',
  tackles: 'tackles',
  hitouts: 'hit_outs',
  clearances: 'clearances',
  inside50s: 'inside_50s',
  rebound50s: 'rebound_50s',
  clangers: 'clangers',
  contestedPossessions: 'contested_possessions',
  uncontestedPossessions: 'uncontested_possessions',
  freesFor: 'frees_for',
  freesAgainst: 'frees_against',
  onePercenters: 'one_percenters',
  goalAssists: 'goal_assists',
  timeOnGroundPct: 'tog_pct',
  disposalEffPct: 'disposal_efficiency',
  turnovers: 'turnovers',
  intercepts: 'intercepts',
  metresGained: 'metres_gained',
  contestedMarks: 'contested_marks',
  effectiveDisposals: 'effective_disposals',
  scoreInvolvements: 'score_involvements',
};

/** A category the player never reported is null in both fields. */
export interface CategoryRanking {
  /** The real per-game average (or pooled ratio for percentage categories) over reported games. */
  perGame: number | null;
  /** Sample-size adjusted strength; negated for a LOW_WINS category. */
  zScore: number | null;
}

export interface PlayerRanking {
  playerId: string;
  playerName: string;
  team: string;
  position: string;
  games: number;
  /** Sum of the reported categories' z-scores. */
  overall: number;
  rank: number;
  categories: Partial<Record<RankingCategory, CategoryRanking>>;
}

export interface RankingsResponse {
  players: PlayerRanking[];
  meta: {
    period: string;
    position?: string;
    sortBy: string;
    totalPlayers: number;
    /** Null for a category no ranked player reported. */
    averages: Partial<Record<RankingCategory, number | null>>;
    stdDevs: Partial<Record<RankingCategory, number | null>>;
  };
}

function shrinkToLeagueAverage(observed: number, games: number, leagueAvg: number, k = 3): number {
  const weight = games / (games + k);
  return weight * observed + (1 - weight) * leagueAvg;
}

function calculateZScore(value: number, mean: number, stdDev: number): number {
  if (stdDev === 0) return 0;
  return (value - mean) / stdDev;
}

function perCategory<T>(
  categories: readonly RankingCategory[],
  value: (category: RankingCategory) => T
): Record<RankingCategory, T> {
  return Object.fromEntries(categories.map((category) => [category, value(category)])) as Record<
    RankingCategory,
    T
  >;
}

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function readStat(statValues: Record<string, unknown>, key: ScoringStatKey): number | null {
  return finiteOrNull(statValues[RANKING_ETL_KEY[key]] ?? statValues[key]);
}

export interface RankingsOptions {
  season: number;
  /** season, last3, last5, last10, round={n}, since={date} */
  period?: string;
  /** ALL, DEF, MID, RUC, FWD */
  position?: string | null;
  /** overall, name or a category */
  sortBy?: string;
  sortDirection?: string;
  /** 0 means no limit */
  limit?: number;
  search?: string | null;
  /** Categories to rank. Defaults to REAL_DATA_NINE_CATEGORY_PRESET. */
  categories?: readonly RankingCategory[];
  /** Defaults to HIGH_WINS for every category; LOW_WINS negates that category's z-score. */
  categoryDirections?: Partial<Record<RankingCategory, CategoryDirection>>;
}

/** Category z-score rankings from PostgreSQL `PlayerMatchStat`. Shared by the API route and page. */
export async function getCategoryRankings({
  season,
  period = 'season',
  position = null,
  sortBy = 'overall',
  sortDirection = 'desc',
  limit = 0,
  search = null,
  categories: requestedCategories,
  categoryDirections,
}: RankingsOptions): Promise<RankingsResponse> {
  const activeCategories: readonly RankingCategory[] =
    requestedCategories && requestedCategories.length > 0
      ? requestedCategories
      : REAL_DATA_NINE_CATEGORY_PRESET;
  const directions = normalizeCategoryDirections(activeCategories, categoryDirections);

  const where: {
    season: number;
    roundNumber?: number;
    lastUpdatedAt?: { gte: Date };
  } = { season };

  if (period.startsWith('round=')) {
    const roundNum = Number.parseInt(period.split('=')[1] ?? '', 10);
    if (Number.isFinite(roundNum)) where.roundNumber = roundNum;
  } else if (period.startsWith('since=')) {
    const sinceDate = new Date(period.split('=')[1] ?? '');
    if (Number.isFinite(sinceDate.getTime())) where.lastUpdatedAt = { gte: sinceDate };
  }

  const lastN = period.startsWith('last') ? Number.parseInt(period.substring(4), 10) : null;
  const maxGamesPerPlayer = lastN && Number.isFinite(lastN) && lastN > 0 ? lastN : null;

  const rows = await prisma.playerMatchStat.findMany({
    where,
    select: {
      id: true,
      playerId: true,
      playerName: true,
      team: true,
      roundNumber: true,
      statsJson: true,
      player: {
        select: {
          id: true,
          name: true,
          club: true,
          position: true,
        },
      },
    },
    orderBy: [{ roundNumber: 'desc' }, { id: 'asc' }],
  });

  const playerAggregates = new Map<
    string,
    {
      playerId: string;
      playerName: string;
      team: string;
      position: string;
      games: number;
      totals: Record<RankingCategory, number>;
      ratioNumerators: Record<RankingCategory, number>;
      ratioDenominators: Record<RankingCategory, number>;
      gamesReported: Record<RankingCategory, number>;
    }
  >();

  for (const row of rows) {
    const playerName = (row.player?.name ?? row.playerName ?? '').trim();
    if (!playerName || playerName.includes('____')) continue;

    const stats = row.statsJson;
    if (!stats || typeof stats !== 'object' || Array.isArray(stats)) continue;
    const statValues = stats as Record<string, unknown>;

    const team = row.player?.club || row.team || 'Unknown';
    const playerKey = row.player?.id ?? row.playerId ?? `${playerName}_${team}`;

    const canonicalPosition = row.player?.position?.trim();
    const rawPosition = typeof statValues.position === 'string' ? statValues.position : undefined;

    const aggregate = playerAggregates.get(playerKey) ?? {
      playerId: playerKey,
      playerName,
      team,
      position: canonicalPosition || getPlayerPosition(rawPosition),
      games: 0,
      totals: perCategory(activeCategories, () => 0),
      ratioNumerators: perCategory(activeCategories, () => 0),
      ratioDenominators: perCategory(activeCategories, () => 0),
      gamesReported: perCategory(activeCategories, () => 0),
    };

    if (maxGamesPerPlayer !== null && aggregate.games >= maxGamesPerPlayer) {
      continue;
    }

    aggregate.games += 1;
    for (const category of activeCategories) {
      const aggregation = categoryAggregation(category);
      if (aggregation.kind === 'ratio') {
        const num = readStat(statValues, aggregation.numerator);
        const den = readStat(statValues, aggregation.denominator);
        if (num === null || den === null || den <= 0) continue;
        aggregate.ratioNumerators[category] += num;
        aggregate.ratioDenominators[category] += den;
        aggregate.gamesReported[category] += 1;
        continue;
      }

      const value = readStat(statValues, category);
      if (value === null) continue;
      aggregate.totals[category] += value;
      aggregate.gamesReported[category] += 1;
    }
    playerAggregates.set(playerKey, aggregate);
  }

  const allPlayers = Array.from(playerAggregates.values())
    .filter((data) => activeCategories.some((category) => data.gamesReported[category] > 0))
    .map((data) => ({
      ...data,
      perGameStats: perCategory(activeCategories, (category) => {
        const aggregation = categoryAggregation(category);
        if (aggregation.kind === 'ratio') {
          const den = data.ratioDenominators[category];
          return den > 0 ? (data.ratioNumerators[category] / den) * aggregation.scale : null;
        }
        return data.gamesReported[category] > 0
          ? data.totals[category] / data.gamesReported[category]
          : null;
      }),
    }));

  const leagueAverages = perCategory<number | null>(activeCategories, () => null);
  const stdDevs = perCategory<number | null>(activeCategories, () => null);
  const ratioLeagueRates = perCategory<number | null>(activeCategories, () => null);
  const ratioImpactMeans = perCategory<number | null>(activeCategories, () => null);

  // Compute league-wide means and standard deviations on the full player pool before any position
  // or search filter, so filtering to a single position never distorts z-scores.
  activeCategories.forEach((cat) => {
    const aggregation = categoryAggregation(cat);
    if (aggregation.kind === 'ratio') {
      const totalNum = allPlayers.reduce((sum, p) => sum + p.ratioNumerators[cat], 0);
      const totalDen = allPlayers.reduce((sum, p) => sum + p.ratioDenominators[cat], 0);
      if (totalDen <= 0) return;

      const leagueRate = totalNum / totalDen;
      ratioLeagueRates[cat] = leagueRate;
      leagueAverages[cat] = leagueRate * aggregation.scale;

      const impacts = allPlayers
        .filter((p) => p.gamesReported[cat] > 0 && p.ratioDenominators[cat] > 0)
        .map(
          (p) =>
            (p.ratioNumerators[cat] - leagueRate * p.ratioDenominators[cat]) / p.gamesReported[cat]
        );
      if (impacts.length === 0) return;
      const mean = impacts.reduce((sum, val) => sum + val, 0) / impacts.length;
      const variance =
        impacts.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / impacts.length;
      ratioImpactMeans[cat] = mean;
      stdDevs[cat] = Math.sqrt(variance);
      return;
    }

    const values = allPlayers
      .map((p) => p.perGameStats[cat])
      .filter((value): value is number => value !== null);
    if (values.length === 0) return;
    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const variance = values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / values.length;
    leagueAverages[cat] = mean;
    stdDevs[cat] = Math.sqrt(variance);
  });

  const rankedPlayers: Omit<PlayerRanking, 'rank'>[] = allPlayers.map((player) => {
    let overallScore = 0;
    const categoryScores = perCategory<CategoryRanking>(activeCategories, (cat) => {
      const perGame = player.perGameStats[cat];
      const stdDev = stdDevs[cat];
      if (perGame === null || stdDev === null) {
        return { perGame: null, zScore: null };
      }

      const sign = directions[cat] === 'LOW_WINS' ? -1 : 1;
      const aggregation = categoryAggregation(cat);

      if (aggregation.kind === 'ratio') {
        const leagueRate = ratioLeagueRates[cat];
        const impactMean = ratioImpactMeans[cat];
        if (leagueRate === null || impactMean === null || player.gamesReported[cat] <= 0) {
          return { perGame: null, zScore: null };
        }
        const rawImpact =
          (player.ratioNumerators[cat] - leagueRate * player.ratioDenominators[cat]) /
          player.gamesReported[cat];
        const adjustedImpact = shrinkToLeagueAverage(
          rawImpact,
          player.gamesReported[cat],
          impactMean,
          3
        );
        const zScore = sign * calculateZScore(adjustedImpact, impactMean, stdDev);
        overallScore += zScore;
        return { perGame, zScore };
      }

      const mean = leagueAverages[cat];
      if (mean === null) return { perGame: null, zScore: null };

      const adjustedRate = shrinkToLeagueAverage(perGame, player.gamesReported[cat], mean, 3);
      const zScore = sign * calculateZScore(adjustedRate, mean, stdDev);

      overallScore += zScore;
      return { perGame, zScore };
    });

    return {
      playerId: player.playerId,
      playerName: player.playerName,
      team: player.team,
      position: player.position,
      games: player.games,
      overall: overallScore,
      categories: categoryScores,
    };
  });

  let finalPlayers = rankedPlayers;

  if (position && position !== 'ALL') {
    const requested = position.toUpperCase();
    finalPlayers = finalPlayers.filter((p) =>
      p.position.toUpperCase().split('/').includes(requested)
    );
  }

  if (search) {
    const query = search.toLowerCase();
    finalPlayers = finalPlayers.filter(
      (p) => p.playerName.toLowerCase().includes(query) || p.team.toLowerCase().includes(query)
    );
  }

  if (sortBy === 'overall') {
    finalPlayers.sort((a, b) =>
      sortDirection === 'asc' ? a.overall - b.overall : b.overall - a.overall
    );
  } else if (sortBy === 'name') {
    finalPlayers.sort((a, b) =>
      sortDirection === 'asc'
        ? a.playerName.localeCompare(b.playerName)
        : b.playerName.localeCompare(a.playerName)
    );
  } else if (activeCategories.includes(sortBy as RankingCategory)) {
    const cat = sortBy as RankingCategory;
    finalPlayers.sort((a, b) => {
      const za = a.categories[cat]?.zScore ?? null;
      const zb = b.categories[cat]?.zScore ?? null;
      if (za === null || zb === null) return za === zb ? 0 : za === null ? 1 : -1;
      return sortDirection === 'asc' ? za - zb : zb - za;
    });
  }

  const playersWithRanks: PlayerRanking[] = finalPlayers.map((player, index) => ({
    ...player,
    rank: index + 1,
  }));

  const limitedPlayers = limit > 0 ? playersWithRanks.slice(0, limit) : playersWithRanks;

  return {
    players: limitedPlayers,
    meta: {
      period,
      position: position || undefined,
      sortBy,
      totalPlayers: finalPlayers.length,
      averages: leagueAverages,
      stdDevs,
    },
  };
}
