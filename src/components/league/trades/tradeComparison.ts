import { categoryAggregation, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type {
  LeagueCategoryColumnDto,
  LeaguePlayerStatDatasetDto,
} from '@/types/leaguePlayerStats';

export type TradeComparisonOutcome = 'favourable' | 'unfavourable' | 'even' | 'unavailable';

export interface TradeCategoryComparison {
  column: LeagueCategoryColumnDto;
  sendingAverage: number | null;
  receivingAverage: number | null;
  favourableDifference: number | null;
  outcome: TradeComparisonOutcome;
}

export interface TradeComparisonSummary {
  gained: number;
  lost: number;
  even: number;
  unavailable: number;
}

export interface TeamCategoryRank {
  rank: number;
  totalTeams: number;
  value: number;
}

export interface RankableTradeTeam {
  memberId: string;
  isViewer: boolean;
  players: readonly { id: string }[];
}

const FLOAT_EPSILON = 0.000001;

export function summarizeTradeComparisons(
  comparisons: readonly TradeCategoryComparison[]
): TradeComparisonSummary {
  const summary: TradeComparisonSummary = { gained: 0, lost: 0, even: 0, unavailable: 0 };

  comparisons.forEach(({ outcome }) => {
    if (outcome === 'favourable') summary.gained += 1;
    else if (outcome === 'unfavourable') summary.lost += 1;
    else summary[outcome] += 1;
  });

  return summary;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Aggregates a package's per-game contribution for one category:
 * - Counting stats sum across players with recorded stats (skipping null unplayed throw-ins).
 * - Ratio categories (such as DE%) pool numerator/denominator via `ratioInputs` when available
 *   for every contributing player, falling back to the unweighted mean of recorded values.
 * - Non-ratio percentage categories average recorded values.
 */
function aggregatePackageCategory(
  playerIds: readonly string[],
  column: LeagueCategoryColumnDto,
  dataset: LeaguePlayerStatDatasetDto
): number | null {
  if (playerIds.length === 0) return null;

  const aggregation = categoryAggregation(column.key);
  if (aggregation.kind === 'ratio') {
    let numeratorSum = 0;
    let denominatorSum = 0;
    let ratioCount = 0;
    let missingRatioForRecordedPlayer = false;
    const fallbackValues: number[] = [];

    for (const playerId of playerIds) {
      const line = dataset.playersById[playerId];
      if (!line) continue;

      const value = line.values[column.key];
      const hasValue = isFiniteNumber(value);
      if (hasValue) fallbackValues.push(value);

      const ratio = line.ratioInputs?.[column.key];
      if (
        ratio &&
        isFiniteNumber(ratio.numerator) &&
        isFiniteNumber(ratio.denominator) &&
        ratio.denominator > 0
      ) {
        numeratorSum += ratio.numerator;
        denominatorSum += ratio.denominator;
        ratioCount += 1;
      } else if (hasValue) {
        missingRatioForRecordedPlayer = true;
      }
    }

    if (ratioCount > 0 && denominatorSum > 0 && !missingRatioForRecordedPlayer) {
      return (numeratorSum / denominatorSum) * aggregation.scale;
    }
    if (fallbackValues.length === 0) return null;
    return fallbackValues.reduce((sum, value) => sum + value, 0) / fallbackValues.length;
  }

  const values: number[] = [];
  for (const playerId of playerIds) {
    const value = dataset.playersById[playerId]?.values[column.key];
    if (isFiniteNumber(value)) values.push(value);
  }
  if (values.length === 0) return null;

  const total = values.reduce((sum, value) => sum + value, 0);
  return column.format === 'percentage' ? total / values.length : total;
}

export function compareTradeSelections(
  sendingPlayerIds: readonly string[],
  receivingPlayerIds: readonly string[],
  dataset: LeaguePlayerStatDatasetDto
): TradeCategoryComparison[] {
  return dataset.columns.map((column) => {
    const sendingAverage = aggregatePackageCategory(sendingPlayerIds, column, dataset);
    const receivingAverage = aggregatePackageCategory(receivingPlayerIds, column, dataset);
    if (sendingAverage === null || receivingAverage === null) {
      return {
        column,
        sendingAverage,
        receivingAverage,
        favourableDifference: null,
        outcome: 'unavailable',
      };
    }

    const favourableDifference =
      column.direction === 'LOW_WINS'
        ? sendingAverage - receivingAverage
        : receivingAverage - sendingAverage;
    const outcome =
      Math.abs(favourableDifference) < FLOAT_EPSILON
        ? 'even'
        : favourableDifference > 0
          ? 'favourable'
          : 'unfavourable';

    return { column, sendingAverage, receivingAverage, favourableDifference, outcome };
  });
}

/** Explicit warning when package counts differ so 2-for-1 sums are read with the open spot in mind. */
export function formatUnevenDealNote(sendingCount: number, receivingCount: number): string | null {
  if (sendingCount === 0 || receivingCount === 0 || sendingCount === receivingCount) return null;
  return `Uneven deal (${sendingCount} for ${receivingCount}): totals exclude open roster spot`;
}

/** Computes a team's pre-trade 1st..Nth roster rank per category across all league teams. */
export function computeTeamCategoryRanks(
  teams: readonly RankableTradeTeam[],
  dataset: LeaguePlayerStatDatasetDto,
  targetMemberId?: string
): Partial<Record<FantasyCategoryKey, TeamCategoryRank>> {
  if (teams.length < 2) return {};
  const targetTeam = targetMemberId
    ? teams.find((team) => team.memberId === targetMemberId)
    : teams.find((team) => team.isViewer);
  if (!targetTeam) return {};

  const ranks: Partial<Record<FantasyCategoryKey, TeamCategoryRank>> = {};
  for (const column of dataset.columns) {
    const entries: Array<{ memberId: string; value: number }> = [];
    for (const team of teams) {
      const value = aggregatePackageCategory(
        team.players.map((player) => player.id),
        column,
        dataset
      );
      if (value !== null) entries.push({ memberId: team.memberId, value });
    }
    if (entries.length < 2) continue;

    entries.sort((left, right) =>
      column.direction === 'LOW_WINS' ? left.value - right.value : right.value - left.value
    );

    let currentRank = 1;
    for (let index = 0; index < entries.length; index += 1) {
      if (index > 0 && Math.abs(entries[index].value - entries[index - 1].value) >= FLOAT_EPSILON) {
        currentRank = index + 1;
      }
      if (entries[index].memberId === targetTeam.memberId) {
        ranks[column.key] = {
          rank: currentRank,
          totalTeams: entries.length,
          value: entries[index].value,
        };
        break;
      }
    }
  }

  return ranks;
}

export function formatOrdinalRank(rank: number, totalTeams: number): string {
  const mod100 = rank % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? 'th'
      : rank % 10 === 1
        ? 'st'
        : rank % 10 === 2
          ? 'nd'
          : rank % 10 === 3
            ? 'rd'
            : 'th';
  return `${rank}${suffix} of ${totalTeams}`;
}
