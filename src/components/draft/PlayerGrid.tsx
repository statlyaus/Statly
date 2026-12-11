'use client';
import React, { useMemo, useCallback, useRef, useState, useEffect } from 'react';

import { Info } from 'lucide-react';

import { tableStyles } from '@/components/ui/controlStyles';
import Tooltip from '@/components/ui/Tooltip';
import { STATLY_Z_DESCRIPTION } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { DraftPlayer } from '@/types/draft';

import type { CategoryDirections } from './sortDraftPlayers';
import { Spinner } from '@/components/ui/Spinner';
import {
  PlayerGridControls,
  PlayerGridEmptyState,
  type PlayerGridSortKey,
} from './PlayerGridControls';
import { PlayerTableRow, type PickControls } from './PlayerGridRow';

interface PlayerGridProps {
  players: DraftPlayer[];
  totalPlayers: number;
  onPlayerSelect: (player: DraftPlayer) => void | Promise<void>;
  onAddToQueue: (player: DraftPlayer) => void;
  onToggleWatchlist: (player: DraftPlayer) => void;
  canMakePick: boolean;
  queuedPlayerIds: string[];
  watchedPlayerIds: string[];
  pendingWatchlistPlayerIds?: string[];
  selectedCategories: FantasyCategoryKey[];
  /** The league's direction per category; a LOW_WINS category sorts lowest first. */
  categoryDirections?: CategoryDirections;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  positionFilter: string;
  onPositionFilterChange: (position: string) => void;
  availablePositions: string[];
  sortBy: PlayerGridSortKey;
  onSortChange: (sort: PlayerGridSortKey) => void;
  statSeason?: number | null;
  statSeasons?: number[];
  onStatSeasonChange?: (season: number) => void;
  isLoading: boolean;
  isQueueMutationPending?: boolean;
  emptyStateMessage?: string;
  className?: string;
}

const PLAYER_COLUMN_WIDTH = 340;
const Z_SCORE_COLUMN_WIDTH = 144;
const STAT_COLUMN_WIDTH = 88;
const ACTIONS_COLUMN_WIDTH = 236;
// Below `sm` the identity and actions columns both stay pinned, so they must fit a 390px phone
// together; the Statly Z and stat columns scroll between them.
const MOBILE_PLAYER_COLUMN_WIDTH = 136;
const MOBILE_ACTIONS_COLUMN_WIDTH = 200;
const FALLBACK_TABLE_VIEWPORT_HEIGHT = 680;
const FALLBACK_VIRTUALIZED_ROW_HEIGHT = 112;
const VIRTUALIZED_ROW_OVERSCAN = 6;
const VIRTUALIZED_ROW_THRESHOLD = 120;

interface VisibleRowRange {
  start: number;
  end: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

function getCategorySortKey(category: FantasyCategoryKey): PlayerGridSortKey {
  return `category:${category}`;
}

function isPromiseLike(value: void | Promise<void>): value is Promise<void> {
  return Boolean(value && typeof value.then === 'function');
}

interface PlayerGridTableProps {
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

function PlayerGridTable({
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
  return (
    <div className="relative min-h-0 flex-1">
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
                className={cn(tableStyles.th, tableStyles.number, 'border-l border-border/70 px-3')}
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
                        className="ml-auto inline-flex min-h-7 min-w-10 items-center justify-center rounded-cut px-2 text-[11px] font-semibold uppercase text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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

      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-card/85">
          <div className="text-center">
            <Spinner className="mb-2" />
            <p className="text-sm text-foreground">Processing...</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlayerGrid({
  players,
  totalPlayers,
  onPlayerSelect,
  onAddToQueue,
  onToggleWatchlist,
  canMakePick,
  queuedPlayerIds,
  watchedPlayerIds,
  pendingWatchlistPlayerIds = [],
  selectedCategories,
  categoryDirections = {},
  searchQuery,
  onSearchChange,
  positionFilter,
  onPositionFilterChange,
  availablePositions,
  sortBy,
  onSortChange,
  statSeason,
  statSeasons,
  onStatSeasonChange,
  isLoading,
  isQueueMutationPending = false,
  emptyStateMessage,
  className,
}: PlayerGridProps): React.JSX.Element {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [pendingSelectionId, setPendingSelectionId] = useState<string | null>(null);
  const [armedPlayerId, setArmedPlayerId] = useState<string | null>(null);
  const [focusedRow, setFocusedRow] = useState<number | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(FALLBACK_TABLE_VIEWPORT_HEIGHT);
  const [virtualizedRowHeight, setVirtualizedRowHeight] = useState(FALLBACK_VIRTUALIZED_ROW_HEIGHT);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingScrollTopRef = useRef(0);
  const scrollFrameRef = useRef<number | null>(null);
  const queuedIds = useMemo(() => new Set(queuedPlayerIds), [queuedPlayerIds]);
  const watchedIds = useMemo(() => new Set(watchedPlayerIds), [watchedPlayerIds]);
  const pendingWatchlistIds = useMemo(
    () => new Set(pendingWatchlistPlayerIds),
    [pendingWatchlistPlayerIds]
  );
  const visibleCategories = useMemo(
    () => selectedCategories.filter((category) => FANTASY_CATEGORIES[category]),
    [selectedCategories]
  );
  const filteredPlayers = players;

  const hasActiveFilters =
    searchQuery.trim().length > 0 || positionFilter !== 'ALL' || sortBy !== 'statlyZ';
  const selectionInFlight = pendingSelectionId !== null;
  const statColumnCount = Math.max(visibleCategories.length, 1);
  const scrollingColumnsWidth = Z_SCORE_COLUMN_WIDTH + statColumnCount * STAT_COLUMN_WIDTH;
  const tableMinWidth = {
    mobile: MOBILE_PLAYER_COLUMN_WIDTH + scrollingColumnsWidth + MOBILE_ACTIONS_COLUMN_WIDTH,
    desktop: PLAYER_COLUMN_WIDTH + scrollingColumnsWidth + ACTIONS_COLUMN_WIDTH,
  };
  const shouldWindowRows = filteredPlayers.length > VIRTUALIZED_ROW_THRESHOLD;
  const visibleRange = useMemo<VisibleRowRange>(() => {
    if (!shouldWindowRows) {
      return {
        start: 0,
        end: filteredPlayers.length,
        topSpacerHeight: 0,
        bottomSpacerHeight: 0,
      };
    }

    const firstVisibleRow = Math.floor(scrollTop / virtualizedRowHeight);
    const start = Math.max(0, firstVisibleRow - VIRTUALIZED_ROW_OVERSCAN);
    const visibleRowCount =
      Math.ceil(viewportHeight / virtualizedRowHeight) + VIRTUALIZED_ROW_OVERSCAN * 2;
    const end = Math.min(filteredPlayers.length, start + visibleRowCount);

    return {
      start,
      end,
      topSpacerHeight: start * virtualizedRowHeight,
      bottomSpacerHeight: (filteredPlayers.length - end) * virtualizedRowHeight,
    };
  }, [filteredPlayers.length, scrollTop, shouldWindowRows, viewportHeight, virtualizedRowHeight]);
  const visiblePlayers = useMemo(
    () => filteredPlayers.slice(visibleRange.start, visibleRange.end),
    [filteredPlayers, visibleRange.end, visibleRange.start]
  );

  const registerRow = useCallback((index: number, element: HTMLTableRowElement | null) => {
    rowRefs.current[index] = element;
  }, []);

  const handleScrollTopChange = useCallback((nextScrollTop: number) => {
    pendingScrollTopRef.current = nextScrollTop;
    if (scrollFrameRef.current !== null) return;

    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      setScrollTop(pendingScrollTopRef.current);
    });
  }, []);

  useEffect(
    () => () => {
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!shouldWindowRows) return;

    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const updateViewportHeight = () => {
      if (scrollContainer.clientHeight > 0) {
        setViewportHeight(scrollContainer.clientHeight);
      }
    };

    updateViewportHeight();
    if (typeof ResizeObserver === 'undefined') return;

    const resizeObserver = new ResizeObserver(updateViewportHeight);
    resizeObserver.observe(scrollContainer);

    return () => resizeObserver.disconnect();
  }, [shouldWindowRows]);

  useEffect(() => {
    if (!shouldWindowRows) return;

    const measuredHeights = rowRefs.current
      .map((row) => row?.getBoundingClientRect().height ?? 0)
      .filter((height) => height > 0);
    if (measuredHeights.length === 0) return;

    const measuredAverage =
      measuredHeights.reduce((total, height) => total + height, 0) / measuredHeights.length;
    setVirtualizedRowHeight((currentHeight) =>
      Math.abs(currentHeight - measuredAverage) > 0.5 ? measuredAverage : currentHeight
    );
  }, [shouldWindowRows, visibleCategories.length]);

  // Handle player selection
  const handlePlayerSelect = useCallback(
    (player: DraftPlayer) => {
      if (!canMakePick || selectionInFlight) return;

      const clearPendingSelection = () => {
        setPendingSelectionId(null);
        setSelectedPlayerId((currentPlayerId) =>
          currentPlayerId === player.id ? null : currentPlayerId
        );
      };

      setArmedPlayerId(null);
      setPendingSelectionId(player.id);
      setSelectedPlayerId(player.id);

      const selectionResult = onPlayerSelect(player);

      if (isPromiseLike(selectionResult)) {
        void selectionResult.finally(clearPendingSelection);
        return;
      }

      clearPendingSelection();
    },
    [canMakePick, onPlayerSelect, selectionInFlight]
  );

  const handlePlayerArm = useCallback(
    (player: DraftPlayer) => {
      setSelectedPlayerId(player.id);
      setArmedPlayerId(canMakePick && !selectionInFlight ? player.id : null);
    },
    [canMakePick, selectionInFlight]
  );

  const pickControls = useMemo<PickControls>(
    () => ({
      armedPlayerId,
      onArm: handlePlayerArm,
      onConfirm: handlePlayerSelect,
      onCancel: () => setArmedPlayerId(null),
    }),
    [armedPlayerId, handlePlayerArm, handlePlayerSelect]
  );

  // An armed pick never outlives the clock or the player's availability.
  useEffect(() => {
    if (!armedPlayerId) return;
    if (!canMakePick || !players.some((player) => player.id === armedPlayerId)) {
      setArmedPlayerId(null);
    }
  }, [armedPlayerId, canMakePick, players]);

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent, playerIndex: number) => {
      switch (event.key) {
        case 'ArrowDown': {
          event.preventDefault();
          const nextIndex = Math.min(playerIndex + 1, filteredPlayers.length - 1);
          setFocusedRow(nextIndex);
          rowRefs.current[nextIndex]?.scrollIntoView({ block: 'center' });
          break;
        }
        case 'ArrowUp': {
          event.preventDefault();
          const prevIndex = Math.max(playerIndex - 1, 0);
          setFocusedRow(prevIndex);
          rowRefs.current[prevIndex]?.scrollIntoView({ block: 'center' });
          break;
        }
        case 'Enter':
        case ' ': {
          // Let a focused Confirm, Cancel, Queue or Watch button activate natively.
          if (event.target !== event.currentTarget) break;
          event.preventDefault();
          handlePlayerArm(filteredPlayers[playerIndex]);
          break;
        }
        case 'Escape': {
          setArmedPlayerId(null);
          break;
        }
        case 'Home': {
          event.preventDefault();
          setFocusedRow(0);
          rowRefs.current[0]?.scrollIntoView({ block: 'start' });
          break;
        }
        case 'End': {
          event.preventDefault();
          const lastIndex = filteredPlayers.length - 1;
          setFocusedRow(lastIndex);
          rowRefs.current[lastIndex]?.scrollIntoView({ block: 'end' });
          break;
        }
        default:
          break;
      }
    },
    [filteredPlayers, handlePlayerArm]
  );

  // Focus management
  useEffect(() => {
    if (focusedRow !== null) {
      if (shouldWindowRows) {
        scrollContainerRef.current?.scrollTo?.({
          top: Math.max(0, focusedRow * virtualizedRowHeight - viewportHeight / 2),
          behavior: 'auto',
        });
      } else {
        rowRefs.current[focusedRow]?.scrollIntoView({ block: 'center' });
      }
    }
  }, [focusedRow, shouldWindowRows, viewportHeight, virtualizedRowHeight]);

  useEffect(() => {
    if (scrollFrameRef.current !== null) {
      window.cancelAnimationFrame(scrollFrameRef.current);
      scrollFrameRef.current = null;
    }
    pendingScrollTopRef.current = 0;
    rowRefs.current = [];
    setFocusedRow(null);
    setScrollTop(0);
    scrollContainerRef.current?.scrollTo?.({ top: 0, behavior: 'auto' });
  }, [searchQuery, positionFilter, sortBy]);

  // Empty state
  if (filteredPlayers.length === 0) {
    return (
      <PlayerGridEmptyState
        hasActiveFilters={hasActiveFilters}
        emptyStateMessage={emptyStateMessage}
        className={className}
        onClearFilters={() => {
          onSearchChange('');
          onPositionFilterChange('ALL');
          onSortChange('statlyZ');
        }}
        onScrollToTop={() => rowRefs.current[0]?.scrollIntoView({ block: 'start' })}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden border border-border bg-card text-card-foreground',
        className
      )}
    >
      <PlayerGridControls
        searchInputRef={searchInputRef}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        positionFilter={positionFilter}
        onPositionFilterChange={onPositionFilterChange}
        availablePositions={availablePositions}
        sortBy={sortBy}
        onSortChange={onSortChange}
        statSeason={statSeason}
        statSeasons={statSeasons}
        onStatSeasonChange={onStatSeasonChange}
        filteredPlayerCount={filteredPlayers.length}
        totalPlayers={totalPlayers}
        hasActiveFilters={hasActiveFilters}
      />

      <PlayerGridTable
        filteredPlayers={filteredPlayers}
        visiblePlayers={visiblePlayers}
        visibleCategories={visibleCategories}
        visibleRange={visibleRange}
        tableMinWidth={tableMinWidth}
        statColumnCount={statColumnCount}
        shouldWindowRows={shouldWindowRows}
        scrollContainerRef={scrollContainerRef}
        registerRow={registerRow}
        focusedRow={focusedRow}
        selectedPlayerId={selectedPlayerId}
        queuedIds={queuedIds}
        watchedIds={watchedIds}
        pendingWatchlistIds={pendingWatchlistIds}
        isLoading={isLoading}
        isQueueMutationPending={isQueueMutationPending}
        selectionInFlight={selectionInFlight}
        canMakePick={canMakePick}
        pendingSelectionId={pendingSelectionId}
        sortBy={sortBy}
        onSortChange={onSortChange}
        categoryDirections={categoryDirections}
        setScrollTop={handleScrollTopChange}
        onKeyDown={handleKeyDown}
        onFocusChange={setFocusedRow}
        pickControls={pickControls}
        onAddToQueue={onAddToQueue}
        onToggleWatchlist={onToggleWatchlist}
      />
    </div>
  );
}
