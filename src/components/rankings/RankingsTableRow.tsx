import { memo } from 'react';
import Link from 'next/link';

import { phoneRow } from '@/components/players/phonePlayerRow';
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
  type RankingsSortKey,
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
  sortKey: RankingsSortKey;
  /** Paper is narrow enough for the phone layout, which takes three times the pages of the table. */
  isPrinting: boolean;
}

/**
 * The row on phones: rank, player and overall fill the first line exactly, so the stats start on the
 * next one, three to a line. The sizes are in rem with a minimum, so large text wraps instead of
 * being squeezed.
 */
const phoneLayout = {
  row: 'max-md:items-start max-md:gap-x-2 max-md:gap-y-1.5 max-md:py-3',
  rank: 'max-md:block max-md:w-9 max-md:p-0 max-md:text-left',
  player: 'max-md:w-[calc(100%-8rem)] max-md:min-w-32 max-md:whitespace-normal',
  overall:
    'max-md:block max-md:w-19 max-md:p-0 max-md:pr-6 max-md:before:block max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]',
  stat: 'max-md:order-2 max-md:block max-md:w-[calc((100%-1rem)/3)] max-md:min-w-23 max-md:p-0',
  /** The label and the value sit at the two ends, so the numbers line up down the list. */
  chip: 'max-md:flex max-md:items-center max-md:gap-1 max-md:px-1.5 max-md:before:mr-auto max-md:before:content-[attr(data-label)]',
  delta: 'max-md:ml-0 max-md:block',
  /** Stretched over the row, so a tap anywhere opens the player. */
  link: 'max-md:text-base max-md:font-semibold max-md:after:absolute max-md:after:inset-0',
  /** Team, position and games, which sit under the name instead. */
  hidden: 'max-md:hidden',
  icon: 'max-md:mt-0',
} as const;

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
  sortKey,
  isPrinting,
}: Props) {
  const phone = isPrinting ? null : phoneLayout;
  const list = isPrinting ? null : phoneRow;
  const deltaText = formatRankDelta(rankDelta);
  return (
    <tr className={cn(tableStyles.row, 'hover:bg-muted', list?.row, phone?.row)}>
      <td className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3', phone?.rank)}>
        <span className="text-sm font-bold text-foreground">{effectiveRank}</span>
        {deltaText ? (
          <span
            className={cn(
              'ml-1.5 text-xs font-semibold tabular-nums',
              phone?.delta,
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
          'sticky left-0 z-[1] whitespace-nowrap bg-card shadow-[1px_0_0_0_var(--border)]',
          list?.player,
          phone?.player
        )}
      >
        <Link
          href={`/players/${encodeURIComponent(player.playerId)}`}
          className={cn(
            'text-sm font-medium text-foreground underline-offset-2 hover:underline',
            phone?.link
          )}
        >
          {player.playerName}
        </Link>
        {/* The columns hidden on phones. */}
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground md:hidden print:hidden">
          {player.position}
          {player.team ? <ClubSquare club={player.team} /> : null}
          <span>
            {player.games} {player.games === 1 ? 'game' : 'games'}
          </span>
        </span>
        <RowChevron className="absolute right-3 top-4 md:hidden print:hidden" />
      </td>
      <td className={cn(tableStyles.td, 'whitespace-nowrap px-3', phone?.hidden)}>
        <span className="text-sm text-muted-foreground">{player.team}</span>
      </td>
      <td className={cn(tableStyles.td, 'whitespace-nowrap px-3', phone?.hidden)}>
        <span className="text-sm text-muted-foreground">{player.position}</span>
      </td>
      <td
        className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3', phone?.hidden)}
      >
        <span className="text-sm font-medium text-foreground">{player.games}</span>
      </td>
      <td
        data-label="Overall"
        className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3', phone?.overall)}
      >
        <span className="text-sm font-bold text-foreground">
          {Number.isFinite(effectiveOverall) ? effectiveOverall.toFixed(1) : '0.0'}
        </span>
      </td>

      {categoryColumns.map(({ key: cat, label, shortLabel }) => {
        const perGame = player.categories?.[cat]?.perGame ?? null;
        const z = player.categories?.[cat]?.zScore ?? null;
        const isPunted = puntedSet.has(cat);
        const cellClass = cn(
          tableStyles.td,
          tableStyles.number,
          'whitespace-nowrap px-2',
          phone?.stat,
          sortKey === cat && list?.ranked
        );

        if (perGame === null || z === null) {
          // A stat the player never reported is missing, not zero.
          return (
            <td key={cat} className={cellClass}>
              <div
                data-label={shortLabel}
                className={cn('text-xs text-muted-foreground', phone && 'max-md:py-1', phone?.chip)}
              >
                <span aria-hidden="true">–</span>
                <span className="sr-only">{label} not reported</span>
              </div>
            </td>
          );
        }

        const formattedValue =
          displayMode === 'zScore'
            ? formatZScore(z)
            : formatStatValue(perGame, FANTASY_CATEGORIES[cat]);

        if (isPunted) {
          return (
            <td key={cat} className={cellClass}>
              <div
                data-label={shortLabel}
                className={cn(
                  'rounded bg-muted px-1 py-1 text-xs text-muted-foreground',
                  phone?.chip
                )}
              >
                <div className="font-semibold line-through">{formattedValue}</div>
                <span className="sr-only">Punted</span>
              </div>
            </td>
          );
        }

        const tier = statTierFor(z);
        return (
          <td key={cat} className={cellClass}>
            <div
              data-label={shortLabel}
              className={cn('rounded px-1 py-1 text-xs', tier.className, phone?.chip)}
            >
              <div className="font-bold">{formattedValue}</div>
              <div className={cn('mt-0.5', phone?.icon)}>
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
