'use client';

import { useMemo, useRef } from 'react';
import { Bookmark, Search } from 'lucide-react';

import { alertStyles } from '@/components/ui/controlStyles';
import { SearchClearButton } from '@/components/ui/SearchClearButton';
import { computeByeStackWarningsForPlayers } from '@/lib/players/positionalVorp';

import type { DraftPlayer } from '@/types/draft';
import { cn } from '@/lib/utils';

import { MAX_COMPARISON_PLAYERS } from './playerComparisonModel';
import { useDraftWatchlist } from './useDraftWatchlist';
import type { WatchlistItem } from './watchlistModel';
import { anyPlayerFits } from './usePlayerPickSelection';
import { WatchlistPlayerRow } from './WatchlistPlayerRow';

interface WatchlistProps {
  players: DraftPlayer[];
  draftedPlayerIds: string[];
  onDraftPlayer: (player: DraftPlayer) => void | Promise<void>;
  canDraft: boolean;
  hasSpot?: (player: DraftPlayer) => boolean;
  className?: string;
  watchlistItems: WatchlistItem[];
  onAddToQueue?: (player: DraftPlayer) => void | Promise<void>;
  queuedPlayerIds?: string[];
  pendingWatchlistPlayerIds?: string[];
  onRemoveFromWatchlist: (playerId: string) => void | Promise<void>;
  isLoading?: boolean;
  isQueueMutationPending?: boolean;
  onInspectPlayer?: (playerId: string) => void;
  comparedPlayerIds?: readonly string[];
  onToggleCompare?: (playerId: string) => void;
}

export default function DraftWatchlist({
  players,
  draftedPlayerIds,
  onDraftPlayer,
  canDraft,
  hasSpot = anyPlayerFits,
  className,
  watchlistItems,
  onAddToQueue,
  queuedPlayerIds = [],
  pendingWatchlistPlayerIds = [],
  onRemoveFromWatchlist,
  isLoading = false,
  isQueueMutationPending = false,
  onInspectPlayer,
  comparedPlayerIds = [],
  onToggleCompare,
}: WatchlistProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const isCompareFull = comparedPlayerIds.length >= MAX_COMPARISON_PLAYERS;
  const {
    showAvailableOnly,
    setShowAvailableOnly,
    searchQuery,
    setSearchQuery,
    armedPlayerId,
    setArmedPlayerId,
    pendingWatchlistIds,
    rows,
    filteredRows,
    availableCount,
    draftedCount,
    unavailableCount,
    emptyTitle,
    emptyDetail,
  } = useDraftWatchlist({
    players,
    draftedPlayerIds,
    watchlistItems,
    queuedPlayerIds,
    pendingWatchlistPlayerIds,
    canDraft,
  });

  const byeStackWarnings = useMemo(() => {
    const activePlayers = rows
      .filter((row) => !row.isDrafted && !row.isUnavailable && Boolean(row.draftablePlayer))
      .map((row) => row.draftablePlayer!);
    return computeByeStackWarningsForPlayers(activePlayers);
  }, [rows]);

  return (
    <section
      className={cn('flex min-h-0 flex-1 flex-col gap-3 max-md:gap-0', className)}
      aria-label="Watchlist"
    >
      <div className="border border-border bg-background p-3 max-md:border-0 max-md:bg-transparent">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Bookmark className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Watchlist
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {rows.length === 0 ? 'Track draft targets.' : `${rows.length} watched players`}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap justify-end gap-1 text-[0.6875rem] font-semibold">
            <span
              className={cn(
                ' border px-1.5 py-0.5',
                'border-success/40 bg-success-soft text-foreground'
              )}
            >
              {availableCount} available
            </span>
            <span className="border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-destructive-text">
              {draftedCount} drafted
            </span>
            {unavailableCount > 0 && (
              <span className="border border-warning/50 bg-warning/20 px-1.5 py-0.5 text-foreground">
                {unavailableCount} unavailable
              </span>
            )}
          </div>
        </div>

        <div className="mt-3 grid gap-2">
          <label className="relative block">
            <span className="sr-only">Search watchlist</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search watchlist..."
              className={`h-10 max-md:h-11 max-md:text-base w-full rounded-cut border border-input bg-field py-2 pl-9 ${searchQuery ? 'pr-11' : 'pr-3'} text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring [&::-webkit-search-cancel-button]:appearance-none`}
            />
            {searchQuery ? (
              <SearchClearButton
                onClear={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
              />
            ) : null}
          </label>

          <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
            <input
              type="checkbox"
              checked={showAvailableOnly}
              onChange={(event) => setShowAvailableOnly(event.target.checked)}
              className="h-4 w-4 rounded border-border bg-background text-primary focus:ring-ring"
            />
            Available only
          </label>
        </div>

        {byeStackWarnings.length > 0 ? (
          <div
            role="status"
            className={cn(alertStyles({ tone: 'info' }), 'mt-3 space-y-1 p-2.5 text-xs')}
          >
            {byeStackWarnings.map((warning) => (
              <p key={warning.round}>
                <span className="font-semibold">
                  Bye stack: {warning.count} watched targets share the R{warning.round} bye
                </span>{' '}
                ({warning.playerNames.slice(0, 4).join(', ')}
                {warning.playerNames.length > 4 ? ` +${warning.playerNames.length - 4}` : ''}).
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {filteredRows.length === 0 ? (
        <div className="flex min-h-52 flex-1 flex-col items-center justify-center border border-dashed border-border bg-muted/30 px-4 py-8 text-center max-md:m-3 max-md:mt-0">
          <Bookmark className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-foreground">{emptyTitle}</p>
          <p className="mt-1 max-w-52 text-xs leading-5 text-muted-foreground">{emptyDetail}</p>
        </div>
      ) : (
        <ol
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1 max-md:overflow-visible max-md:p-3 max-md:pt-0"
          aria-label="Watchlisted players"
        >
          {filteredRows.map((row) => {
            return (
              <WatchlistPlayerRow
                key={`${row.item.playerId}:${row.order}`}
                row={row}
                canDraft={canDraft}
                hasSpot={hasSpot}
                isLoading={isLoading}
                isQueueMutationPending={isQueueMutationPending}
                pendingWatchlistIds={pendingWatchlistIds}
                armedPlayerId={armedPlayerId}
                onArm={setArmedPlayerId}
                onAddToQueue={onAddToQueue}
                onDraftPlayer={onDraftPlayer}
                onRemoveFromWatchlist={onRemoveFromWatchlist}
                onInspectPlayer={onInspectPlayer}
                isCompared={
                  row.draftablePlayer ? comparedPlayerIds.includes(row.draftablePlayer.id) : false
                }
                isCompareFull={isCompareFull}
                onToggleCompare={onToggleCompare}
              />
            );
          })}
        </ol>
      )}
    </section>
  );
}
