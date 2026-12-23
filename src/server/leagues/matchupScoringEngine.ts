import type { ForfeitSide } from '@/lib/leagues/forfeit';
import {
  categoryAggregation,
  type FantasyCategoryKey,
  type ScoringStatKey,
} from '@/types/fantasyCategories';

import { compareCategoryValues } from './categoryDirections';
import type {
  CategoryDirection,
  CategoryScoreResult,
  LeagueLineupSlot,
  LeagueScoringMode,
  MatchupScoreResult,
  RatioParts,
} from './scoringTypes';

/**
 * A player's or a team's values by stat. A player's totals also carry `disposals`, which is not a
 * category but is what team disposal efficiency is computed from. An absent value is unavailable.
 */
export type CategoryTotals = Partial<Record<ScoringStatKey, number>>;

export interface LineupScoringPlayer {
  playerId: string;
  slot: LeagueLineupSlot;
  totals: CategoryTotals;
}

/** Bench and interchange players never count toward a team's totals. */
export function isCountedSlot(slot: LineupScoringPlayer['slot']): boolean {
  return slot !== 'BENCH' && slot !== 'INTERCHANGE';
}

export interface AggregateLineupCategoryTotalsInput {
  categories: readonly FantasyCategoryKey[];
  players: readonly LineupScoringPlayer[];
}

export interface ScoreHeadToHeadCategoriesInput {
  categories: readonly FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  /** Null when the side has no players: it then has no value in any category, not a zero. */
  homeTotals: CategoryTotals | null;
  awayTotals: CategoryTotals | null;
  scoringMode: LeagueScoringMode;
}

export interface ScoreForfeitInput {
  categories: readonly FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  /** The opponent's real totals; ignored when both sides forfeit. */
  totals: CategoryTotals;
  forfeit: ForfeitSide;
}

function readTotal(totals: CategoryTotals, key: ScoringStatKey): number {
  const value = totals[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * A team's value per category across its counted players (bench and interchange excluded). Each
 * category's aggregation rule lives on its definition in `fantasyCategories.ts`: most categories
 * sum; disposal efficiency is total effective disposals / total disposals x 100, and is left out
 * (unavailable) when the team had no disposals. A ratio's numerator and denominator totals are kept
 * too, so the round's result can store them for a season ratio.
 */
export function aggregateLineupCategoryTotals(
  input: AggregateLineupCategoryTotalsInput
): CategoryTotals {
  const counted = input.players.filter((player) => isCountedSlot(player.slot));
  const sumOf = (key: ScoringStatKey) =>
    counted.reduce((sum, player) => sum + readTotal(player.totals, key), 0);
  const totals: CategoryTotals = {};

  for (const category of input.categories) {
    const aggregation = categoryAggregation(category);
    if (aggregation.kind === 'sum') {
      totals[category] = sumOf(category);
      continue;
    }
    const numerator = sumOf(aggregation.numerator);
    const denominator = sumOf(aggregation.denominator);
    totals[aggregation.numerator] = numerator;
    totals[aggregation.denominator] = denominator;
    if (denominator > 0) {
      totals[category] = (numerator / denominator) * aggregation.scale;
    }
  }

  return totals;
}

/**
 * A side with no players has no value. A ratio category's value is unavailable (null) when its
 * denominator was 0.
 */
function readCategoryValue(
  totals: CategoryTotals | null,
  category: FantasyCategoryKey
): number | null {
  if (!totals) return null;
  if (categoryAggregation(category).kind === 'sum') return readTotal(totals, category);
  const value = totals[category];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readRatioParts(
  totals: CategoryTotals | null,
  category: FantasyCategoryKey
): RatioParts | null {
  const aggregation = categoryAggregation(category);
  if (aggregation.kind !== 'ratio') return null;
  return {
    numerator: readTotal(totals ?? {}, aggregation.numerator),
    denominator: readTotal(totals ?? {}, aggregation.denominator),
  };
}

/** One category's row without its winner: both sides' values and, for a ratio, their inputs. */
function readCategoryRow(
  category: FantasyCategoryKey,
  homeTotals: CategoryTotals | null,
  awayTotals: CategoryTotals | null,
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>
): Omit<CategoryScoreResult, 'winner'> {
  const homeRatio = readRatioParts(homeTotals, category);
  const awayRatio = readRatioParts(awayTotals, category);
  return {
    category,
    homeValue: readCategoryValue(homeTotals, category),
    awayValue: readCategoryValue(awayTotals, category),
    ...(homeRatio && awayRatio ? { homeRatio, awayRatio } : {}),
    direction: categoryDirections[category] ?? 'HIGH_WINS',
  };
}

/**
 * `pointsFor`: the team's count categories added together. A ratio category (DE%) is a rate, not
 * a count, so it is left out rather than added to goals and tackles.
 */
export function sumCategoryTotals(
  totals: CategoryTotals,
  categories: readonly FantasyCategoryKey[]
): number {
  return categories.reduce(
    (sum, category) =>
      categoryAggregation(category).kind === 'sum' ? sum + readTotal(totals, category) : sum,
    0
  );
}

export function scoreHeadToHeadCategories(
  input: ScoreHeadToHeadCategoriesInput
): MatchupScoreResult {
  let homeCategoryWins = 0;
  let awayCategoryWins = 0;
  let drawnCategories = 0;

  const categories = input.categories.map((category) => {
    const row = readCategoryRow(
      category,
      input.homeTotals,
      input.awayTotals,
      input.categoryDirections
    );
    const { homeValue, awayValue, direction } = row;
    // A side with no value (a team with no players, or DE% with no counted disposals) loses to a side
    // with a value, regardless of direction; two sides with no value draw.
    const winner =
      homeValue === null && awayValue === null
        ? 'draw'
        : homeValue === null
          ? 'away'
          : awayValue === null
            ? 'home'
            : compareCategoryValues(homeValue, awayValue, direction);

    if (winner === 'home') homeCategoryWins += 1;
    if (winner === 'away') awayCategoryWins += 1;
    if (winner === 'draw') drawnCategories += 1;

    return { ...row, winner } satisfies CategoryScoreResult;
  });

  const homeMatchupWin = homeCategoryWins > awayCategoryWins;
  const awayMatchupWin = awayCategoryWins > homeCategoryWins;
  const matchupDraw = homeCategoryWins === awayCategoryWins;

  return {
    homeCategoryWins,
    awayCategoryWins,
    drawnCategories,
    homeCategoryLosses: awayCategoryWins,
    awayCategoryLosses: homeCategoryWins,
    homeMatchupWin,
    awayMatchupWin,
    homeMatchupLoss: awayMatchupWin,
    awayMatchupLoss: homeMatchupWin,
    matchupDraw,
    categories,
  };
}

/**
 * A matchup one or both sides forfeit because they have no players. The opponent keeps its real totals
 * and wins every category, whatever the direction; the forfeiting side has no values. When both
 * forfeit, each loses every category and the matchup: nobody wins and nothing is drawn.
 */
export function scoreForfeit(input: ScoreForfeitInput): MatchupScoreResult {
  const { categories, forfeit } = input;
  const homeForfeits = forfeit !== 'away';
  const awayForfeits = forfeit !== 'home';
  const categoryCount = categories.length;
  return {
    forfeit,
    homeCategoryWins: homeForfeits ? 0 : categoryCount,
    awayCategoryWins: awayForfeits ? 0 : categoryCount,
    drawnCategories: 0,
    homeCategoryLosses: homeForfeits ? categoryCount : 0,
    awayCategoryLosses: awayForfeits ? categoryCount : 0,
    homeMatchupWin: !homeForfeits,
    awayMatchupWin: !awayForfeits,
    homeMatchupLoss: homeForfeits,
    awayMatchupLoss: awayForfeits,
    matchupDraw: false,
    categories: categories.map((category) => ({
      ...readCategoryRow(
        category,
        homeForfeits ? null : input.totals,
        awayForfeits ? null : input.totals,
        input.categoryDirections
      ),
      winner: forfeit === 'both' ? 'draw' : homeForfeits ? 'away' : 'home',
      forfeit,
    })),
  };
}
