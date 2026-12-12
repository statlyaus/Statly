'use client';

import { useEffect, useState } from 'react';

import type { useDraft } from '@/contexts/DraftContext';
import { isDraftBoardStale, PERSISTED_PICK_BACKFILL_INTERVAL_MS } from '@/lib/draftBoardFreshness';

/**
 * Whether the room may be showing an out-of-date board. Without the live socket it schedules one
 * timer for the exact staleness threshold instead of re-rendering the room every second.
 */
export function useDraftBoardStaleness(connection: ReturnType<typeof useDraft>['connection']) {
  const socketConnected = connection.status === 'connected';
  const lastPersistedSyncAt = connection.lastPersistedSyncAt;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (socketConnected) return;
    const now = Date.now();
    setNowMs(now);
    if (lastPersistedSyncAt === undefined) return;
    const staleAt = lastPersistedSyncAt + 2 * PERSISTED_PICK_BACKFILL_INTERVAL_MS + 1;
    const delayMs = staleAt - now;
    if (delayMs <= 0) return;
    const timeoutId = window.setTimeout(() => setNowMs(Date.now()), delayMs);
    return () => window.clearTimeout(timeoutId);
  }, [socketConnected, lastPersistedSyncAt]);
  const isBoardStale = isDraftBoardStale(connection, nowMs, PERSISTED_PICK_BACKFILL_INTERVAL_MS);

  return isBoardStale;
}
