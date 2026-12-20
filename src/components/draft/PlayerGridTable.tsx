'use client';
import React from 'react';

import { focusOutline, tableStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { StatlyZInfoPopover } from '@/components/ui/StatlyZInfoPopover';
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

export interface PlayerGridTableRows {
  filteredPlayers: DraftPlayer[];
  visiblePlayers: DraftPlayer[];
  visibleRange: VisibleRowRange;
  shouldWindowRows: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  registerRow: (index: number, element: HTMLTableRowElement | null) => void;
  setScrollTop: (scrollTop: number) => void;
}

export interface PlayerGridTableColumns {
  visibleCategories: FantasyCategoryKey[];
  tableMinWidth: { mobile: number; desktop: number };
  statColumnCount: number;
  sortBy: PlayerGridSortKey;
  onSortChange: (sort: PlayerGridSortKey) => void;
  categoryDirections: CategoryDirections;
}

export interface PlayerGridTableSelection {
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
}

export interface PlayerGridTableInteractions {
  onKeyDown: (event: React.KeyboardEvent, playerIndex: number) => void;
  onFocusChange: (index: number | null) => void;
  pickControls: PickControls;
  onAddToQueue: (player: DraftPlayer) => void;
  onToggleWatchlist: (player: DraftPlayer) => void;
}

export interface PlayerGridTableProps {
  rows: PlayerGridTableRows;
  columns: PlayerGridTableColumns;
  selection: PlayerGridTableSelection;
  interactions: PlayerGridTableInteractions;
}

export function PlayerGridTable({
  rows,
  columns,
  selection,
  interactions,
}: PlayerGridTableProps): React.JSX.Element {
  const {
    filteredPlayers,
    visiblePlayers,
    visibleRange,
    shouldWindowRows,
    scrollContainerRef,
    registerRow,
    setScrollTop,
  } = rows;
  const {
    visibleCategories,
    tableMinWidth,
    statColumnCount,
    sortBy,
    onSortChange,
    categoryDirections,
  } = columns;
  const {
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
  } = selection;
  const { onKeyDown, onFocusChange, pickControls, onAddToQueue, onToggleWatchlist } = interactions;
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
            className="h-full overflow-auto bg-card [scrollbar-gutter:stable]"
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
                    className={cn(
                      tableStyles.th,
                      'sticky left-0 z-20 bg-muted shadow-[1px_0_0_0_var(--border)] sm:px-5'
                    )}
                  >
                    Player
                  </th>
                  <th
                    scope="col"
                    rowSpan={visibleCategories.length > 0 ? 2 : 1}
                    aria-sort={sortBy === 'statlyZ' ? 'descending' : undefined}
                    className={cn(
                      tableStyles.th,
                      tableStyles.number,
                      'border-l border-border/70 px-3'
                    )}
                  >
                    {/* 8px apart, so one control's focus ring never covers the other. */}
                    <div className="flex items-center justify-end gap-x-2">
                      <button
                        type="button"
                        onClick={() => onSortChange('statlyZ')}
                        className={`inline-flex items-center justify-center rounded-cut px-1 py-1 text-xs font-semibold uppercase text-foreground transition-colors hover:bg-background ${focusOutline}`}
                        aria-label="Statly Z, sort by Statly Z"
                      >
                        Statly Z{sortBy === 'statlyZ' ? <span aria-hidden="true">▼</span> : null}
                      </button>
                      <StatlyZInfoPopover align="end" />
                    </div>
                  </th>
                  <th
                    scope={visibleCategories.length > 0 ? 'colgroup' : 'col'}
                    colSpan={visibleCategories.length > 0 ? visibleCategories.length : 1}
                    className={cn(tableStyles.th, 'border-x border-border/70')}
                  >
                    League stats
                  </th>
                  <th
                    scope="col"
                    rowSpan={visibleCategories.length > 0 ? 2 : 1}
                    className={cn(
                      tableStyles.th,
                      'sticky right-0 z-20 bg-muted px-3 shadow-[-1px_0_0_0_var(--border)]'
                    )}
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
                              ? undefined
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
                            className={cn(
                              `ml-auto inline-flex min-h-7 min-w-10 items-center justify-center gap-0.5 rounded-cut px-2 text-[0.6875rem] font-semibold uppercase transition-colors hover:bg-background hover:text-foreground ${focusOutline}`,
                              sortBy === getCategorySortKey(category)
                                ? 'text-foreground'
                                : 'text-muted-foreground'
                            )}
                            aria-label={`${categoryData.abbrev}, sort by ${categoryData.label.toLowerCase()}`}
                          >
                            {categoryData.abbrev}
                            {sortBy === getCategorySortKey(category) ? (
                              <span aria-hidden="true">
                                {categoryDirections[category] === 'LOW_WINS' ? '▲' : '▼'}
                              </span>
                            ) : null}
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
