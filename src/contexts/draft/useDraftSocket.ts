'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { useSocket } from '@/contexts/SocketContext';
import {
  DraftRealtimeV2Client,
  type DraftRealtimeV2ClientCommit,
} from '@/services/realtime/draftRealtimeV2Client';
import type { ConnectionStatus, DraftDelta, DraftSnapshot } from './draftTypes';

/** The server's word that this user's league membership ended, sent once the removal committed. */
export type DraftMembershipRemoved = { leagueId: string; draftId: string };

function readMembershipRemoved(value: unknown): DraftMembershipRemoved | null {
  if (!value || typeof value !== 'object') return null;
  const { leagueId, draftId } = value as { leagueId?: unknown; draftId?: unknown };
  return typeof leagueId === 'string' && typeof draftId === 'string' ? { leagueId, draftId } : null;
}

/* ----------------------- Socket join + backfill (hook) ---------------------- */
/**
 * Minimal, resilient socket wiring (join, backfill, deltas). `rejoin` asks for a fresh baseline on
 * the live connection, for a socket that reports connected but has stopped delivering.
 */
export function useDraftSocket(opts: {
  socket: ReturnType<typeof useSocket>;
  draftId: string;
  onSnapshot: (snap: DraftSnapshot) => void;
  onDelta: (delta: DraftDelta) => void;
  onV2Commit: (commit: DraftRealtimeV2ClientCommit) => void;
  setStatus: (s: ConnectionStatus) => void;
  onReconnect: () => void;
  /** Called once when the user is removed from this draft's league; the hook stops rejoining. */
  onMembershipRemoved?: (event: DraftMembershipRemoved) => void;
}): { rejoin: () => void } {
  const {
    socket,
    draftId,
    onSnapshot,
    onDelta,
    onV2Commit,
    setStatus,
    onReconnect,
    onMembershipRemoved,
  } = opts;
  const onMembershipRemovedRef = useRef(onMembershipRemoved);
  const joinedDraftIdRef = useRef<string | null>(null);
  const onReconnectRef = useRef(onReconnect);
  const onV2CommitRef = useRef(onV2Commit);
  const rejoinRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    onV2CommitRef.current = onV2Commit;
  }, [onV2Commit]);

  useEffect(() => {
    onMembershipRemovedRef.current = onMembershipRemoved;
  }, [onMembershipRemoved]);

  useEffect(() => {
    if (!socket) return;

    let disposed = false;
    // The server already took the socket out of the room; joining again would only be refused.
    let removed = false;
    let v1Owned = false;
    let refreshPrivateStateAfterBaseline = false;
    let joinTimeout: ReturnType<typeof setTimeout> | null = null;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let requestV2Join = () => undefined;

    const clearJoinTimeout = () => {
      if (!joinTimeout) return;
      clearTimeout(joinTimeout);
      joinTimeout = null;
    };
    const scheduleRetry = () => {
      if (retryTimeout || disposed) return;
      retryTimeout = setTimeout(() => {
        retryTimeout = null;
        if (!disposed && !removed && socket.connected) requestV2Join();
      }, 500);
    };
    const v2Client = new DraftRealtimeV2Client({
      onCommit: (commit) => onV2CommitRef.current(commit),
      onResyncRequired: () => {
        setStatus('reconnecting');
        scheduleRetry();
      },
    });

    const joinV1 = () => {
      v1Owned = true;
      socket.emit('draft:join', { draftId, realtimeProtocols: [1] });
    };
    const fallbackToV1 = (generation: number) => {
      const abandoned = v2Client.abandon(generation);
      if (!abandoned) return;
      socket.emit('draft:leave:v2', abandoned);
      joinV1();
    };

    requestV2Join = () => {
      if (removed) return;
      clearJoinTimeout();
      if (retryTimeout) {
        clearTimeout(retryTimeout);
        retryTimeout = null;
      }
      const isReconnect = joinedDraftIdRef.current === draftId;
      joinedDraftIdRef.current = draftId;
      refreshPrivateStateAfterBaseline ||= isReconnect;
      setStatus(isReconnect ? 'reconnecting' : 'disconnected');
      if (v1Owned) {
        joinV1();
        return;
      }
      const generation = v2Client.begin(draftId);
      v2Client.markJoinSent(generation);

      joinTimeout = setTimeout(() => {
        joinTimeout = null;
        if (disposed || generation !== v2Client.getGeneration()) return;
        if (!v2Client.isV2Owned()) {
          fallbackToV1(generation);
          return;
        }
        scheduleRetry();
      }, 1500);

      socket.emit('draft:join:v2', { draftId, generation }, (acknowledgement: unknown) => {
        if (disposed) return;
        const outcome = v2Client.acceptJoinAcknowledgement(acknowledgement, generation);
        if (outcome.status !== 'stale' && generation === v2Client.getGeneration()) {
          clearJoinTimeout();
        }
        if (outcome.status === 'ready') {
          setStatus('connected');
          if (refreshPrivateStateAfterBaseline) {
            refreshPrivateStateAfterBaseline = false;
            onReconnectRef.current();
          }
          return;
        }
        if (outcome.status === 'fallback') {
          fallbackToV1(generation);
          return;
        }
        if (outcome.status === 'resync') {
          setStatus('reconnecting');
          scheduleRetry();
          return;
        }
        if (outcome.status === 'failed') {
          setStatus(outcome.acknowledgement.retryable ? 'reconnecting' : 'disconnected');
          if (outcome.acknowledgement.retryable) scheduleRetry();
        }
      });
    };

    // A v1 fallback lasts for one connection. A join that was only slow (a cold start or a busy
    // database) must not keep the tab on the v1 timestamp protocol, so each new connection asks
    // for v2 again; a server that answers with a fallback simply grants v1 again.
    const onConnect = () => {
      v1Owned = false;
      requestV2Join();
    };
    const onDisconnect = () => setStatus('disconnected');
    const onReconnecting = () => setStatus('reconnecting');

    const handleV2Event = (value: unknown) => v2Client.receive(value);
    const handleSnapshot = (snap: DraftSnapshot) => {
      if (!v1Owned) return;
      onSnapshot(snap);
      setStatus('connected');
      if (refreshPrivateStateAfterBaseline) {
        refreshPrivateStateAfterBaseline = false;
        onReconnectRef.current();
      }
    };
    const handleDelta = (delta: DraftDelta) => {
      if (v1Owned) onDelta(delta);
    };
    const handleBackfill = (deltas: DraftDelta[] = []) => {
      if (!v1Owned) return;
      for (const delta of deltas) onDelta(delta);
    };
    const leaveRoom = () => {
      try {
        if (v2Client.getPhase() !== 'idle') {
          socket.emit('draft:leave:v2', {
            draftId,
            generation: v2Client.getGeneration(),
          });
        } else {
          socket.emit('draft:leave', { draftId });
        }
      } catch {
        /* noop */
      }
    };
    const handleMembershipRemoved = (value: unknown) => {
      const event = readMembershipRemoved(value);
      if (!event || event.draftId !== draftId || removed) return;
      removed = true;
      clearJoinTimeout();
      if (retryTimeout) {
        clearTimeout(retryTimeout);
        retryTimeout = null;
      }
      // Clears this socket's server-side draft subscription and room-store seat.
      leaveRoom();
      setStatus('disconnected');
      onMembershipRemovedRef.current?.(event);
    };
    const handleVisibilityChange = () => {
      if (removed || document.visibilityState !== 'visible') return;
      setStatus('reconnecting');
      if (socket.connected) requestV2Join();
    };

    rejoinRef.current = () => {
      if (!disposed && !removed && socket.connected) requestV2Join();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.io?.on?.('reconnect_attempt', onReconnecting);

    // Register the live v2 listener before requesting a baseline so racing events are buffered.
    socket.on('draft:event:v2', handleV2Event);
    socket.on('draft:snapshot', handleSnapshot);
    socket.on('draft:delta', handleDelta);
    socket.on('draft:backfill', handleBackfill);
    socket.on('league:membership-removed', handleMembershipRemoved);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (socket.connected) requestV2Join();

    return () => {
      disposed = true;
      rejoinRef.current = null;
      clearJoinTimeout();
      if (retryTimeout) clearTimeout(retryTimeout);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.io?.off?.('reconnect_attempt', onReconnecting);

      socket.off('draft:event:v2', handleV2Event);
      socket.off('draft:snapshot', handleSnapshot);
      socket.off('draft:delta', handleDelta);
      socket.off('draft:backfill', handleBackfill);
      socket.off('league:membership-removed', handleMembershipRemoved);
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      if (!removed) leaveRoom();
    };
  }, [socket, draftId, onSnapshot, onDelta, setStatus]);

  const rejoin = useCallback(() => rejoinRef.current?.(), []);
  return { rejoin };
}
