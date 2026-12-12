import { useEffect, useMemo, useState } from 'react';

import type { DraftPlayer } from '@/types/draft';

import { getWatchlistOrder, type WatchlistItem, type WatchlistRow } from './watchlistModel';

/** The watchlist's rows, filters and armed pick, from the room's players and watchlist items. */
export function useDraftWatchlist({
  players,
  draftedPlayerIds,
  watchlistItems,
  queuedPlayerIds,
  pendingWatchlistPlayerIds,
  canDraft,
}: {
  players: DraftPlayer[];
  draftedPlayerIds: string[];
  watchlistItems: WatchlistItem[];
  queuedPlayerIds: string[];
  pendingWatchlistPlayerIds: string[];
  canDraft: boolean;
}) {
  const [showAvailableOnly, setShowAvailableOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [armedPlayerId, setArmedPlayerId] = useState<string | null>(null);

  // An armed pick never outlives the clock.
  useEffect(() => {
    if (!canDraft) setArmedPlayerId(null);
  }, [canDraft]);

  const draftedIds = useMemo(
    () => new Set(draftedPlayerIds.map((id) => String(id))),
    [draftedPlayerIds]
  );
  const queuedIds = useMemo(
    () => new Set(queuedPlayerIds.map((id) => String(id))),
    [queuedPlayerIds]
  );
  const pendingWatchlistIds = useMemo(
    () => new Set(pendingWatchlistPlayerIds.map((id) => String(id))),
    [pendingWatchlistPlayerIds]
  );
  const playerById = useMemo(
    () => new Map(players.map((player) => [String(player.id), player])),
    [players]
  );

  const rows = useMemo<WatchlistRow[]>(() => {
    const watchlistRows: WatchlistRow[] = [];

    watchlistItems.forEach((item, index) => {
      const playerId = String(item.playerId);
      const draftablePlayer = playerById.get(playerId) ?? null;
      const fallbackPlayer = item.player;

      if (!draftablePlayer && !fallbackPlayer) return;

      const player: WatchlistRow['player'] = draftablePlayer ?? {
        id: fallbackPlayer?.id ?? playerId,
        name: fallbackPlayer?.name ?? 'Unknown player',
        position: fallbackPlayer?.position ?? 'NA',
        club: fallbackPlayer?.club ?? 'Unknown club',
        isAvailable: false,
      };
      const isDrafted = draftedIds.has(String(player.id)) || Boolean(draftablePlayer?.draftedBy);
      const isUnavailable = !isDrafted && draftablePlayer?.isAvailable === false;

      watchlistRows.push({
        item,
        player,
        draftablePlayer,
        order: getWatchlistOrder(item, index),
        isDrafted,
        isUnavailable,
        isQueued: queuedIds.has(String(player.id)),
      });
    });

    return watchlistRows.sort(
      (a, b) => a.order - b.order || a.player.name.localeCompare(b.player.name)
    );
  }, [draftedIds, playerById, queuedIds, watchlistItems]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return rows.filter((row) => {
      if (showAvailableOnly && (row.isDrafted || row.isUnavailable)) return false;
      if (!query) return true;

      return (
        row.player.name.toLowerCase().includes(query) ||
        row.player.position.toLowerCase().includes(query) ||
        row.player.club.toLowerCase().includes(query)
      );
    });
  }, [rows, searchQuery, showAvailableOnly]);

  const availableCount = rows.filter((row) => !row.isDrafted && !row.isUnavailable).length;
  const draftedCount = rows.filter((row) => row.isDrafted).length;
  const unavailableCount = rows.filter((row) => row.isUnavailable).length;
  const emptyTitle = rows.length === 0 ? 'No players in watchlist' : 'No matching players';
  const emptyDetail =
    rows.length === 0
      ? 'Use the player market to add players you want to monitor.'
      : 'Adjust the watchlist search or availability filter.';

  return {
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
  };
}
