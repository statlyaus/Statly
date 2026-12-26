import { pooledRatio, sumRatioGames } from '@/lib/players/ratioStats';
import {
  categoryAggregation,
  type FantasyCategoryKey,
  type ScoringStatKey,
} from '@/types/fantasyCategories';

export const SUB_AFFECTED_TOG_THRESHOLD = 50;

export interface PlayerMatchLogItem {
  season: number;
  round: number;
  opponent: string;
  statlyZScore: number | null;
  matchDate?: string | null;
  venue?: string | null;
  team?: string;
  togPct?: number | null;
  stats: Record<string, number>;
}

export interface PlayerFormSplit {
  id: 'season' | 'fullTog' | 'secondHalf' | 'last5';
  label: string;
  games: number;
  avgTogPct: number | null;
  avgMatchZ: number | null;
  /** Difference between this split's mean match Statly Z and the full-season mean match Z. */
  zDeltaVsSeason: number | null;
  values: Partial<Record<FantasyCategoryKey, number>>;
}

export interface PlayerMatchConsistency {
  games: number;
  medianMatchZ: number | null;
  positiveZGames: number;
  scoredZGames: number;
  bestMatch: { round: number; opponent: string; zScore: number } | null;
  floorMatch: { round: number; opponent: string; zScore: number } | null;
}

export interface PlayerSeasonMatchAnalysis {
  season: number;
  /** Total games played in `season` before any sub-vest filter. */
  totalSeasonGames: number;
  /** Games in `season` with reported TOG% below `SUB_AFFECTED_TOG_THRESHOLD` (50%). */
  subAffectedGames: number;
  excludeSubAffected: boolean;
  matches: PlayerMatchLogItem[];
  splits: PlayerFormSplit[];
  consistency: PlayerMatchConsistency;
}

const MATCH_STAT_KEYS_BY_SCORING_KEY: Record<ScoringStatKey, readonly string[]> = {
  disposals: ['disposals'],
  goals: ['goals'],
  kicks: ['kicks'],
  handballs: ['handballs'],
  marks: ['marks'],
  tackles: ['tackles'],
  hitouts: ['hitouts', 'hit_outs'],
  clearances: ['clearances'],
  inside50s: ['inside50s', 'inside_50s'],
  rebound50s: ['rebound50s', 'rebound_50s'],
  clangers: ['clangers'],
  contestedPossessions: ['contestedPossessions', 'contested_possessions'],
  uncontestedPossessions: ['uncontestedPossessions', 'uncontested_possessions'],
  freesFor: ['freesFor', 'frees_for'],
  freesAgainst: ['freesAgainst', 'frees_against'],
  onePercenters: ['onePercenters', 'one_percenters'],
  goalAssists: ['goalAssists', 'goal_assists'],
  timeOnGroundPct: ['timeOnGroundPct', 'time_on_ground_percentage', 'tog_pct'],
  disposalEffPct: ['disposalEffPct', 'disposal_efficiency'],
  turnovers: ['turnovers'],
  intercepts: ['intercepts'],
  metresGained: ['metresGained', 'metres_gained'],
  contestedMarks: ['contestedMarks', 'contested_marks'],
  effectiveDisposals: ['effectiveDisposals', 'effective_disposals'],
  scoreInvolvements: ['scoreInvolvements', 'score_involvements'],
};

function roundOneDecimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function roundTwoDecimals(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function readMatchScoringStat(
  match: Pick<PlayerMatchLogItem, 'stats'>,
  key: ScoringStatKey
): number | null {
  for (const candidateKey of MATCH_STAT_KEYS_BY_SCORING_KEY[key]) {
    const raw = match.stats?.[candidateKey];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
  }
  return null;
}

/** Reads a single match's value for display in a round-by-round log (pooling DE% when disposals exist). */
export function readSingleMatchCategoryValue(
  match: Pick<PlayerMatchLogItem, 'stats'>,
  category: FantasyCategoryKey
): number | null {
  const aggregation = categoryAggregation(category);
  if (aggregation.kind === 'ratio') {
    const numerator = readMatchScoringStat(match, aggregation.numerator);
    const denominator = readMatchScoringStat(match, aggregation.denominator);
    if (numerator !== null && denominator !== null && denominator > 0) {
      return roundOneDecimal((numerator / denominator) * aggregation.scale);
    }
    return null;
  }
  const value = readMatchScoringStat(match, category);
  return value === null ? null : roundOneDecimal(value);
}

function computeSplitCategoryValues(
  matches: readonly PlayerMatchLogItem[],
  categories: readonly FantasyCategoryKey[]
): Partial<Record<FantasyCategoryKey, number>> {
  const values: Partial<Record<FantasyCategoryKey, number>> = {};
  if (matches.length === 0) return values;

  for (const category of categories) {
    const aggregation = categoryAggregation(category);
    if (aggregation.kind === 'ratio') {
      const ratioTotals = sumRatioGames(matches, aggregation, readMatchScoringStat);
      const pooled = pooledRatio(ratioTotals, aggregation.scale);
      if (pooled !== null) {
        values[category] = roundOneDecimal(pooled);
      }
      continue;
    }

    const gameValues = matches
      .map((match) => readMatchScoringStat(match, category))
      .filter((val): val is number => val !== null);
    if (gameValues.length > 0) {
      const avg = gameValues.reduce((sum, val) => sum + val, 0) / gameValues.length;
      values[category] = roundOneDecimal(avg);
    }
  }

  return values;
}

export function readMatchTogPct(
  match: Pick<PlayerMatchLogItem, 'stats' | 'togPct'>
): number | null {
  if (typeof match.togPct === 'number' && Number.isFinite(match.togPct) && match.togPct > 0) {
    return roundOneDecimal(match.togPct);
  }
  const fromStats = readMatchScoringStat(match, 'timeOnGroundPct');
  if (fromStats !== null && fromStats > 0 && fromStats <= 100) {
    return roundOneDecimal(fromStats);
  }
  return null;
}

export function isSubAffectedMatch(match: Pick<PlayerMatchLogItem, 'stats' | 'togPct'>): boolean {
  const tog = readMatchTogPct(match);
  return tog !== null && tog < SUB_AFFECTED_TOG_THRESHOLD;
}

function computeMeanTogPct(matches: readonly PlayerMatchLogItem[]): number | null {
  const values = matches
    .map((match) => readMatchTogPct(match))
    .filter((value): value is number => value !== null);
  if (values.length === 0) return null;
  return roundOneDecimal(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function computeMeanMatchZ(matches: readonly PlayerMatchLogItem[]): number | null {
  const zScores = matches
    .map((match) => match.statlyZScore)
    .filter((val): val is number => typeof val === 'number' && Number.isFinite(val));
  if (zScores.length === 0) return null;
  return roundTwoDecimals(zScores.reduce((sum, val) => sum + val, 0) / zScores.length);
}

function computeConsistency(matches: readonly PlayerMatchLogItem[]): PlayerMatchConsistency {
  const scoredMatches = matches.filter(
    (match): match is PlayerMatchLogItem & { statlyZScore: number } =>
      typeof match.statlyZScore === 'number' && Number.isFinite(match.statlyZScore)
  );

  if (scoredMatches.length === 0) {
    return {
      games: matches.length,
      medianMatchZ: null,
      positiveZGames: 0,
      scoredZGames: 0,
      bestMatch: null,
      floorMatch: null,
    };
  }

  const sortedByZ = [...scoredMatches].sort(
    (a, b) => a.statlyZScore - b.statlyZScore || a.round - b.round
  );
  const mid = Math.floor(sortedByZ.length / 2);
  const medianRaw =
    sortedByZ.length % 2 === 1
      ? sortedByZ[mid]!.statlyZScore
      : (sortedByZ[mid - 1]!.statlyZScore + sortedByZ[mid]!.statlyZScore) / 2;

  const floor = sortedByZ[0]!;
  const best = sortedByZ[sortedByZ.length - 1]!;

  return {
    games: matches.length,
    medianMatchZ: roundTwoDecimals(medianRaw),
    positiveZGames: scoredMatches.filter((m) => m.statlyZScore > 0).length,
    scoredZGames: scoredMatches.length,
    bestMatch: {
      round: best.round,
      opponent: best.opponent,
      zScore: roundTwoDecimals(best.statlyZScore),
    },
    floorMatch: {
      round: floor.round,
      opponent: floor.opponent,
      zScore: roundTwoDecimals(floor.statlyZScore),
    },
  };
}

export function buildPlayerSeasonMatchAnalysis(input: {
  matches: readonly PlayerMatchLogItem[];
  season: number | null | undefined;
  categories: readonly FantasyCategoryKey[];
  secondHalfStartRound?: number;
  excludeSubAffected?: boolean;
}): PlayerSeasonMatchAnalysis | null {
  if (input.matches.length === 0) return null;

  const availableSeasons = Array.from(new Set(input.matches.map((m) => m.season))).sort(
    (a, b) => b - a
  );
  const targetSeason =
    typeof input.season === 'number' && availableSeasons.includes(input.season)
      ? input.season
      : availableSeasons[0];
  if (typeof targetSeason !== 'number') return null;

  const allSeasonMatches = input.matches
    .filter((match) => match.season === targetSeason)
    .sort((a, b) => b.round - a.round);

  if (allSeasonMatches.length === 0) return null;

  const fullTogMatches = allSeasonMatches.filter((match) => !isSubAffectedMatch(match));
  const subAffectedGames = allSeasonMatches.length - fullTogMatches.length;
  const excludeSubAffected = Boolean(
    input.excludeSubAffected && subAffectedGames > 0 && fullTogMatches.length > 0
  );
  const activeMatches = excludeSubAffected ? fullTogMatches : allSeasonMatches;

  const baselineSeasonZ = computeMeanMatchZ(activeMatches);
  const splits: PlayerFormSplit[] = [
    {
      id: 'season',
      label: excludeSubAffected
        ? `Full games >=${SUB_AFFECTED_TOG_THRESHOLD}% TOG (${activeMatches.length} GP)`
        : `Full season (${activeMatches.length} GP)`,
      games: activeMatches.length,
      avgTogPct: computeMeanTogPct(activeMatches),
      avgMatchZ: baselineSeasonZ,
      zDeltaVsSeason: null,
      values: computeSplitCategoryValues(activeMatches, input.categories),
    },
  ];

  // When sub-affected (<50% TOG) games exist and the user has not already excluded them globally,
  // surface the vest-free >=50% TOG split automatically so coaches spot hidden role upside immediately.
  if (!excludeSubAffected && subAffectedGames > 0 && fullTogMatches.length > 0) {
    const fullTogZ = computeMeanMatchZ(fullTogMatches);
    splits.push({
      id: 'fullTog',
      label: `Full games >=${SUB_AFFECTED_TOG_THRESHOLD}% TOG (${fullTogMatches.length} GP)`,
      games: fullTogMatches.length,
      avgTogPct: computeMeanTogPct(fullTogMatches),
      avgMatchZ: fullTogZ,
      zDeltaVsSeason:
        fullTogZ !== null && baselineSeasonZ !== null
          ? roundTwoDecimals(fullTogZ - baselineSeasonZ)
          : null,
      values: computeSplitCategoryValues(fullTogMatches, input.categories),
    });
  }

  const secondHalfStart = input.secondHalfStartRound ?? 13;
  const secondHalfMatches = activeMatches.filter((match) => match.round >= secondHalfStart);
  if (secondHalfMatches.length >= 2 && secondHalfMatches.length < activeMatches.length) {
    const secondHalfZ = computeMeanMatchZ(secondHalfMatches);
    splits.push({
      id: 'secondHalf',
      label: `From R${secondHalfStart} (${secondHalfMatches.length} GP)`,
      games: secondHalfMatches.length,
      avgTogPct: computeMeanTogPct(secondHalfMatches),
      avgMatchZ: secondHalfZ,
      zDeltaVsSeason:
        secondHalfZ !== null && baselineSeasonZ !== null
          ? roundTwoDecimals(secondHalfZ - baselineSeasonZ)
          : null,
      values: computeSplitCategoryValues(secondHalfMatches, input.categories),
    });
  }

  if (activeMatches.length > 5) {
    const lastFive = activeMatches.slice(0, 5);
    const lastFiveZ = computeMeanMatchZ(lastFive);
    splits.push({
      id: 'last5',
      label: 'Last 5 games',
      games: lastFive.length,
      avgTogPct: computeMeanTogPct(lastFive),
      avgMatchZ: lastFiveZ,
      zDeltaVsSeason:
        lastFiveZ !== null && baselineSeasonZ !== null
          ? roundTwoDecimals(lastFiveZ - baselineSeasonZ)
          : null,
      values: computeSplitCategoryValues(lastFive, input.categories),
    });
  }

  return {
    season: targetSeason,
    totalSeasonGames: allSeasonMatches.length,
    subAffectedGames,
    excludeSubAffected,
    matches: activeMatches,
    splits,
    consistency: computeConsistency(activeMatches),
  };
}
