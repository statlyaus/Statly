'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { PlayerMovementFilter } from '@/lib/players/positionChange';
import type { ByeRoundFilter, PositionalVorpConfig } from '@/lib/players/positionalVorp';
import { getTeamName } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { DraftPlayer } from '@/types/draft';

import {
  PlayerGridControls,
  PlayerGridEmptyState,
  type PlayerGridSortKey,
} from './PlayerGridControls';
import type { PlayerGridMode } from './PlayerGridRow';
import { closeOnConfirm } from './PickButton';
import { PlayerComparisonBar, PlayerComparisonDrawer } from './PlayerComparisonDrawer';
import { PlayerGridTable } from './PlayerGridTable';
import { PlayerResearchDrawer } from './PlayerResearchDrawer';
import { buildResearchCsv } from './researchCsvAndImport';
import { MAX_COMPARISON_PLAYERS, toggleComparisonPlayerId } from './playerComparisonModel';
import type { PlayerMatchLogItem } from './playerMatchSplits';
import {
  ACTIONS_COLUMN_WIDTH,
  GAMES_COLUMN_WIDTH,
  MOBILE_ACTIONS_COLUMN_WIDTH,
  MOBILE_PLAYER_COLUMN_WIDTH,
  PLAYER_COLUMN_WIDTH,
  STAT_COLUMN_WIDTH,
  Z_SCORE_COLUMN_WIDTH,
} from './playerGridLayout';
import {
  filterResearchPlayers,
  isSeasonCachedLocally,
  projectPlayersForResearch,
  type OwnershipFilter,
  type ShortlistFilter,
  type StatDisplayBasis,
} from './playerResearchModel';
import { sortDraftPlayers, type CategoryDirections } from './sortDraftPlayers';
import { usePlayerGridKeyboard } from './usePlayerGridKeyboard';
import { usePlayerGridWindow } from './usePlayerGridWindow';
import { usePlayerPickSelection } from './usePlayerPickSelection';

export interface PlayerGridSelection {
  canMakePick: boolean;
  /** Whether your team has an open spot for the player; left out where nobody is picking. */
  hasSpot?: (player: DraftPlayer) => boolean;
  queuedPlayerIds: string[];
  watchedPlayerIds: string[];
  notesByPlayerId?: ReadonlyMap<string, string>;
  pendingWatchlistPlayerIds?: string[];
  isLoading: boolean;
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
  /** Who has each player; left out until the league's draft is over. */
  ownershipFilter?: OwnershipFilter;
  onOwnershipFilterChange?: (ownership: OwnershipFilter) => void;
}

export interface PlayerGridActions {
  onPlayerSelect: (player: DraftPlayer) => void | Promise<void>;
  onToggleQueue: (player: DraftPlayer) => void;
  onToggleWatchlist: (player: DraftPlayer) => void;
  onSaveWatchlistNote?: (playerId: string, notes: string) => void | Promise<void>;
}

export interface PlayerGridProps {
  players: DraftPlayer[];
  /** Full unfiltered player pool so club choices stay complete while filters are active. */
  allPlayers?: DraftPlayer[];
  totalPlayers: number;
  selectedCategories: FantasyCategoryKey[];
  /** The league's direction per category; a LOW_WINS category sorts lowest first. */
  categoryDirections?: CategoryDirections;
  mode?: PlayerGridMode;
  canManageShortlist?: boolean;
  canManageQueue?: boolean;
  referenceYear?: number | null;
  selection: PlayerGridSelection;
  filters: PlayerGridFilters;
  actions: PlayerGridActions;
  emptyStateMessage?: string;
  className?: string;
  /** Optional external control so Watchlist and Queue rows can open the same research drawer. */
  inspectedPlayerId?: string | null;
  onInspectedPlayerIdChange?: (playerId: string | null) => void;
  /** Optional external control so Watchlist and Queue rows can pin targets to the comparison tray. */
  comparedPlayerIds?: readonly string[];
  onComparedPlayerIdsChange?: (playerIds: string[]) => void;
  /** League roster shape so positional VORP reflects starter scarcity in this league. */
  vorpConfig?: PositionalVorpConfig;
  /** Optional observer for punted categories so sibling panels (e.g. build analyzer) stay in sync. */
  onPuntedCategoriesChange?: (categories: FantasyCategoryKey[]) => void;
  /** Optional preloaded match logs keyed by playerId (used in deterministic tests). */
  matchLogsByPlayerId?: Readonly<Record<string, readonly PlayerMatchLogItem[]>>;
}

export default function PlayerGrid({
  players,
  allPlayers,
  totalPlayers,
  selectedCategories,
  categoryDirections = {},
  mode = 'draft',
  canManageShortlist = true,
  canManageQueue = canManageShortlist,
  referenceYear,
  selection,
  filters,
  actions,
  emptyStateMessage,
  className,
  inspectedPlayerId: controlledInspectedPlayerId,
  onInspectedPlayerIdChange,
  comparedPlayerIds: controlledComparedPlayerIds,
  onComparedPlayerIdsChange,
  vorpConfig,
  onPuntedCategoriesChange,
  matchLogsByPlayerId,
}: PlayerGridProps): React.JSX.Element {
  const {
    canMakePick,
    hasSpot,
    queuedPlayerIds,
    watchedPlayerIds,
    notesByPlayerId,
    pendingWatchlistPlayerIds = [],
    isLoading,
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
    ownershipFilter = 'ALL',
    onOwnershipFilterChange,
  } = filters;
  const { onPlayerSelect, onToggleQueue, onToggleWatchlist, onSaveWatchlistNote } = actions;
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [clubFilter, setClubFilter] = useState<string>('ALL');
  const [movementFilter, setMovementFilter] = useState<PlayerMovementFilter>('ALL');
  const [byeFilter, setByeFilter] = useState<ByeRoundFilter>('ALL');
  const [minGames, setMinGames] = useState<number>(0);
  const [shortlistFilter, setShortlistFilter] = useState<ShortlistFilter>('ALL');
  const [statBasis, setStatBasis] = useState<StatDisplayBasis>('perGame');
  const [puntedCategories, setPuntedCategories] = useState<FantasyCategoryKey[]>([]);
  const [sortReversed, setSortReversed] = useState<boolean>(false);
  const [localSeasonOverride, setLocalSeasonOverride] = useState<number | null>(null);
  const [internalInspectedPlayerId, setInternalInspectedPlayerId] = useState<string | null>(null);
  const [internalComparedPlayerIds, setInternalComparedPlayerIds] = useState<string[]>([]);
  const [isComparisonOpen, setIsComparisonOpen] = useState<boolean>(false);
  const lastSortKeyRef = useRef<PlayerGridSortKey>(sortBy);

  const inspectedPlayerId =
    controlledInspectedPlayerId !== undefined
      ? controlledInspectedPlayerId
      : internalInspectedPlayerId;
  const setInspectedPlayerId = useCallback(
    (nextId: string | null) => {
      if (controlledInspectedPlayerId === undefined) {
        setInternalInspectedPlayerId(nextId);
      }
      onInspectedPlayerIdChange?.(nextId);
    },
    [controlledInspectedPlayerId, onInspectedPlayerIdChange]
  );

  const handleInspectPlayer = useCallback(
    (player: DraftPlayer) => setInspectedPlayerId(player.id),
    [setInspectedPlayerId]
  );

  const comparedPlayerIds = controlledComparedPlayerIds ?? internalComparedPlayerIds;

  useEffect(() => {
    if (lastSortKeyRef.current !== sortBy) {
      lastSortKeyRef.current = sortBy;
      setSortReversed(false);
    }
  }, [sortBy]);

  useEffect(() => {
    if (localSeasonOverride !== null && statSeason === localSeasonOverride) {
      setLocalSeasonOverride(null);
    }
  }, [localSeasonOverride, statSeason]);

  const handleSortChange = useCallback(
    (nextSort: PlayerGridSortKey) => {
      if (nextSort === sortBy) {
        setSortReversed((current) => !current);
      } else {
        lastSortKeyRef.current = nextSort;
        setSortReversed(false);
      }
      onSortChange(nextSort);
    },
    [onSortChange, sortBy]
  );

  const handleSeasonChange = useCallback(
    (nextSeason: number) => {
      const sourcePool = allPlayers ?? players;
      const isCached = isSeasonCachedLocally(sourcePool, nextSeason, statSeasons);
      setLocalSeasonOverride(isCached ? nextSeason : null);
      onStatSeasonChange?.(nextSeason);
    },
    [allPlayers, onStatSeasonChange, players, statSeasons]
  );

  const handleTogglePuntCategory = useCallback((category: FantasyCategoryKey) => {
    setPuntedCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category]
    );
  }, []);

  useEffect(() => {
    onPuntedCategoriesChange?.(puntedCategories);
  }, [onPuntedCategoriesChange, puntedCategories]);

  const queuedIds = useMemo(() => new Set(queuedPlayerIds), [queuedPlayerIds]);
  const watchedIds = useMemo(() => new Set(watchedPlayerIds), [watchedPlayerIds]);
  const pendingWatchlistIds = useMemo(
    () => new Set(pendingWatchlistPlayerIds),
    [pendingWatchlistPlayerIds]
  );
  const puntedSet = useMemo(() => new Set(puntedCategories), [puntedCategories]);
  const visibleCategories = useMemo(
    () => selectedCategories.filter((category) => FANTASY_CATEGORIES[category]),
    [selectedCategories]
  );

  const clubSourcePlayers = allPlayers ?? players;
  const rawPlayersById = useMemo(() => {
    const map = new Map<string, DraftPlayer>();
    for (const player of clubSourcePlayers) {
      map.set(player.id, player);
    }
    for (const player of players) {
      if (!map.has(player.id)) map.set(player.id, player);
    }
    return map;
  }, [clubSourcePlayers, players]);

  const handlePlayerSelectAction = useCallback(
    (player: DraftPlayer) => onPlayerSelect(rawPlayersById.get(player.id) ?? player),
    [onPlayerSelect, rawPlayersById]
  );
  const handleToggleQueueAction = useCallback(
    (player: DraftPlayer) => onToggleQueue(rawPlayersById.get(player.id) ?? player),
    [onToggleQueue, rawPlayersById]
  );
  const handleToggleWatchlistAction = useCallback(
    (player: DraftPlayer) => onToggleWatchlist(rawPlayersById.get(player.id) ?? player),
    [onToggleWatchlist, rawPlayersById]
  );

  const availableByeRounds = useMemo(() => {
    const rounds = new Set<number>();
    for (const player of clubSourcePlayers) {
      for (const round of player.byeRounds ?? []) {
        if (round >= 11 && round <= 16) rounds.add(round);
      }
    }
    return rounds.size > 0 ? Array.from(rounds).sort((a, b) => a - b) : [12, 13, 14, 15, 16];
  }, [clubSourcePlayers]);

  const availableClubs = useMemo(() => {
    const clubs = new Set<string>();
    for (const player of clubSourcePlayers) {
      const trimmed = player.club?.trim();
      if (trimmed) clubs.add(getTeamName(trimmed));
    }
    return Array.from(clubs).sort((a, b) => a.localeCompare(b));
  }, [clubSourcePlayers]);

  const effectiveSeason = localSeasonOverride ?? statSeason ?? null;

  // The full pool is projected once; the visible slice reuses those rows, so VORP cut-offs come
  // from the whole pool and nothing is projected twice.
  const fullPoolProjected = useMemo(
    () =>
      projectPlayersForResearch(allPlayers ?? players, {
        statSeason: effectiveSeason,
        puntedCategories,
        vorpConfig,
      }),
    [allPlayers, effectiveSeason, players, puntedCategories, vorpConfig]
  );

  const projectedPlayers = useMemo(() => {
    if (!allPlayers) return fullPoolProjected;
    const byId = new Map(fullPoolProjected.map((player) => [player.id, player]));
    const slice = players.map((player) => byId.get(player.id));
    if (slice.every((player) => player !== undefined)) {
      return slice as typeof fullPoolProjected;
    }
    return projectPlayersForResearch(players, {
      statSeason: effectiveSeason,
      puntedCategories,
      vorpConfig,
      vorpBaselinePlayers: allPlayers,
    });
  }, [allPlayers, effectiveSeason, fullPoolProjected, players, puntedCategories, vorpConfig]);

  // Null while no shortlist filter is on, so a watch or a note does not rebuild the list and redraw
  // every row.
  const shortlistIds = useMemo(
    () => (shortlistFilter === 'ALL' ? null : { watchedIds, queuedIds, notesByPlayerId }),
    [notesByPlayerId, queuedIds, shortlistFilter, watchedIds]
  );

  const filteredPlayers = useMemo(() => {
    const narrowed = filterResearchPlayers(projectedPlayers, {
      clubFilter,
      movementFilter,
      byeFilter,
      minGames,
      shortlistFilter,
      ...shortlistIds,
    });
    const needsGridSort =
      sortReversed ||
      statBasis === 'totals' ||
      puntedCategories.length > 0 ||
      localSeasonOverride !== null ||
      sortBy === 'vorp' ||
      sortBy === 'games' ||
      sortBy === 'tog' ||
      sortBy === 'yoy' ||
      sortBy === 'adpDelta';

    return needsGridSort
      ? sortDraftPlayers(narrowed, sortBy, categoryDirections, {
          reverse: sortReversed,
          statBasis,
        })
      : narrowed;
  }, [
    byeFilter,
    categoryDirections,
    clubFilter,
    localSeasonOverride,
    minGames,
    movementFilter,
    projectedPlayers,
    puntedCategories.length,
    shortlistFilter,
    shortlistIds,
    sortBy,
    sortReversed,
    statBasis,
  ]);

  const inspectedPlayer = useMemo(() => {
    if (!inspectedPlayerId) return null;
    return (
      filteredPlayers.find((player) => player.id === inspectedPlayerId) ??
      fullPoolProjected.find((player) => player.id === inspectedPlayerId) ??
      null
    );
  }, [filteredPlayers, fullPoolProjected, inspectedPlayerId]);

  const comparedPlayers = useMemo(() => {
    if (comparedPlayerIds.length === 0) return [];
    const byId = new Map(fullPoolProjected.map((player) => [player.id, player]));
    for (const player of filteredPlayers) {
      if (!byId.has(player.id)) byId.set(player.id, player);
    }
    return comparedPlayerIds
      .map((id) => byId.get(id))
      .filter((player): player is NonNullable<typeof player> => Boolean(player));
  }, [comparedPlayerIds, filteredPlayers, fullPoolProjected]);

  const resolvedComparedIds = useMemo(
    () => comparedPlayers.map((player) => player.id),
    [comparedPlayers]
  );
  const comparedIds = useMemo(() => new Set(resolvedComparedIds), [resolvedComparedIds]);
  const isCompareFull = comparedPlayers.length >= MAX_COMPARISON_PLAYERS;

  useEffect(() => {
    if (isComparisonOpen && comparedPlayers.length === 0) {
      setIsComparisonOpen(false);
    }
  }, [comparedPlayers.length, isComparisonOpen]);

  const handleToggleCompare = useCallback(
    (playerId: string) => {
      const baseIds = totalPlayers > 0 ? resolvedComparedIds : comparedPlayerIds;
      const next = toggleComparisonPlayerId(baseIds, playerId);
      if (controlledComparedPlayerIds === undefined) {
        setInternalComparedPlayerIds(next);
      }
      onComparedPlayerIdsChange?.(next);
      if (next.length === 0) {
        setIsComparisonOpen(false);
      }
    },
    [
      comparedPlayerIds,
      controlledComparedPlayerIds,
      onComparedPlayerIdsChange,
      resolvedComparedIds,
      totalPlayers,
    ]
  );

  const handleClearCompared = useCallback(() => {
    if (controlledComparedPlayerIds === undefined) {
      setInternalComparedPlayerIds([]);
    }
    onComparedPlayerIdsChange?.([]);
    setIsComparisonOpen(false);
  }, [controlledComparedPlayerIds, onComparedPlayerIdsChange]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    positionFilter !== 'ALL' ||
    clubFilter !== 'ALL' ||
    movementFilter !== 'ALL' ||
    byeFilter !== 'ALL' ||
    minGames > 0 ||
    shortlistFilter !== 'ALL' ||
    ownershipFilter !== 'ALL' ||
    puntedCategories.length > 0 ||
    sortBy !== 'statlyZ' ||
    sortReversed;

  const clearAllFilters = useCallback(() => {
    onSearchChange('');
    onPositionFilterChange('ALL');
    setClubFilter('ALL');
    setMovementFilter('ALL');
    setByeFilter('ALL');
    setMinGames(0);
    setShortlistFilter('ALL');
    onOwnershipFilterChange?.('ALL');
    setPuntedCategories([]);
    setSortReversed(false);
    onSortChange('statlyZ');
  }, [onOwnershipFilterChange, onPositionFilterChange, onSearchChange, onSortChange]);

  const statColumnCount = Math.max(visibleCategories.length, 1);
  const scrollingColumnsWidth =
    Z_SCORE_COLUMN_WIDTH + GAMES_COLUMN_WIDTH + statColumnCount * STAT_COLUMN_WIDTH;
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
  const { selectedPlayerId, pendingSelectionId, selectionInFlight, pickControls, disarm } =
    usePlayerPickSelection(clubSourcePlayers, canMakePick, handlePlayerSelectAction, hasSpot);
  const closeCard = () => {
    disarm();
    setInspectedPlayerId(null);
    setIsComparisonOpen(false);
  };
  const cardPick = closeOnConfirm(
    {
      controls: pickControls,
      enabled: canMakePick && !isLoading && !selectionInFlight,
      pendingPlayerId: pendingSelectionId,
    },
    closeCard
  );
  const { focusedRow, setFocusedRow, handleKeyDown } = usePlayerGridKeyboard({
    players: filteredPlayers,
    rowRefs,
    scrollContainerRef,
    shouldWindowRows,
    viewportHeight,
    virtualizedRowHeight,
    disarm,
  });

  useEffect(() => {
    resetScroll();
    setFocusedRow(null);
  }, [
    resetScroll,
    setFocusedRow,
    searchQuery,
    positionFilter,
    clubFilter,
    movementFilter,
    byeFilter,
    minGames,
    shortlistFilter,
    ownershipFilter,
    statBasis,
    sortBy,
    sortReversed,
  ]);

  const handleExportCsv = useCallback(() => {
    const csv = buildResearchCsv({
      players: filteredPlayers,
      categories: visibleCategories,
      statBasis,
      notesByPlayerId,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const seasonSuffix = effectiveSeason ? `-${effectiveSeason}` : '';
    link.download = `statly-players${seasonSuffix}-${statBasis}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [effectiveSeason, filteredPlayers, notesByPlayerId, statBasis, visibleCategories]);

  if (totalPlayers === 0 && filteredPlayers.length === 0 && !hasActiveFilters) {
    return (
      <PlayerGridEmptyState
        hasActiveFilters={false}
        emptyStateMessage={emptyStateMessage}
        className={className}
        onClearFilters={clearAllFilters}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden border border-border bg-card text-card-foreground',
        // The filters and the list take their width from here, so it has to come from the parent.
        'w-full min-w-0',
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
        availableClubs={availableClubs}
        clubFilter={clubFilter}
        onClubFilterChange={setClubFilter}
        movementFilter={movementFilter}
        onMovementFilterChange={setMovementFilter}
        availableByeRounds={availableByeRounds}
        byeFilter={byeFilter}
        onByeFilterChange={setByeFilter}
        minGames={minGames}
        onMinGamesChange={setMinGames}
        shortlistFilter={shortlistFilter}
        onShortlistFilterChange={setShortlistFilter}
        ownershipFilter={ownershipFilter}
        onOwnershipFilterChange={onOwnershipFilterChange}
        statBasis={statBasis}
        onStatBasisChange={setStatBasis}
        visibleCategories={visibleCategories}
        puntedCategories={puntedCategories}
        onTogglePuntCategory={handleTogglePuntCategory}
        onResetPunts={() => setPuntedCategories([])}
        sortBy={sortBy}
        onSortChange={handleSortChange}
        statSeason={effectiveSeason}
        statSeasons={statSeasons}
        referenceYear={referenceYear}
        onStatSeasonChange={onStatSeasonChange ? handleSeasonChange : undefined}
        filteredPlayerCount={filteredPlayers.length}
        totalPlayers={totalPlayers}
        hasActiveFilters={hasActiveFilters}
        onClearAllFilters={clearAllFilters}
        onExportCsv={handleExportCsv}
        canManageShortlist={canManageShortlist}
        canManageQueue={canManageQueue}
      />

      {filteredPlayers.length === 0 ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <PlayerGridEmptyState
            hasActiveFilters={hasActiveFilters}
            emptyStateMessage={emptyStateMessage}
            className="border-0"
            onClearFilters={clearAllFilters}
          />
        </div>
      ) : (
        <PlayerGridTable
          rows={{
            filteredPlayers,
            visiblePlayers,
            visibleRange,
            shouldWindowRows,
            scrollContainerRef,
            registerRow,
            setScrollTop: handleScrollTopChange,
          }}
          columns={{
            visibleCategories,
            tableMinWidth,
            statColumnCount,
            sortBy,
            sortReversed,
            statBasis,
            puntedSet,
            onSortChange: handleSortChange,
            categoryDirections,
          }}
          selection={{
            mode,
            canManageShortlist,
            canManageQueue,
            focusedRow,
            selectedPlayerId,
            queuedIds,
            watchedIds,
            notesByPlayerId,
            comparedIds,
            isCompareFull,
            pendingWatchlistIds,
            isLoading,
            selectionInFlight,
            canMakePick,
            pendingSelectionId,
          }}
          interactions={{
            onKeyDown: handleKeyDown,
            onFocusChange: setFocusedRow,
            pickControls,
            onToggleQueue: handleToggleQueueAction,
            onToggleWatchlist: handleToggleWatchlistAction,
            onInspectPlayer: handleInspectPlayer,
            onToggleCompare: handleToggleCompare,
          }}
        />
      )}

      <PlayerComparisonBar
        players={comparedPlayers}
        onOpenComparison={() => setIsComparisonOpen(true)}
        onRemovePlayer={handleToggleCompare}
        onClearAll={handleClearCompared}
      />

      <PlayerResearchDrawer
        player={inspectedPlayer}
        onClose={closeCard}
        pick={cardPick}
        visibleCategories={visibleCategories}
        categoryDirections={categoryDirections}
        puntedCategories={puntedCategories}
        initialStatBasis={statBasis}
        referenceYear={referenceYear ?? statSeasons?.[0] ?? null}
        isWatched={inspectedPlayer ? watchedIds.has(inspectedPlayer.id) : false}
        watchlistNote={inspectedPlayer ? notesByPlayerId?.get(inspectedPlayer.id) : undefined}
        onSaveWatchlistNote={onSaveWatchlistNote}
        isQueued={inspectedPlayer ? queuedIds.has(inspectedPlayer.id) : false}
        isWatchlistPending={inspectedPlayer ? pendingWatchlistIds.has(inspectedPlayer.id) : false}
        canManageShortlist={canManageShortlist}
        canManageQueue={canManageQueue}
        onToggleWatchlist={handleToggleWatchlistAction}
        onToggleQueue={handleToggleQueueAction}
        isCompared={inspectedPlayer ? comparedIds.has(inspectedPlayer.id) : false}
        isCompareFull={isCompareFull}
        comparedCount={comparedPlayers.length}
        onToggleCompare={handleToggleCompare}
        onOpenComparison={() => setIsComparisonOpen(true)}
        initialMatches={inspectedPlayer ? matchLogsByPlayerId?.[inspectedPlayer.id] : undefined}
      />

      <PlayerComparisonDrawer
        isOpen={isComparisonOpen}
        players={comparedPlayers}
        onClose={closeCard}
        pick={cardPick}
        onRemovePlayer={handleToggleCompare}
        onClearAll={handleClearCompared}
        onInspectPlayer={(playerId) => setInspectedPlayerId(playerId)}
        visibleCategories={visibleCategories}
        categoryDirections={categoryDirections}
        puntedCategories={puntedCategories}
        initialStatBasis={statBasis}
        activeSeason={effectiveSeason}
        referenceYear={referenceYear ?? statSeasons?.[0] ?? null}
        vorpConfig={vorpConfig}
        vorpBaselinePlayers={allPlayers ?? players}
        watchedIds={watchedIds}
        queuedIds={queuedIds}
        pendingWatchlistIds={pendingWatchlistIds}
        canManageShortlist={canManageShortlist}
        canManageQueue={canManageQueue}
        onToggleWatchlist={handleToggleWatchlistAction}
        onToggleQueue={handleToggleQueueAction}
      />
    </div>
  );
}
