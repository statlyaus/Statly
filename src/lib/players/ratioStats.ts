import type { CategoryAggregation, ScoringStatKey } from '@/types/fantasyCategories';

/**
 * Season figures for a ratio category (DE%), pooled by volume: total effective disposals over total
 * disposals, never the average of a player's match percentages. Rankings, the draft list, auto-pick
 * and the free-agent list all score it here (docs/domain/fantasy-model.md).
 */
export interface RatioTotals {
  numerator: number;
  denominator: number;
  /** Games both totals cover. */
  games: number;
}

type RatioAggregation = Extract<CategoryAggregation, { kind: 'ratio' }>;

/** Null when there is no denominator: a player with no disposals has no DE%. */
export function pooledRatio(
  totals: Pick<RatioTotals, 'numerator' | 'denominator'>,
  scale: number
): number | null {
  return totals.denominator > 0 ? (totals.numerator / totals.denominator) * scale : null;
}

/** One player's games added up. A game that did not report both stats counts for neither. */
export function sumRatioGames<Game>(
  games: readonly Game[],
  aggregation: RatioAggregation,
  read: (game: Game, stat: ScoringStatKey) => number | null
): RatioTotals {
  const totals: RatioTotals = { numerator: 0, denominator: 0, games: 0 };
  for (const game of games) addRatioGame(totals, aggregation, (stat) => read(game, stat));
  return totals;
}

export function addRatioGame(
  totals: RatioTotals,
  aggregation: RatioAggregation,
  read: (stat: ScoringStatKey) => number | null
): void {
  const numerator = read(aggregation.numerator);
  const denominator = read(aggregation.denominator);
  if (numerator === null || denominator === null || denominator <= 0) return;
  totals.numerator += numerator;
  totals.denominator += denominator;
  totals.games += 1;
}

export interface RatioImpacts {
  /** The pool's own ratio, unscaled. */
  leagueRate: number;
  /**
   * Per game, how much more of the numerator a player produced than the pool's rate would have from
   * the same denominator, so 85% from 25 disposals outweighs 85% from five. Null without a ratio.
   */
  impactOf: (totals: RatioTotals) => number | null;
}

/** Null when nobody in the pool has a denominator. */
export function ratioImpacts(pool: readonly RatioTotals[]): RatioImpacts | null {
  const leagueRate = pooledRatio(
    {
      numerator: pool.reduce((sum, totals) => sum + totals.numerator, 0),
      denominator: pool.reduce((sum, totals) => sum + totals.denominator, 0),
    },
    1
  );
  if (leagueRate === null) return null;
  return {
    leagueRate,
    impactOf: ({ numerator, denominator, games }) =>
      games > 0 && denominator > 0 ? (numerator - leagueRate * denominator) / games : null,
  };
}
