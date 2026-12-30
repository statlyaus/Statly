import { pooledRatio } from '@/lib/players/ratioStats';
import { categoryAggregation } from '@/types/fantasyCategories';
import type {
  LeagueCategoryColumnDto,
  LeaguePlayerStatDatasetDto,
} from '@/types/leaguePlayerStats';

/**
 * A lineup's per-game averages added up for each stat column, shared by the My Team page and the
 * server's opponent totals so both sides of the comparison count the same way. The interchange is
 * left out. Null when nobody on the field has a value, or the column cannot be added up.
 */
export function sumOnFieldAverages(
  columns: readonly Pick<LeagueCategoryColumnDto, 'key' | 'format'>[],
  lineup: readonly { playerId: string; slot: string }[],
  playersById: LeaguePlayerStatDatasetDto['playersById']
): Array<number | null> {
  const onField = lineup.filter((assignment) => assignment.slot !== 'INTERCHANGE');
  return columns.map((column) => {
    const aggregation = categoryAggregation(column.key);
    if (aggregation.kind === 'ratio') {
      let numerator = 0;
      let denominator = 0;
      for (const { playerId } of onField) {
        const input = playersById[playerId]?.ratioInputs?.[column.key];
        if (!input || input.denominator <= 0) continue;
        numerator += input.numerator;
        denominator += input.denominator;
      }
      return pooledRatio({ numerator, denominator }, aggregation.scale);
    }
    if (column.format === 'percentage') return null;
    let total = 0;
    let counted = 0;
    for (const { playerId } of onField) {
      const value = playersById[playerId]?.values[column.key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        total += value;
        counted += 1;
      }
    }
    return counted > 0 ? total : null;
  });
}
