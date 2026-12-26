import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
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

/** A category's true unscaled season total for count categories, keeping percentages per-game. */
export function readSeasonTotalValue(
  source: PlayerSeasonStatSource,
  category: FantasyCategoryKey
): number | null {
  if (FANTASY_CATEGORIES[category]?.format === 'percentage') {
    return readPerGameValue(source, category);
  }

  for (const sourceKey of sourceKeysFor(category)) {
    const unscaledTotal = readFiniteNumber(source.rawTotals?.[sourceKey]);
    if (unscaledTotal !== null) return unscaledTotal;

    const value = readFiniteNumber(source.stats[sourceKey]);
    if (value === null) continue;

    const basis = source.basisByStat[sourceKey];
    if (basis === 'TOTAL') return value;
    if (basis === 'PER_GAME' && source.games > 0) return value * source.games;
  }

  return null;
}
