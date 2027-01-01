import { memo } from 'react';
import Link from 'next/link';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { tableStyles } from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';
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
import { STAT_TIER_LABELS, STAT_TIER_STYLES, statTierFor } from './statTiers';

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
  /** Paper is as narrow as a phone, but the table takes a third of the pages. */
  isPrinting: boolean;
}

/**
 * On phones a row is two lines: the player, then every stat in one line under the table's headings.
 * The heading and the numbers share `stat`, so they line up, and wrap together when large text or a
 * league with many categories needs more than one line.
 */
export const rankingsPhoneLayout = {
  row: 'max-md:relative max-md:flex max-md:flex-wrap max-md:items-start max-md:px-3 max-md:py-2.5 max-md:before:order-1 max-md:before:w-full max-md:before:content-[""]',
  rank: 'max-md:block max-md:w-9 max-md:p-0 max-md:pl-1 max-md:text-left max-md:leading-6',
  player: 'max-md:static max-md:block max-md:w-[calc(100%-6.75rem)] max-md:min-w-32 max-md:p-0',
  overall: 'max-md:block max-md:w-18 max-md:p-0 max-md:pr-6 max-md:leading-6',
  /** After the row's break, so the stats always start a line of their own. */
  stat: 'max-md:order-2 max-md:block max-md:w-[max(1.9rem,calc(100%/var(--stats-per-line)))] max-md:px-0',
  hidden: 'max-md:hidden',
} as const;

/**
 * The heading already says it is a percentage, so the number does not repeat the sign. From 100 up a
 * decimal says nothing and crowds the column.
 */
export function statText(category: FantasyCategoryKey, perGame: number): string {
  if (Number(perGame.toFixed(1)) >= 100) return perGame.toFixed(0);
  return formatStatValue(perGame, FANTASY_CATEGORIES[category]).replace('%', '');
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
  isPrinting,
}: Props) {
  const phone = isPrinting ? null : rankingsPhoneLayout;
  const deltaText = formatRankDelta(rankDelta);
  return (
    <tr className={cn(tableStyles.row, 'group hover:bg-muted', phone?.row)}>
      <td
        className={cn(
          tableStyles.td,
          tableStyles.number,
          'w-16 whitespace-nowrap px-3 py-2 font-bold text-foreground md:max-lg:px-2 lg:pl-6',
          phone?.rank
        )}
      >
        {effectiveRank}
      </td>
      <th
        scope="row"
        className={cn(
          tableStyles.td,
          'sticky left-0 z-[1] bg-card px-3 py-2 md:max-lg:px-2 text-left font-normal group-hover:bg-muted',
          phone?.player
        )}
      >
        <Link
          href={`/players/${encodeURIComponent(player.playerId)}`}
          className={cn(
            // Clears the site header and the sticky headings when the keyboard moves up the list.
            'scroll-mt-32 whitespace-nowrap text-[0.9375rem] font-semibold text-foreground underline-offset-4 hover:underline',
            // Stretched over the row, so a tap anywhere opens the player.
            phone &&
              'max-md:whitespace-normal max-md:text-base max-md:after:absolute max-md:after:inset-0'
          )}
        >
          {player.playerName}
        </Link>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <ClubSquare club={player.team} />
          <span>{player.position}</span>
          <span className="md:hidden print:hidden">
            {player.games} {player.games === 1 ? 'game' : 'games'}
          </span>
          {deltaText ? (
            <span
              className={cn(
                'font-semibold',
                rankDelta > 0 ? 'text-success' : 'text-destructive-text'
              )}
            >
              {deltaText}
            </span>
          ) : null}
        </span>
        <RowChevron className="absolute right-3 top-3.5 md:hidden print:hidden" />
      </th>
      <td
        className={cn(
          tableStyles.td,
          tableStyles.number,
          'px-3 py-2 md:max-lg:px-2 text-muted-foreground',
          phone?.hidden
        )}
      >
        {player.games}
      </td>
      <td
        className={cn(
          tableStyles.td,
          tableStyles.number,
          'px-3 py-2 md:max-lg:px-2 text-base font-bold text-foreground',
          phone?.overall
        )}
      >
        {Number.isFinite(effectiveOverall) ? effectiveOverall.toFixed(1) : '0.0'}
        <span className="block text-xs font-normal leading-4 text-muted-foreground md:hidden print:hidden">
          Total Z
        </span>
      </td>

      {categoryColumns.map(({ key, label }) => {
        const perGame = player.categories?.[key]?.perGame ?? null;
        const z = player.categories?.[key]?.zScore ?? null;
        const cellClass = cn(
          tableStyles.td,
          tableStyles.number,
          'whitespace-nowrap px-1 py-2 lg:last:pr-4.5',
          phone && 'max-md:pb-0 max-md:pt-1.5',
          phone?.stat
        );

        if (perGame === null || z === null) {
          // A stat the player never reported is missing, not zero: a gap, which the key explains.
          return (
            <td key={key} className={cellClass}>
              <span className="sr-only">{label} not recorded</span>
            </td>
          );
        }

        const isPunted = puntedSet.has(key);
        const tier = isPunted ? 'typical' : statTierFor(z);
        const tierLabel = isPunted ? 'punted' : STAT_TIER_LABELS[tier];
        return (
          <td key={key} className={cellClass}>
            <span
              className={cn(
                'px-1.5',
                phone && 'max-md:px-0.5 max-md:text-[0.8125rem] max-md:tracking-tight',
                STAT_TIER_STYLES[tier],
                isPunted && 'text-muted-foreground line-through'
              )}
            >
              {displayMode === 'zScore' ? formatZScore(z) : statText(key, perGame)}
              {tierLabel ? <span className="sr-only"> {tierLabel}</span> : null}
            </span>
          </td>
        );
      })}
    </tr>
  );
});
