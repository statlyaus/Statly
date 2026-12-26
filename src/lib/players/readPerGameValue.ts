import type { RatioTotals } from '@/lib/players/ratioStats';
import { categoryAggregation, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { PlayerSeasonStatSource } from '@/types/players';

const SOURCE_KEYS_BY_CATEGORY: Partial<Record<FantasyCategoryKey, readonly string[]>> = {
  disposalEffPct: ['disposalEffPct', 'disposalEfficiency'],
  timeOnGroundPct: ['timeOnGroundPct', 'togPct'],
};

function sourceKeysFor(category: FantasyCategoryKey): readonly string[] {
  return SOURCE_KEYS_BY_CATEGORY[category] ?? [category];
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function readPlayerSeasonStatAverage(
  source: PlayerSeasonStatSource,
  sourceKeys: readonly string[]
): number | null {
  for (const sourceKey of sourceKeys) {
    const value = readFiniteNumber(source.stats[sourceKey]);
    if (value === null) continue;

    const basis = source.basisByStat[sourceKey];
    if (basis === 'PER_GAME') return value;
    if (basis === 'TOTAL' && source.games > 0) return value / source.games;
  }

  return null;
}

/** A category's per-game value, dividing season totals by games and reading per-game stats as-is. */
export function readPerGameValue(
  source: PlayerSeasonStatSource,
  category: FantasyCategoryKey
): number | null {
  return readPlayerSeasonStatAverage(source, sourceKeysFor(category));
}

/** The season totals behind a ratio category (DE%); null for a counting category or without them. */
export function readSeasonRatioTotals(
  source: PlayerSeasonStatSource,
  category: FantasyCategoryKey
): RatioTotals | null {
  const aggregation = categoryAggregation(category);
  if (aggregation.kind !== 'ratio') return null;
  const numerator = readPlayerSeasonStatAverage(source, [aggregation.numerator]);
  const denominator = readPlayerSeasonStatAverage(source, [aggregation.denominator]);
  if (numerator === null || denominator === null || denominator <= 0) return null;
  const { games } = source;
  return { numerator: numerator * games, denominator: denominator * games, games };
}
