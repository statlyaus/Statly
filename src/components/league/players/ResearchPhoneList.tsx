'use client';

import { useId, useMemo, useState } from 'react';

import {
  PlayerComparisonBar,
  PlayerComparisonDrawer,
} from '@/components/draft/PlayerComparisonDrawer';
import { closeOnConfirm, type RowPick } from '@/components/draft/PickButton';
import type { PlayerGridProps } from '@/components/draft/PlayerGrid';
import { PlayerGridEmptyState } from '@/components/draft/PlayerGridControls';
import {
  MAX_COMPARISON_PLAYERS,
  toggleComparisonPlayerId,
} from '@/components/draft/playerComparisonModel';
import { PlayerResearchDrawer } from '@/components/draft/PlayerResearchDrawer';
import { usePlayerPickSelection } from '@/components/draft/usePlayerPickSelection';
import { PhoneFiltersButton } from '@/components/players/PhoneFilters';
import { CategoryLegend, LegendItem } from '@/components/players/phonePlayerRow';
import { SearchField } from '@/components/ui/SearchField';
import { StatlyZInfoPopover } from '@/components/ui/StatlyZInfoPopover';
import { buttonStyles, fieldLabelStyles } from '@/components/ui/controlStyles';
import type { DraftPlayer } from '@/types/draft';
import { FANTASY_CATEGORIES } from '@/types/fantasyCategories';

import { ResearchPhoneFilters } from './ResearchPhoneFilters';
import { ResearchPhoneRow } from './ResearchPhoneRow';
import type { ResearchListPreview } from './researchPreview';
import { useResearchPhoneList } from './useResearchPhoneList';

export type ResearchPhoneListProps = PlayerGridProps &
  Required<
    Pick<
      PlayerGridProps,
      | 'inspectedPlayerId'
      | 'onInspectedPlayerIdChange'
      | 'comparedPlayerIds'
      | 'onComparedPlayerIdsChange'
    >
  > & {
    /** The live draft is on this coach's pick, so the row's button drafts instead of queueing. */
    isYourTurn?: boolean;
    /** Another view has the screen: only the player's sheet and the pinned players stay up. */
    listHidden?: boolean;
    /** The first screen, shown until the players themselves arrive. */
    preview?: ResearchListPreview | null;
  };

/** The player grid as a list the page scrolls, for phones: research, and the live draft room. */
export function ResearchPhoneList(props: ResearchPhoneListProps): React.JSX.Element {
  const {
    selectedCategories,
    categoryDirections,
    canManageShortlist = true,
    canManageQueue = canManageShortlist,
    referenceYear,
    vorpConfig,
    players,
    allPlayers = players,
    selection,
    filters,
    inspectedPlayerId,
    onInspectedPlayerIdChange,
    comparedPlayerIds,
    onComparedPlayerIdsChange,
    emptyStateMessage,
    isYourTurn = false,
    listHidden = false,
    preview,
  } = props;
  const list = useResearchPhoneList(props);
  // The rows carry the chosen season's numbers, so an action hands back the player as it was loaded.
  const actions = useMemo(() => {
    const loaded = new Map(allPlayers.map((player) => [player.id, player]));
    const withLoaded = (act: (player: DraftPlayer) => void) => (player: DraftPlayer) =>
      act(loaded.get(player.id) ?? player);
    return {
      onPlayerSelect: withLoaded(props.actions.onPlayerSelect),
      onToggleQueue: withLoaded(props.actions.onToggleQueue),
      onToggleWatchlist: withLoaded(props.actions.onToggleWatchlist),
    };
  }, [allPlayers, props.actions]);
  const pick = usePlayerPickSelection(
    allPlayers,
    selection.canMakePick,
    actions.onPlayerSelect,
    selection.hasSpot
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const filtersId = useId();
  const searchId = useId();

  const categories = useMemo(
    () => selectedCategories.filter((category) => FANTASY_CATEGORIES[category]),
    [selectedCategories]
  );
  const pendingWatchlistIds = useMemo(
    () => new Set(selection.pendingWatchlistPlayerIds),
    [selection.pendingWatchlistPlayerIds]
  );
  const compared = useMemo(
    () => comparedPlayerIds.flatMap((id) => list.pool.find((player) => player.id === id) ?? []),
    [comparedPlayerIds, list.pool]
  );
  // A preview row has no past seasons to open, so the sheet waits for the player himself.
  const inspected = preview
    ? null
    : (list.pool.find((player) => player.id === inspectedPlayerId) ?? null);
  const toggleCompare = (playerId: string) => {
    const next = toggleComparisonPlayerId([...comparedPlayerIds], playerId);
    onComparedPlayerIdsChange(next);
    if (next.length === 0) setComparisonOpen(false);
  };
  const clearCompared = () => {
    onComparedPlayerIdsChange([]);
    setComparisonOpen(false);
  };
  const rowPick: RowPick = {
    controls: pick.pickControls,
    enabled: selection.canMakePick && !selection.isLoading && !pick.selectionInFlight,
    pendingPlayerId: pick.pendingSelectionId,
  };
  const closeCard = () => {
    pick.disarm();
    onInspectedPlayerIdChange(null);
    setComparisonOpen(false);
  };
  const drawerProps = {
    visibleCategories: categories,
    categoryDirections,
    puntedCategories: list.punted,
    initialStatBasis: list.statBasis,
    referenceYear: referenceYear ?? filters.statSeasons?.[0] ?? null,
    canManageShortlist,
    canManageQueue,
    pick: closeOnConfirm(rowPick, closeCard),
    onToggleWatchlist: actions.onToggleWatchlist,
    onToggleQueue: actions.onToggleQueue,
  };
  const action = isYourTurn
    ? { draft: rowPick }
    : canManageQueue
      ? 'queue'
      : canManageShortlist
        ? 'watch'
        : 'compare';

  return (
    <div className={listHidden ? undefined : 'border border-border bg-card text-card-foreground'}>
      <div hidden={listHidden}>
        <div className="space-y-3 border-b border-border p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <label htmlFor={searchId} className={fieldLabelStyles}>
              Search players
              <SearchField
                id={searchId}
                value={filters.searchQuery}
                onChange={(event) => filters.onSearchChange(event.target.value)}
                placeholder="Player or club"
                className="pr-1"
              />
            </label>
            <PhoneFiltersButton
              open={filtersOpen}
              count={list.setCount}
              panelId={filtersId}
              disabled={Boolean(preview)}
              onToggle={() => setFiltersOpen((open) => !open)}
            />
          </div>
          {filtersOpen ? (
            <ResearchPhoneFilters
              id={filtersId}
              list={list}
              filters={filters}
              categories={categories}
              referenceYear={referenceYear}
              canManageShortlist={canManageShortlist}
              canManageQueue={canManageQueue}
            />
          ) : null}
          <div className="-my-2 flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Showing {list.rows.length} of {list.matchCount}{' '}
              {list.matchCount === 1 ? 'player' : 'players'}
              {list.season
                ? `, ${list.season} ${list.statBasis === 'totals' ? 'season totals' : 'per game'}`
                : ''}
            </p>
            <StatlyZInfoPopover className="-mr-3" />
          </div>
        </div>

        {list.rows.length > 0 ? (
          <>
            <ul aria-label="Players">
              {list.rows.map((player) => (
                <ResearchPhoneRow
                  key={player.id}
                  player={player}
                  categories={categories}
                  punted={list.punted}
                  statBasis={list.statBasis}
                  sortBy={filters.sortBy}
                  action={action}
                  isQueued={list.queuedIds.has(player.id)}
                  isWatched={list.watchedIds.has(player.id)}
                  isCompared={comparedPlayerIds.includes(player.id)}
                  actionPending={
                    Boolean(preview) || (action === 'watch' && pendingWatchlistIds.has(player.id))
                  }
                  onInspect={onInspectedPlayerIdChange}
                  onToggleQueue={actions.onToggleQueue}
                  onToggleWatchlist={actions.onToggleWatchlist}
                />
              ))}
            </ul>
            <div className="space-y-3 p-3">
              {list.nextRows > 0 ? (
                <button
                  type="button"
                  onClick={list.showMore}
                  disabled={Boolean(preview)}
                  className={buttonStyles({ className: 'w-full' })}
                >
                  Show {list.nextRows} more {list.nextRows === 1 ? 'player' : 'players'}
                </button>
              ) : null}
              <CategoryLegend categories={categories}>
                <LegendItem short="GP">Games played</LegendItem>
                <LegendItem short="YoY">Year on year</LegendItem>
                <LegendItem short="VORP">Value over a replacement player</LegendItem>
                <LegendItem short="TOG">Time on ground</LegendItem>
                <LegendItem short="ADP">Average draft position</LegendItem>
              </CategoryLegend>
            </div>
          </>
        ) : (
          <PlayerGridEmptyState
            hasActiveFilters={list.setCount > 0 || filters.searchQuery.trim() !== ''}
            onClearFilters={list.reset}
            emptyStateMessage={emptyStateMessage}
            className="min-h-0 border-0"
          />
        )}
      </div>

      <PlayerComparisonBar
        players={compared}
        onOpenComparison={() => setComparisonOpen(true)}
        onRemovePlayer={toggleCompare}
        onClearAll={clearCompared}
      />
      <PlayerResearchDrawer
        {...drawerProps}
        player={inspected}
        onClose={closeCard}
        isWatched={list.watchedIds.has(inspected?.id ?? '')}
        isQueued={list.queuedIds.has(inspected?.id ?? '')}
        isWatchlistPending={pendingWatchlistIds.has(inspected?.id ?? '')}
        watchlistNote={inspected ? selection.notesByPlayerId?.get(inspected.id) : undefined}
        onSaveWatchlistNote={props.actions.onSaveWatchlistNote}
        isCompared={comparedPlayerIds.includes(inspected?.id ?? '')}
        isCompareFull={compared.length >= MAX_COMPARISON_PLAYERS}
        comparedCount={compared.length}
        onToggleCompare={toggleCompare}
        onOpenComparison={() => setComparisonOpen(true)}
      />
      <PlayerComparisonDrawer
        {...drawerProps}
        isOpen={comparisonOpen}
        players={compared}
        onClose={closeCard}
        onRemovePlayer={toggleCompare}
        onClearAll={clearCompared}
        onInspectPlayer={onInspectedPlayerIdChange}
        activeSeason={list.season}
        vorpConfig={vorpConfig}
        vorpBaselinePlayers={allPlayers}
        watchedIds={list.watchedIds}
        queuedIds={list.queuedIds}
        pendingWatchlistIds={pendingWatchlistIds}
      />
    </div>
  );
}
