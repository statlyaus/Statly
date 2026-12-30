import 'server-only';

import { Prisma } from '@prisma/client';

import { getPlayerPosition } from '@/lib/playerPositionMapping';
import {
  addRatioGame,
  pooledRatio,
  ratioImpacts,
  type RatioTotals,
} from '@/lib/players/ratioStats';
import { prisma } from '@/lib/prisma';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import {
  categoryAggregation,
  categoryStatInputs,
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

interface RankingRow {
  playerId: string | null;
  name: string | null;
  club: string | null;
  position: string | null;
  /** The position in the stats row itself, used when `position` is missing or blank. */
  rowPosition: string | null;
  team: string | null;
  /** The stats asked for, in that order. A stat the row does not report is null, as is a row with no stats. */
  stats: unknown[] | null;
}

/**
 * The given stats of a `PlayerMatchStat` row aliased `s`, as a JSON array in that order, or null for a
 * row with no stats. Season-wide reads use it because sending and parsing every stat of about 9,500
 * rows takes most of their time.
 */
export function pickedStats(stats: readonly ScoringStatKey[]): Prisma.Sql {
  const values = stats.map(
    (stat) => Prisma.sql`COALESCE(
      NULLIF(s."statsJson" -> ${RANKING_ETL_KEY[stat]}::text, 'null'::jsonb),
      s."statsJson" -> ${stat}::text
    )`
  );
  return Prisma.sql`CASE WHEN jsonb_typeof(s."statsJson") = 'object'
                THEN jsonb_build_array(${Prisma.join(values)}) END`;
}

/** A season's match rows, latest round first. */
function readRankingRows(
  stats: readonly ScoringStatKey[],
  where: Prisma.Sql
): Promise<RankingRow[]> {
  return prisma.$queryRaw<RankingRow[]>`
    SELECT p."id" AS "playerId",
           COALESCE(p."name", s."playerName") AS "name",
           p."club",
           p."position",
           s."statsJson" ->> 'position' AS "rowPosition",
           s."team",
           ${pickedStats(stats)} AS "stats"
      FROM "PlayerMatchStat" s
      LEFT JOIN "Player" p ON p."id" = s."playerId"
     WHERE ${where}
     ORDER BY s."roundNumber" DESC, s."id" ASC`;
}

/**
 * Seasons the rankings can rank, latest first: those with match rows. A season with only stored
 * totals (`listStatSeasons`) would rank nobody.
 */
export async function listRankedSeasons(): Promise<number[]> {
  const rows = await prisma.playerMatchStat.groupBy({
    by: ['season'],
    orderBy: { season: 'desc' },
  });
  return rows.map((row) => row.season);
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

  const where = [Prisma.sql`s."season" = ${season}`];

  if (period.startsWith('round=')) {
    const roundNum = Number.parseInt(period.split('=')[1] ?? '', 10);
    if (Number.isFinite(roundNum)) where.push(Prisma.sql`s."roundNumber" = ${roundNum}`);
  } else if (period.startsWith('since=')) {
    const sinceDate = new Date(period.split('=')[1] ?? '');
    if (Number.isFinite(sinceDate.getTime())) {
      // The column holds UTC without a zone, so convert here rather than by the session's zone.
      where.push(
        Prisma.sql`s."lastUpdatedAt" >= to_timestamp(${sinceDate.getTime()}::float8 / 1000) AT TIME ZONE 'UTC'`
      );
    }
  }

  const lastN = period.startsWith('last') ? Number.parseInt(period.substring(4), 10) : null;
  const maxGamesPerPlayer = lastN && Number.isFinite(lastN) && lastN > 0 ? lastN : null;

  const stats = [...new Set(activeCategories.flatMap(categoryStatInputs))];
  const rows = await readRankingRows(stats, Prisma.join(where, ' AND '));
  const readStat = (row: RankingRow, stat: ScoringStatKey) =>
    finiteOrNull(row.stats?.[stats.indexOf(stat)]);

  const playerAggregates = new Map<
    string,
    {
      playerId: string;
      playerName: string;
      team: string;
      position: string;
      games: number;
      totals: Record<RankingCategory, number>;
      ratios: Record<RankingCategory, RatioTotals>;
      gamesReported: Record<RankingCategory, number>;
    }
  >();

  for (const row of rows) {
    const playerName = (row.name ?? '').trim();
    if (!playerName || playerName.includes('____')) continue;
    if (!row.stats) continue;

    const team = row.club || row.team || 'Unknown';
    const playerKey = row.playerId ?? `${playerName}_${team}`;

    const aggregate = playerAggregates.get(playerKey) ?? {
      playerId: playerKey,
      playerName,
      team,
      position: row.position?.trim() || getPlayerPosition(row.rowPosition ?? undefined),
      games: 0,
      totals: perCategory(activeCategories, () => 0),
      ratios: perCategory(activeCategories, () => ({ numerator: 0, denominator: 0, games: 0 })),
      gamesReported: perCategory(activeCategories, () => 0),
    };

    if (maxGamesPerPlayer !== null && aggregate.games >= maxGamesPerPlayer) {
      continue;
    }

    aggregate.games += 1;
    for (const category of activeCategories) {
      const aggregation = categoryAggregation(category);
      if (aggregation.kind === 'ratio') {
        const ratio = aggregate.ratios[category];
        addRatioGame(ratio, aggregation, (stat) => readStat(row, stat));
        aggregate.gamesReported[category] = ratio.games;
        continue;
      }

      const value = readStat(row, category);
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
          return pooledRatio(data.ratios[category], aggregation.scale);
        }
        return data.gamesReported[category] > 0
          ? data.totals[category] / data.gamesReported[category]
          : null;
      }),
    }));

  const leagueAverages = perCategory<number | null>(activeCategories, () => null);
  const stdDevs = perCategory<number | null>(activeCategories, () => null);
  const categoryImpacts = perCategory(activeCategories, (category) =>
    categoryAggregation(category).kind === 'ratio'
      ? ratioImpacts(allPlayers.map((player) => player.ratios[category]))
      : null
  );
  const ratioImpactMeans = perCategory<number | null>(activeCategories, () => null);

  // Compute league-wide means and standard deviations on the full player pool before any position
  // or search filter, so filtering to a single position never distorts z-scores.
  activeCategories.forEach((cat) => {
    const aggregation = categoryAggregation(cat);
    if (aggregation.kind === 'ratio') {
      const pool = categoryImpacts[cat];
      if (!pool) return;
      leagueAverages[cat] = pool.leagueRate * aggregation.scale;

      const impacts = allPlayers
        .map((p) => pool.impactOf(p.ratios[cat]))
        .filter((impact): impact is number => impact !== null);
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
        const rawImpact = categoryImpacts[cat]?.impactOf(player.ratios[cat]) ?? null;
        const impactMean = ratioImpactMeans[cat];
        if (rawImpact === null || impactMean === null) return { perGame: null, zScore: null };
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
