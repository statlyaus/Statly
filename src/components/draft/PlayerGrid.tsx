'use client';
import React, { useEffect, useMemo, useRef } from 'react';

import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { DraftPlayer } from '@/types/draft';

import type { CategoryDirections } from './sortDraftPlayers';
import {
  PlayerGridControls,
  PlayerGridEmptyState,
  type PlayerGridSortKey,
} from './PlayerGridControls';
import { PlayerGridTable } from './PlayerGridTable';
import {
  ACTIONS_COLUMN_WIDTH,
  MOBILE_ACTIONS_COLUMN_WIDTH,
  MOBILE_PLAYER_COLUMN_WIDTH,
  PLAYER_COLUMN_WIDTH,
  STAT_COLUMN_WIDTH,
  Z_SCORE_COLUMN_WIDTH,
} from './playerGridLayout';
import { usePlayerGridKeyboard } from './usePlayerGridKeyboard';
import { usePlayerGridWindow } from './usePlayerGridWindow';
import { usePlayerPickSelection } from './usePlayerPickSelection';

export interface PlayerGridSelection {
  canMakePick: boolean;
  queuedPlayerIds: string[];
  watchedPlayerIds: string[];
  pendingWatchlistPlayerIds?: string[];
  isLoading: boolean;
  isQueueMutationPending?: boolean;
}

export interface PlayerGridFilters {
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
}

export interface PlayerGridActions {
  onPlayerSelect: (player: DraftPlayer) => void | Promise<void>;
  onAddToQueue: (player: DraftPlayer) => void;
  onToggleWatchlist: (player: DraftPlayer) => void;
}

export interface PlayerGridProps {
  players: DraftPlayer[];
  totalPlayers: number;
  selectedCategories: FantasyCategoryKey[];
  /** The league's direction per category; a LOW_WINS category sorts lowest first. */
  categoryDirections?: CategoryDirections;
  selection: PlayerGridSelection;
  filters: PlayerGridFilters;
  actions: PlayerGridActions;
  emptyStateMessage?: string;
  className?: string;
}

export default function PlayerGrid({
  players,
  totalPlayers,
  selectedCategories,
  categoryDirections = {},
  selection,
  filters,
  actions,
  emptyStateMessage,
  className,
}: PlayerGridProps): React.JSX.Element {
  const {
    canMakePick,
    queuedPlayerIds,
    watchedPlayerIds,
    pendingWatchlistPlayerIds = [],
    isLoading,
    isQueueMutationPending = false,
  } = selection;
  const {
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
  } = filters;
  const { onPlayerSelect, onAddToQueue, onToggleWatchlist } = actions;
  const searchInputRef = useRef<HTMLInputElement>(null);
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
  const statColumnCount = Math.max(visibleCategories.length, 1);
  const scrollingColumnsWidth = Z_SCORE_COLUMN_WIDTH + statColumnCount * STAT_COLUMN_WIDTH;
  const tableMinWidth = {
    mobile: MOBILE_PLAYER_COLUMN_WIDTH + scrollingColumnsWidth + MOBILE_ACTIONS_COLUMN_WIDTH,
    desktop: PLAYER_COLUMN_WIDTH + scrollingColumnsWidth + ACTIONS_COLUMN_WIDTH,
  };
  const {
    rowRefs,
    scrollContainerRef,
    shouldWindowRows,
    visibleRange,
    visiblePlayers,
    viewportHeight,
    virtualizedRowHeight,
    registerRow,
    handleScrollTopChange,
    resetScroll,
  } = usePlayerGridWindow(filteredPlayers, visibleCategories.length);
  const {
    selectedPlayerId,
    pendingSelectionId,
    selectionInFlight,
    pickControls,
    handlePlayerArm,
    disarm,
  } = usePlayerPickSelection(players, canMakePick, onPlayerSelect);
  const { focusedRow, setFocusedRow, handleKeyDown } = usePlayerGridKeyboard({
    players: filteredPlayers,
    rowRefs,
    scrollContainerRef,
    shouldWindowRows,
    viewportHeight,
    virtualizedRowHeight,
    handlePlayerArm,
    disarm,
  });

  useEffect(() => {
    resetScroll();
    setFocusedRow(null);
  }, [resetScroll, setFocusedRow, searchQuery, positionFilter, sortBy]);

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
