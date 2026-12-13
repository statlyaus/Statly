'use client';
import React from 'react';

import { Info } from 'lucide-react';

import { tableStyles } from '@/components/ui/controlStyles';
import Tooltip from '@/components/ui/Tooltip';
import { Spinner } from '@/components/ui/Spinner';
import { STATLY_Z_DESCRIPTION } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { DraftPlayer } from '@/types/draft';

import type { CategoryDirections } from './sortDraftPlayers';
import type { PlayerGridSortKey } from './PlayerGridControls';
import { PlayerTableRow, type PickControls } from './PlayerGridRow';
import {
  ACTIONS_COLUMN_WIDTH,
  MOBILE_ACTIONS_COLUMN_WIDTH,
  MOBILE_PLAYER_COLUMN_WIDTH,
  PLAYER_COLUMN_WIDTH,
  STAT_COLUMN_WIDTH,
  Z_SCORE_COLUMN_WIDTH,
  getCategorySortKey,
  type VisibleRowRange,
} from './playerGridLayout';

export interface PlayerGridTableProps {
  filteredPlayers: DraftPlayer[];
  visiblePlayers: DraftPlayer[];
  visibleCategories: FantasyCategoryKey[];
  visibleRange: VisibleRowRange;
  tableMinWidth: { mobile: number; desktop: number };
  statColumnCount: number;
  shouldWindowRows: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  registerRow: (index: number, element: HTMLTableRowElement | null) => void;
  focusedRow: number | null;
  selectedPlayerId: string | null;
  queuedIds: ReadonlySet<string>;
  watchedIds: ReadonlySet<string>;
  pendingWatchlistIds: ReadonlySet<string>;
  isLoading: boolean;
  loadingLabel?: string;
  isQueueMutationPending: boolean;
  selectionInFlight: boolean;
  canMakePick: boolean;
  pendingSelectionId: string | null;
  sortBy: PlayerGridSortKey;
  onSortChange: (sort: PlayerGridSortKey) => void;
  categoryDirections: CategoryDirections;
  setScrollTop: (scrollTop: number) => void;
  onKeyDown: (event: React.KeyboardEvent, playerIndex: number) => void;
  onFocusChange: (index: number | null) => void;
  pickControls: PickControls;
  onAddToQueue: (player: DraftPlayer) => void;
  onToggleWatchlist: (player: DraftPlayer) => void;
}

export function PlayerGridTable({
  filteredPlayers,
  visiblePlayers,
  visibleCategories,
  visibleRange,
  tableMinWidth,
  statColumnCount,
  shouldWindowRows,
  scrollContainerRef,
  registerRow,
  focusedRow,
  selectedPlayerId,
  queuedIds,
  watchedIds,
  pendingWatchlistIds,
  isLoading,
  loadingLabel,
  isQueueMutationPending,
  selectionInFlight,
  canMakePick,
  pendingSelectionId,
  sortBy,
  onSortChange,
  categoryDirections,
  setScrollTop,
  onKeyDown,
  onFocusChange,
  pickControls,
  onAddToQueue,
  onToggleWatchlist,
}: PlayerGridTableProps): React.JSX.Element {
  const statusLabel =
    loadingLabel ??
    (selectionInFlight
      ? 'Saving pick…'
      : isQueueMutationPending
        ? 'Updating queue…'
        : 'Updating draft board…');

  return (
    <div className="relative min-h-0 flex-1">
      <div className="flex h-full min-h-0 flex-col">
        {(isLoading || isQueueMutationPending) && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 border-b border-border bg-muted px-4 py-2 text-xs font-medium text-foreground"
          >
            <Spinner size="sm" />
            <span>{statusLabel}</span>
          </div>
        )}
        <div className="min-h-0 flex-1">
          <div
            ref={scrollContainerRef}
            className="h-full overflow-auto bg-card"
            onScroll={(event) => {
              if (shouldWindowRows) {
                setScrollTop(event.currentTarget.scrollTop);
              }
            }}
          >
            <table
              className={cn(
                tableStyles.table,
                'min-w-[var(--draft-table-min)] table-fixed sm:min-w-[var(--draft-table-min-sm)]'
              )}
              style={
                {
                  '--draft-player-col': `${MOBILE_PLAYER_COLUMN_WIDTH}px`,
                  '--draft-player-col-sm': `${PLAYER_COLUMN_WIDTH}px`,
                  '--draft-actions-col': `${MOBILE_ACTIONS_COLUMN_WIDTH}px`,
                  '--draft-actions-col-sm': `${ACTIONS_COLUMN_WIDTH}px`,
                  '--draft-table-min': `${tableMinWidth.mobile}px`,
                  '--draft-table-min-sm': `${tableMinWidth.desktop}px`,
                } as React.CSSProperties
              }
              aria-rowcount={filteredPlayers.length + (visibleCategories.length > 0 ? 2 : 1)}
              aria-label="Available draft players"
            >
              <caption className="sr-only">
                Available draft players with Statly Z, league stats, and draft actions.
              </caption>
              <colgroup>
                <col className="w-[var(--draft-player-col)] sm:w-[var(--draft-player-col-sm)]" />
                <col style={{ width: Z_SCORE_COLUMN_WIDTH }} />
                {visibleCategories.length > 0 ? (
                  visibleCategories.map((category) => (
                    <col key={category} style={{ width: STAT_COLUMN_WIDTH }} />
                  ))
                ) : (
                  <col style={{ width: STAT_COLUMN_WIDTH }} />
                )}
                <col className="w-[var(--draft-actions-col)] sm:w-[var(--draft-actions-col-sm)]" />
              </colgroup>
              <thead className="sticky top-0 z-10 border-b border-border bg-muted">
                <tr className={cn(tableStyles.headRow, 'bg-muted')}>
                  <th
                    scope="col"
                    rowSpan={visibleCategories.length > 0 ? 2 : 1}
                    className={cn(tableStyles.th, 'sticky left-0 z-20 bg-muted sm:px-5')}
                  >
                    Player
                  </th>
                  <th
                    scope="col"
                    rowSpan={visibleCategories.length > 0 ? 2 : 1}
                    aria-sort={sortBy === 'statlyZ' ? 'descending' : 'none'}
                    className={cn(
                      tableStyles.th,
                      tableStyles.number,
                      'border-l border-border/70 px-3'
                    )}
                  >
                    <div className="flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        onClick={() => onSortChange('statlyZ')}
                        className="inline-flex items-center justify-center rounded-cut px-2 py-1 text-xs font-semibold uppercase text-foreground transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        aria-label="Sort by Statly Z"
                      >
                        Statly Z
                      </button>
                      <Tooltip
                        content={STATLY_Z_DESCRIPTION}
                        placement="bottom"
                        size="sm"
                        delay={150}
                        contentClassName="leading-5"
                      >
                        <button
                          type="button"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-cut text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                          aria-label="About Statly Z"
                        >
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </Tooltip>
                    </div>
                  </th>
                  <th
                    scope={visibleCategories.length > 0 ? 'colgroup' : 'col'}
                    colSpan={visibleCategories.length > 0 ? visibleCategories.length : 1}
                    className={cn(tableStyles.th, 'border-x border-border/70')}
                  >
                    League Stats
                  </th>
                  <th
                    scope="col"
                    rowSpan={visibleCategories.length > 0 ? 2 : 1}
                    className={cn(tableStyles.th, 'sticky right-0 z-20 bg-muted sm:px-5')}
                  >
                    Actions
                  </th>
                </tr>
                {visibleCategories.length > 0 && (
                  <tr className={cn(tableStyles.headRow, 'border-t border-border/70 bg-muted')}>
                    {visibleCategories.map((category) => {
                      const categoryData = FANTASY_CATEGORIES[category];

                      return (
                        <th
                          key={category}
                          scope="col"
                          aria-label={categoryData.label}
                          aria-sort={
                            sortBy !== getCategorySortKey(category)
                              ? 'none'
                              : categoryDirections[category] === 'LOW_WINS'
                                ? 'ascending'
                                : 'descending'
                          }
                          className={cn(
                            tableStyles.th,
                            tableStyles.number,
                            'border-l border-border/70 px-3 py-2 first:border-l'
                          )}
                          title={categoryData.label}
                        >
                          <button
                            type="button"
                            onClick={() => onSortChange(getCategorySortKey(category))}
                            className="ml-auto inline-flex min-h-7 min-w-10 items-center justify-center rounded-cut px-2 text-[0.6875rem] font-semibold uppercase text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                            aria-label={`Sort by ${categoryData.label}`}
                          >
                            {categoryData.abbrev}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                )}
              </thead>
              <tbody>
                {shouldWindowRows && visibleRange.topSpacerHeight > 0 && (
                  <tr aria-hidden="true" role="presentation">
                    <td
                      colSpan={2 + statColumnCount + 1}
                      className="border-0 p-0"
                      style={{ height: visibleRange.topSpacerHeight }}
                    />
                  </tr>
                )}
                {visiblePlayers.map((player, visibleIndex) => {
                  const index = visibleRange.start + visibleIndex;

                  return (
                    <PlayerTableRow
                      key={player.id}
                      player={player}
                      index={index}
                      isFocused={focusedRow === index}
                      isSelected={selectedPlayerId === player.id}
                      isQueued={queuedIds.has(player.id)}
                      isWatched={watchedIds.has(player.id)}
                      isWatchlistPending={pendingWatchlistIds.has(player.id)}
                      isLoading={isLoading}
                      isQueueMutationPending={isQueueMutationPending}
                      selectionInFlight={selectionInFlight}
                      canMakePick={canMakePick}
                      pendingSelectionId={pendingSelectionId}
                      visibleCategories={visibleCategories}
                      onKeyDown={onKeyDown}
                      onFocusChange={onFocusChange}
                      pickControls={pickControls}
                      onAddToQueue={onAddToQueue}
                      onToggleWatchlist={onToggleWatchlist}
                      registerRow={registerRow}
                    />
                  );
                })}
                {shouldWindowRows && visibleRange.bottomSpacerHeight > 0 && (
                  <tr aria-hidden="true" role="presentation">
                    <td
                      colSpan={2 + statColumnCount + 1}
                      className="border-0 p-0"
                      style={{ height: visibleRange.bottomSpacerHeight }}
                    />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
