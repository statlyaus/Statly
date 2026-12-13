'use client';

import { useEffect, useRef, useState } from 'react';

import { subscribeLeagueSocialRoom } from '@/components/league/social/leagueSocialRoom';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { isSignInExpired } from '@/lib/signInExpiry';
import { useSocket } from '@/providers/SocketProvider';

// Catch-up cadence while no live room is delivering events (no socket, a disconnected socket, or a
// join the server never answers). One small revision request per tick; the snapshot reloads only
// when the revision changed.
export const TRADE_CATCH_UP_INTERVAL_MS = 10_000;

interface TradeCentreLiveRefreshOptions {
  leagueId: string;
  currentUserId?: string;
  /** The revision the rendered snapshot was built at; null when there is no snapshot. */
  revision: string | null;
  /** Reloads the server-rendered snapshot. */
  onChange: () => void;
}

/**
 * Keeps the Trade Centre current. With a live league room it refreshes on each `trade:update` and
 * after a reconnect; without one it polls the viewer's trade revision. Mirrors useLeagueSocial.
 */
export function useTradeCentreLiveRefresh({
  leagueId,
  currentUserId,
  revision,
  onChange,
}: TradeCentreLiveRefreshOptions): { live: boolean } {
  const socket = useSocket();
  const [live, setLive] = useState(false);
  const onChangeRef = useRef(onChange);
  const revisionRef = useRef(revision);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    revisionRef.current = revision;
  }, [revision]);

  useEffect(() => {
    if (!socket) return;

    const handleTradeUpdate = (envelope: { leagueId?: unknown } | undefined) => {
      if (envelope?.leagueId === leagueId) onChangeRef.current();
    };
    // Events may have been missed while disconnected.
    const handleConnect = () => onChangeRef.current();

    socket.on('trade:update', handleTradeUpdate);
    socket.on('connect', handleConnect);
    // The league members' room is shared with league chat and the unread badge; the shared
    // subscription leaves it only when the last of them is gone, so closing chat cannot silence
    // trade updates here.
    const leaveRoom = subscribeLeagueSocialRoom(socket, leagueId, (status) =>
      setLive(status === 'live')
    );

    return () => {
      socket.off('trade:update', handleTradeUpdate);
      socket.off('connect', handleConnect);
      leaveRoom();
      setLive(false);
    };
  }, [socket, leagueId]);

  useEffect(() => {
    if (live) return;

    let inFlight = false;
    const path = `/api/leagues/${encodeURIComponent(leagueId)}/trades/revision`;
    const checkRevision = () => {
      // An expired sign-in raises the app-wide prompt; polling resumes once it is restored.
      if (inFlight || document.visibilityState !== 'visible' || isSignInExpired()) return;
      inFlight = true;
      void (async () => {
        try {
          const response = await authenticatedFetch(path, { cache: 'no-store' }, currentUserId);
          if (!response.ok) return;
          const body = (await response.json()) as { revision?: unknown };
          if (typeof body.revision !== 'string' || body.revision === revisionRef.current) return;
          // Remember it now so the next tick does not refresh again before the new snapshot lands.
          revisionRef.current = body.revision;
          onChangeRef.current();
        } catch {
          // The next tick retries; a transient failure must not disturb what is on screen.
        } finally {
          inFlight = false;
        }
      })();
    };
    const intervalId = window.setInterval(checkRevision, TRADE_CATCH_UP_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkRevision();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [live, leagueId, currentUserId]);

  return { live };
}
