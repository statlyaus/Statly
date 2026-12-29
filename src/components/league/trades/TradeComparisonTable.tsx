/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- Wide data tables need a named keyboard-scroll target. */

import { AlertTriangle } from 'lucide-react';
import { useId, useState } from 'react';

import { focusInset, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  FANTASY_CATEGORIES,
  formatStatValue,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import { TradePuntToggleStrip } from './TradeVerdictStrip';
import {
  compareTradeSelections,
  computeTeamCategoryRanks,
  formatOrdinalRank,
  formatUnevenDealNote,
  summarizeTradeComparisons,
  type RankableTradeTeam,
  type TeamCategoryRank,
} from './tradeComparison';

interface TradeComparisonTableProps {
  sendingTeamName: string;
  receivingTeamName: string;
  sendingPlayerIds: string[];
  receivingPlayerIds: string[];
  playerStats: LeaguePlayerStatDatasetDto;
  headingLevel?: 4 | 5;
  teams?: readonly RankableTradeTeam[];
  viewerCategoryRanks?: Partial<Record<FantasyCategoryKey, TeamCategoryRank>>;
  puntedCategories?: readonly FantasyCategoryKey[];
  onTogglePunt?: (category: FantasyCategoryKey) => void;
  onResetPunts?: () => void;
}

export function TradeComparisonTable({
  sendingTeamName,
  receivingTeamName,
  sendingPlayerIds,
  receivingPlayerIds,
  playerStats,
  headingLevel = 4,
  teams,
  viewerCategoryRanks,
  puntedCategories,
  onTogglePunt,
  onResetPunts,
}: TradeComparisonTableProps): React.JSX.Element {
  const headingId = useId();
  const [localPunted, setLocalPunted] = useState<FantasyCategoryKey[]>([]);
  const Heading = headingLevel === 5 ? 'h5' : 'h4';
  const selectionComplete = sendingPlayerIds.length > 0 && receivingPlayerIds.length > 0;

  if (!selectionComplete) {
    return (
      <section aria-labelledby={headingId} className="border border-border bg-card p-4">
        <Heading id={headingId} className="heading-card text-foreground">
          Category comparison
        </Heading>
        <p className="mt-1 text-sm text-muted-foreground">Pick from both teams to compare.</p>
      </section>
    );
  }

  const activePunted = puntedCategories ?? localPunted;
  const handleTogglePunt =
    onTogglePunt ??
    ((category: FantasyCategoryKey) => {
      setLocalPunted((current) =>
        current.includes(category)
          ? current.filter((item) => item !== category)
          : [...current, category]
      );
    });
  const handleResetPunts = onResetPunts ?? (() => setLocalPunted([]));

  const comparisons = compareTradeSelections(sendingPlayerIds, receivingPlayerIds, playerStats);
  const puntedSet = new Set(activePunted);
  const activeComparisons = comparisons.filter(
    (comparison) => !puntedSet.has(comparison.column.key)
  );
  const puntedCount = comparisons.length - activeComparisons.length;
  const summary = summarizeTradeComparisons(activeComparisons);
  const unavailableSummary = summary.unavailable > 0 ? ` · ${summary.unavailable} no data` : '';
  const puntedSummary = puntedCount > 0 ? ` · ${puntedCount} punted` : '';
  const unevenDealNote = formatUnevenDealNote(sendingPlayerIds.length, receivingPlayerIds.length);
  const ranks =
    viewerCategoryRanks ?? (teams ? computeTeamCategoryRanks(teams, playerStats) : undefined);
  const isHistorical = playerStats.context.season !== new Date().getFullYear();
  const sendingSample = formatPackageSample(sendingPlayerIds, playerStats);
  const receivingSample = formatPackageSample(receivingPlayerIds, playerStats);

  return (
    <section aria-labelledby={headingId} className="overflow-hidden border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <Heading id={headingId} className="heading-card text-foreground">
          Category comparison
        </Heading>
        <p className="mt-0.5 text-sm text-foreground">
          For {sendingTeamName}: {summary.gained} up · {summary.lost} down · {summary.even} level
          {unavailableSummary}
          {puntedSummary}
        </p>
        {unevenDealNote ? (
          <p className="mt-1 text-xs text-muted-foreground">{unevenDealNote}</p>
        ) : null}
        {isHistorical && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-warning-text">
            <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />
            Based on {playerStats.context.season} stats, not this season.
          </p>
        )}
        <TradePuntToggleStrip
          columns={comparisons.map((comparison) => comparison.column)}
          puntedCategories={activePunted}
          onTogglePunt={handleTogglePunt}
          onResetPunts={handleResetPunts}
          className="mt-3"
        />
      </div>

      {/* A focus target is required so keyboard users can scroll the wide comparison table. */}
      <div
        tabIndex={0}
        aria-label="Category comparison, horizontally scrollable"
        className={`overflow-x-auto ${focusInset}`}
      >
        <table className={cn(tableStyles.table, 'sm:min-w-[36rem]')}>
          <caption className="sr-only">
            Per-game category comparison of the players {sendingTeamName} and {receivingTeamName}
            each give up.
          </caption>
          <thead>
            <tr className={cn(tableStyles.headRow, 'h-10')}>
              <th scope="col" className={cn(tableStyles.th, 'px-3 py-2 sm:px-4')}>
                Category
              </th>
              <th
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'px-2 py-2 sm:px-3')}
              >
                {sendingTeamName}
              </th>
              <th
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'px-2 py-2 sm:px-3')}
              >
                {receivingTeamName}
              </th>
              <th scope="col" className={cn(tableStyles.th, 'px-3 py-2 sm:px-4')}>
                Gap
              </th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map((comparison) => {
              const direction = comparison.column.direction === 'LOW_WINS' ? 'lower' : 'higher';
              const isPunted = puntedSet.has(comparison.column.key);
              const rank = ranks?.[comparison.column.key];

              return (
                <tr key={comparison.column.key} className={cn(tableStyles.row, 'h-11')}>
                  <th
                    scope="row"
                    className={cn(
                      tableStyles.td,
                      'px-3 py-2 text-sm font-semibold text-foreground sm:px-4'
                    )}
                  >
                    <abbr
                      title={`${comparison.column.label}, ${direction} is better`}
                      aria-label={`${comparison.column.label}, ${direction} is better`}
                      className={cn(
                        'no-underline',
                        isPunted && 'line-through text-muted-foreground'
                      )}
                    >
                      {comparison.column.label}
                    </abbr>
                    {rank ? (
                      <span className="ml-2 text-xs font-normal tabular-nums text-muted-foreground">
                        {formatOrdinalRank(rank.rank, rank.totalTeams)}
                      </span>
                    ) : null}
                  </th>
                  <td
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'px-2 py-2 text-sm sm:px-3',
                      isPunted ? 'text-muted-foreground' : 'text-foreground'
                    )}
                  >
                    {formatComparisonValue(comparison.sendingAverage, comparison.column.key)}
                  </td>
                  <td
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'px-2 py-2 text-sm sm:px-3',
                      isPunted ? 'text-muted-foreground' : 'text-foreground'
                    )}
                  >
                    {formatComparisonValue(comparison.receivingAverage, comparison.column.key)}
                  </td>
                  <td className={cn(tableStyles.td, 'px-3 py-2 sm:px-4')}>
                    {isPunted ? (
                      <span className="text-sm font-semibold text-muted-foreground">Punted</span>
                    ) : (
                      <PackageDifferenceLabel
                        outcome={comparison.outcome}
                        value={formatImpactValue(
                          comparison.favourableDifference,
                          comparison.column.key,
                          comparison.outcome
                        )}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="border-t border-border px-4 py-2.5 text-xs leading-5 text-muted-foreground">
        Per-game package totals, {playerStats.context.season} season. {sendingTeamName}:{' '}
        {sendingSample}. {receivingTeamName}: {receivingSample}. For low-is-better categories a drop
        counts as up.
      </p>
    </section>
  );
}

const OUTCOME_STYLE: Record<
  ReturnType<typeof compareTradeSelections>[number]['outcome'],
  { valueClassName: string; label: string }
> = {
  favourable: {
    valueClassName: 'font-bold text-foreground',
    label: 'Up',
  },
  unfavourable: {
    valueClassName: 'font-bold text-foreground',
    label: 'Down',
  },
  even: { valueClassName: 'font-semibold text-foreground', label: 'Level' },
  unavailable: {
    valueClassName: 'font-semibold text-muted-foreground',
    label: 'No data',
  },
};

/** Signed value in the result colour, then the plain-language outcome; colour is never the only signal. */
function PackageDifferenceLabel({
  outcome,
  value,
}: {
  outcome: ReturnType<typeof compareTradeSelections>[number]['outcome'];
  value: string;
}): React.JSX.Element {
  const style = OUTCOME_STYLE[outcome];
  return (
    <span className="inline-flex items-baseline gap-2 text-sm">
      <span className={`min-w-10 tabular-nums ${style.valueClassName}`}>{value}</span>
      <span className="sr-only text-muted-foreground sm:not-sr-only">{style.label}</span>
    </span>
  );
}

function formatComparisonValue(
  value: number | null,
  category: keyof typeof FANTASY_CATEGORIES
): string {
  return formatStatValue(value, FANTASY_CATEGORIES[category]);
}

function formatImpactValue(
  value: number | null,
  category: keyof typeof FANTASY_CATEGORIES,
  outcome: ReturnType<typeof compareTradeSelections>[number]['outcome']
): string {
  if (value === null || outcome === 'unavailable') return '—';
  if (outcome === 'even') return formatComparisonValue(0, category);

  const magnitude = Math.abs(value);
  const normallyFormatted = formatComparisonValue(magnitude, category);
  const formattedMagnitude =
    Number.parseFloat(normallyFormatted) === 0
      ? formatSmallMagnitude(magnitude, category)
      : normallyFormatted;
  return `${outcome === 'favourable' ? '+' : '−'}${formattedMagnitude}`;
}

function formatSmallMagnitude(value: number, category: keyof typeof FANTASY_CATEGORIES): string {
  const decimalPlaces = Math.min(8, Math.max(3, Math.ceil(-Math.log10(value)) + 2));
  const formatted = value.toFixed(decimalPlaces).replace(/0+$/, '').replace(/\.$/, '');
  return FANTASY_CATEGORIES[category].format === 'percentage' ? `${formatted}%` : formatted;
}

function formatPackageSample(playerIds: string[], playerStats: LeaguePlayerStatDatasetDto): string {
  const gamesPlayed = playerIds
    .map((playerId) => playerStats.playersById[playerId]?.gamesPlayed)
    .filter((value): value is number => typeof value === 'number');
  const playerLabel = `${playerIds.length} ${playerIds.length === 1 ? 'player' : 'players'}`;
  if (gamesPlayed.length !== playerIds.length) return `${playerLabel} · games unknown`;

  const minimum = Math.min(...gamesPlayed);
  const maximum = Math.max(...gamesPlayed);
  const gamesLabel = minimum === maximum ? `${minimum} GP each` : `${minimum}–${maximum} GP`;
  return `${playerLabel} · ${gamesLabel}`;
}
