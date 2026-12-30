import { memo } from 'react';
import Link from 'next/link';

import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  FANTASY_CATEGORIES,
  formatStatValue,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

import {
  formatRankDelta,
  formatZScore,
  type RankingsDisplayMode,
  type RankingsWorkbenchRow,
} from './rankingsWorkbenchModel';
import { statTierFor } from './statTiers';

export interface RankingsCategoryColumn {
  key: FantasyCategoryKey;
  label: string;
  shortLabel: string;
  isLowWins: boolean;
}

interface Props extends RankingsWorkbenchRow {
  categoryColumns: readonly RankingsCategoryColumn[];
  puntedSet: ReadonlySet<FantasyCategoryKey>;
  displayMode: RankingsDisplayMode;
}

/**
 * One player. Memoised because typing in the search re-renders the table while most rows stay the
 * same, so it takes the parts of a row: the row object itself is new on every search.
 */
export const RankingsTableRow = memo(function RankingsTableRow({
  player,
  effectiveRank,
  effectiveOverall,
  rankDelta,
  categoryColumns,
  puntedSet,
  displayMode,
}: Props) {
  const deltaText = formatRankDelta(rankDelta);
  return (
    <tr className={cn(tableStyles.row, 'hover:bg-muted')}>
      <td className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}>
        <span className="text-sm font-bold text-foreground">{effectiveRank}</span>
        {deltaText ? (
          <span
            className={cn(
              'ml-1.5 text-xs font-semibold tabular-nums',
              rankDelta > 0 ? 'text-success' : 'text-destructive-text'
            )}
          >
            <span aria-hidden="true">{deltaText}</span>
            <span className="sr-only">
              {rankDelta > 0 ? ` up ${rankDelta}` : ` down ${Math.abs(rankDelta)}`}
            </span>
          </span>
        ) : null}
      </td>
      <td
        className={cn(
          tableStyles.td,
          'sticky left-0 z-[1] whitespace-nowrap bg-card shadow-[1px_0_0_0_var(--border)]'
        )}
      >
        <Link
          href={`/players/${encodeURIComponent(player.playerId)}`}
          className="text-sm font-medium text-foreground underline-offset-2 hover:underline"
        >
          {player.playerName}
        </Link>
      </td>
      <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
        <span className="text-sm text-muted-foreground">{player.team}</span>
      </td>
      <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
        <span className="text-sm text-muted-foreground">{player.position}</span>
      </td>
      <td className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}>
        <span className="text-sm font-medium text-foreground">{player.games}</span>
      </td>
      <td className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}>
        <span className="text-sm font-bold text-foreground">
          {Number.isFinite(effectiveOverall) ? effectiveOverall.toFixed(1) : '0.0'}
        </span>
      </td>

      {categoryColumns.map(({ key: cat, label }) => {
        const perGame = player.categories?.[cat]?.perGame ?? null;
        const z = player.categories?.[cat]?.zScore ?? null;
        const isPunted = puntedSet.has(cat);

        if (perGame === null || z === null) {
          // A stat the player never reported is missing, not zero.
          return (
            <td
              key={cat}
              className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-2')}
            >
              <span className="text-xs text-muted-foreground" aria-hidden="true">
                –
              </span>
              <span className="sr-only">{label} not reported</span>
            </td>
          );
        }

        const formattedValue =
          displayMode === 'zScore'
            ? formatZScore(z)
            : formatStatValue(perGame, FANTASY_CATEGORIES[cat]);

        if (isPunted) {
          return (
            <td
              key={cat}
              className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-2')}
            >
              <div className="rounded bg-muted px-1 py-1 text-xs text-muted-foreground">
                <div className="font-semibold line-through">{formattedValue}</div>
                <span className="sr-only">Punted</span>
              </div>
            </td>
          );
        }

        const tier = statTierFor(z);
        return (
          <td
            key={cat}
            className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-2')}
          >
            <div className={`rounded px-1 py-1 text-xs ${tier.className}`}>
              <div className="font-bold">{formattedValue}</div>
              <div className="mt-0.5">
                <tier.Icon aria-hidden="true" className="mx-auto size-3.5" />
                <span className="sr-only"> {tier.label}</span>
              </div>
            </div>
          </td>
        );
      })}
    </tr>
  );
});
