import 'server-only';

import { prisma } from '@/lib/prisma';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import {
  pickedStats,
  RANKING_ETL_KEY,
  type RankingCategory,
} from '@/server/rankings/getCategoryRankings';
import {
  categoryAggregation,
  categoryStatInputs,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type ScoringStatKey,
} from '@/types/fantasyCategories';

const STATLY_Z_CATEGORIES: readonly RankingCategory[] = REAL_DATA_NINE_CATEGORY_PRESET;
/** The only stats a season's baselines read. */
const BASELINE_STATS = [...new Set(STATLY_Z_CATEGORIES.flatMap(categoryStatInputs))];
const BASELINE_CACHE_TTL_MS = 5 * 60 * 1000;

export type CategoryDistribution = {
  mean: number;
  stdDev: number;
  sampleSize: number;
  /** Pooled season numerator / denominator for ratio categories (e.g. DE%). */
  leagueRate?: number;
};

export type SeasonCategoryBaseline = Partial<Record<RankingCategory, CategoryDistribution | null>>;

export type MatchStatlyZResult = {
  statlyZScore: number | null;
  categoryZScores: Partial<Record<RankingCategory, number>>;
  categoriesScored: number;
};

export interface ScoreMatchStatlyZOptions {
  /** `loadSeasonCategoryBaselines` covers only the default nine; any other category scores nothing. */
  categories?: readonly RankingCategory[];
  categoryDirections?: Partial<Record<RankingCategory, CategoryDirection>>;
}

type CachedBaseline = {
  baseline: SeasonCategoryBaseline;
  expiresAt: number;
};

const seasonBaselineCache = new Map<number, CachedBaseline>();
/** Each season being loaded now, with the one shared query that covers it. */
const seasonBaselineLoads = new Map<number, Promise<Map<number, SeasonCategoryBaseline>>>();

function roundZ(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function readRawStat(statsJson: unknown, stat: ScoringStatKey): number | null {
  if (!statsJson || typeof statsJson !== 'object' || Array.isArray(statsJson)) return null;
  const source = statsJson as Record<string, unknown>;
  const raw = source[RANKING_ETL_KEY[stat]] ?? source[stat];
  if (raw === null || raw === undefined || raw === '') return null;
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(numeric) ? numeric : null;
}

export function readMatchCategoryStat(
  statsJson: unknown,
  category: RankingCategory
): number | null {
  const aggregation = categoryAggregation(category);
  if (aggregation.kind === 'ratio') {
    const num = readRawStat(statsJson, aggregation.numerator);
    const den = readRawStat(statsJson, aggregation.denominator);
    if (num === null || den === null || den <= 0) return null;
    return (num / den) * aggregation.scale;
  }
  return readRawStat(statsJson, category);
}

function readRatioParts(
  statsJson: unknown,
  category: RankingCategory
): { num: number; den: number } | null {
  const aggregation = categoryAggregation(category);
  if (aggregation.kind !== 'ratio') return null;
  const num = readRawStat(statsJson, aggregation.numerator);
  const den = readRawStat(statsJson, aggregation.denominator);
  if (num === null || den === null || den <= 0) return null;
  return { num, den };
}

export function computeSeasonCategoryBaselines(
  rows: ReadonlyArray<{ season: number; statsJson: unknown }>,
  categories: readonly RankingCategory[] = STATLY_Z_CATEGORIES
): Map<number, SeasonCategoryBaseline> {
  const buckets = new Map<number, Partial<Record<RankingCategory, number[]>>>();
  const ratioBuckets = new Map<
    number,
    Partial<Record<RankingCategory, Array<{ num: number; den: number }>>>
  >();

  for (const row of rows) {
    if (!Number.isFinite(row.season) || row.season <= 0) continue;
    let seasonValues = buckets.get(row.season);
    if (!seasonValues) {
      seasonValues = Object.fromEntries(categories.map((category) => [category, [] as number[]]));
      buckets.set(row.season, seasonValues);
    }
    let seasonRatios = ratioBuckets.get(row.season);
    if (!seasonRatios) {
      seasonRatios = Object.fromEntries(
        categories.map((category) => [category, [] as Array<{ num: number; den: number }>])
      );
      ratioBuckets.set(row.season, seasonRatios);
    }

    for (const category of categories) {
      if (categoryAggregation(category).kind === 'ratio') {
        const parts = readRatioParts(row.statsJson, category);
        if (parts) {
          seasonRatios[category]!.push(parts);
        }
        continue;
      }

      const value = readMatchCategoryStat(row.statsJson, category);
      if (value !== null) {
        seasonValues[category]!.push(value);
      }
    }
  }

  const baselines = new Map<number, SeasonCategoryBaseline>();
  for (const [season, seasonValues] of buckets.entries()) {
    const seasonRatios = ratioBuckets.get(season);
    const baseline = Object.fromEntries(
      categories.map((category) => {
        if (categoryAggregation(category).kind === 'ratio') {
          const parts = seasonRatios?.[category] ?? [];
          if (parts.length === 0) return [category, null];
          const totalNum = parts.reduce((sum, p) => sum + p.num, 0);
          const totalDen = parts.reduce((sum, p) => sum + p.den, 0);
          if (totalDen <= 0) return [category, null];
          const leagueRate = totalNum / totalDen;
          const impacts = parts.map((p) => p.num - leagueRate * p.den);
          const mean = impacts.reduce((sum, val) => sum + val, 0) / impacts.length;
          const variance =
            impacts.reduce((sum, val) => sum + (val - mean) ** 2, 0) / impacts.length;
          return [
            category,
            {
              mean,
              stdDev: Math.sqrt(variance),
              sampleSize: impacts.length,
              leagueRate,
            },
          ];
        }

        const values = seasonValues[category] ?? [];
        if (values.length === 0) return [category, null];
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        const variance =
          values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
        return [
          category,
          {
            mean,
            stdDev: Math.sqrt(variance),
            sampleSize: values.length,
          },
        ];
      })
    ) as SeasonCategoryBaseline;

    baselines.set(season, baseline);
  }

  return baselines;
}

export function scoreMatchStatlyZ(
  statsJson: unknown,
  baseline: SeasonCategoryBaseline | undefined,
  options?: ScoreMatchStatlyZOptions
): MatchStatlyZResult {
  const categories =
    options?.categories && options.categories.length > 0 ? options.categories : STATLY_Z_CATEGORIES;
  const directions = normalizeCategoryDirections(categories, options?.categoryDirections);
  const categoryZScores: Partial<Record<RankingCategory, number>> = {};
  let total = 0;
  let categoriesScored = 0;

  for (const category of categories) {
    const distribution = baseline?.[category];
    if (!distribution) continue;

    let observed: number | null;
    if (categoryAggregation(category).kind === 'ratio') {
      if (distribution.leagueRate === undefined) continue;
      const parts = readRatioParts(statsJson, category);
      if (!parts) continue;
      observed = parts.num - distribution.leagueRate * parts.den;
    } else {
      observed = readMatchCategoryStat(statsJson, category);
      if (observed === null) continue;
    }

    const sign = directions[category] === 'LOW_WINS' ? -1 : 1;
    const rawZ =
      distribution.stdDev > 0 ? sign * ((observed - distribution.mean) / distribution.stdDev) : 0;
    total += rawZ;
    categoriesScored += 1;
    categoryZScores[category] = roundZ(rawZ);
  }

  if (categoriesScored === 0) {
    return {
      statlyZScore: null,
      categoryZScores: {},
      categoriesScored: 0,
    };
  }

  return {
    statlyZScore: roundZ(total),
    categoryZScores,
    categoriesScored,
  };
}

async function queryAndCacheBaselines(
  seasons: readonly number[],
  now: number
): Promise<Map<number, SeasonCategoryBaseline>> {
  const rows = await prisma.$queryRaw<Array<{ season: number; stats: unknown[] | null }>>`
    SELECT s."season", ${pickedStats(BASELINE_STATS)} AS "stats"
      FROM "PlayerMatchStat" s
     WHERE s."season" = ANY(${[...seasons]}::int[])`;
  const computed = computeSeasonCategoryBaselines(
    rows.map(({ season, stats }) => ({
      season,
      statsJson: stats && Object.fromEntries(BASELINE_STATS.map((stat, i) => [stat, stats[i]])),
    }))
  );
  for (const [season, baseline] of computed) {
    seasonBaselineCache.set(season, { baseline, expiresAt: now + BASELINE_CACHE_TTL_MS });
  }
  return computed;
}

/** Callers that need a season already being loaded wait for that query instead of repeating it. */
export async function loadSeasonCategoryBaselines(
  seasons: readonly number[]
): Promise<Map<number, SeasonCategoryBaseline>> {
  const uniqueSeasons = Array.from(
    new Set(seasons.filter((season) => Number.isFinite(season) && season > 0))
  );
  const result = new Map<number, SeasonCategoryBaseline>();
  if (uniqueSeasons.length === 0) return result;

  const now = Date.now();
  const missingSeasons: number[] = [];
  const loads = new Set<Promise<Map<number, SeasonCategoryBaseline>>>();

  for (const season of uniqueSeasons) {
    const cached = seasonBaselineCache.get(season);
    if (cached && cached.expiresAt > now) {
      result.set(season, cached.baseline);
      continue;
    }
    const running = seasonBaselineLoads.get(season);
    if (running) loads.add(running);
    else missingSeasons.push(season);
  }

  if (missingSeasons.length > 0) {
    const load: Promise<Map<number, SeasonCategoryBaseline>> = queryAndCacheBaselines(
      missingSeasons,
      now
    ).finally(() => {
      for (const season of missingSeasons) {
        if (seasonBaselineLoads.get(season) === load) seasonBaselineLoads.delete(season);
      }
    });
    for (const season of missingSeasons) seasonBaselineLoads.set(season, load);
    loads.add(load);
  }

  for (const baselines of await Promise.all(loads)) {
    for (const season of uniqueSeasons) {
      const baseline = baselines.get(season);
      if (baseline) result.set(season, baseline);
    }
  }

  return result;
}

export function clearSeasonBaselineCacheForTests(): void {
  seasonBaselineCache.clear();
  seasonBaselineLoads.clear();
}
