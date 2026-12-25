'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useSocket } from '@/contexts/SocketContext';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { LeagueSocialSummary, SocialRealtimeEnvelope } from '@/types/social';

import { followLeagueSocialSeason, subscribeLeagueSocialRoom } from './leagueSocialRoom';

export type ConnectionNotice = 'hidden' | 'offline' | 'reconnecting';
export type UnreadCounts = { chat: number; board: number; activity: number };

const leagueNameCache = new Map<string, string>();
const EMPTY_UNREAD: UnreadCounts = { chat: 0, board: 0, activity: 0 };
/** Badge refresh cadence while no live room is delivering events. */
export const UNREAD_POLL_INTERVAL_MS = 30_000;

function isLeagueEvent(value: unknown, leagueId: string): boolean {
  if (!value || typeof value !== 'object' || !('leagueId' in value)) return false;
  return (value as Pick<SocialRealtimeEnvelope, 'leagueId'>).leagueId === leagueId;
}

export function useSocialWidgetUnread({
  leagueId,
  leagueName,
  currentUserId,
}: {
  leagueId: string | null;
  leagueName: string | undefined;
  currentUserId: string;
}) {
  const socket = useSocket();
  const socketRef = useRef(socket);
  socketRef.current = socket;
  const [unreadState, setUnreadState] = useState<{
    leagueId: string | null;
    counts: UnreadCounts;
  }>({ leagueId: null, counts: EMPTY_UNREAD });
  const [resolvedLeagueName, setResolvedLeagueName] = useState<string | undefined>(leagueName);
  const [offline, setOffline] = useState(false);
  /** The last request got no answer, or a server error: messages cannot load right now. */
  const [unreachable, setUnreachable] = useState(false);
  const [badgeLive, setBadgeLive] = useState(false);
  /** The league the server last refused this user: they left it, were removed, or it is gone. */
  const [refusedLeagueId, setRefusedLeagueId] = useState<string | null>(null);
  const unreadRequestRef = useRef<AbortController | null>(null);

  const unread = unreadState.leagueId === leagueId ? unreadState.counts : EMPTY_UNREAD;
  // Posts and Activity have their own league menu items and badges; the chat button counts chat.
  const totalUnread = unread.chat;
  const displayLeagueName = leagueName ?? resolvedLeagueName;

  const refreshUnread = useCallback(async () => {
    unreadRequestRef.current?.abort();
    if (!leagueId) {
      unreadRequestRef.current = null;
      setUnreadState({ leagueId: null, counts: EMPTY_UNREAD });
      return;
    }

    const requestedLeagueId = leagueId;
    const controller = new AbortController();
    unreadRequestRef.current = controller;
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(requestedLeagueId)}/social/summary`,
        { cache: 'no-store', signal: controller.signal },
        currentUserId
      );
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: LeagueSocialSummary;
      } | null;
      if (controller.signal.aborted || unreadRequestRef.current !== controller) return;
      setUnreachable(response.status >= 500);
      if (response.status === 403 || response.status === 404) {
        setRefusedLeagueId(requestedLeagueId);
        return;
      }
      if (!response.ok || payload?.success !== true || !payload.data) return;
      setRefusedLeagueId(null);
      if (socketRef.current) {
        followLeagueSocialSeason(socketRef.current, requestedLeagueId, payload.data.seasonId);
      }
      setUnreadState({
        leagueId: requestedLeagueId,
        counts: {
          // The chat button counts league chat plus the coach's DMs and groups.
          chat: (payload.data.unread.chat ?? 0) + (payload.data.unread.conversations ?? 0),
          board: payload.data.unread.board ?? 0,
          activity: payload.data.unread.activity ?? 0,
        },
      });
      window.dispatchEvent(
        new CustomEvent('statly:social-read', { detail: { leagueId: requestedLeagueId } })
      );
    } catch {
      // The social shell owns retry UI. A badge refresh failure only changes the connection notice.
      if (!controller.signal.aborted) setUnreachable(true);
    } finally {
      if (unreadRequestRef.current === controller) unreadRequestRef.current = null;
    }
  }, [currentUserId, leagueId]);

  useEffect(() => {
    setUnreachable(false);
    void refreshUnread();
    return () => unreadRequestRef.current?.abort();
  }, [refreshUnread]);

  useEffect(() => {
    if (!leagueId) {
      setResolvedLeagueName(undefined);
      return;
    }
    if (leagueName) {
      leagueNameCache.set(leagueId, leagueName);
      setResolvedLeagueName(leagueName);
      return;
    }

    const cachedName = leagueNameCache.get(leagueId);
    if (cachedName) {
      setResolvedLeagueName(cachedName);
      return;
    }

    let cancelled = false;
    setResolvedLeagueName(undefined);
    void authenticatedFetch(
      `/api/leagues/${encodeURIComponent(leagueId)}`,
      { cache: 'no-store' },
      currentUserId
    )
      .then(async (response) => {
        if (!response.ok) return;
        const payload = (await response.json().catch(() => null)) as {
          name?: string;
          league?: { name?: string };
          data?: { name?: string; league?: { name?: string } };
        } | null;
        const name =
          payload?.data?.league?.name ??
          payload?.data?.name ??
          payload?.league?.name ??
          payload?.name;
        if (!cancelled && name) {
          leagueNameCache.set(leagueId, name);
          setResolvedLeagueName(name);
        }
      })
      .catch(() => {
        // Keep the generic accessible label if league metadata is temporarily unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [currentUserId, leagueId, leagueName]);

  useEffect(() => {
    if (!socket || !leagueId) return;
    const refreshForLeague = (event: unknown) => {
      if (isLeagueEvent(event, leagueId)) void refreshUnread();
    };
    const events = [
      'social:message',
      'social:activity',
      'social:post',
      'social:reply',
      'social:moderation',
      'social:read-state',
    ] as const;
    events.forEach((event) => socket.on(event, refreshForLeague));
    // The badge joins the league room itself (shared with chat and the Trade Centre), so it is
    // live before chat has ever been opened. Each `live` follows a join or a reconnect.
    // Losing a live room asks again too, so an old failure never shows as a current one.
    let wasLive = false;
    const leaveRoom = subscribeLeagueSocialRoom(socket, leagueId, (status) => {
      const live = status === 'live';
      setBadgeLive(live);
      if (live || wasLive) {
        setUnreachable(false);
        void refreshUnread();
      }
      wasLive = live;
    });
    return () => {
      events.forEach((event) => socket.off(event, refreshForLeague));
      leaveRoom();
      setBadgeLive(false);
    };
  }, [leagueId, refreshUnread, socket]);

  useEffect(() => {
    // Without a live room (no Socket.IO process, or a dropped connection) the badge polls.
    if (!leagueId || badgeLive) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshUnread();
    }, UNREAD_POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refreshUnread();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [badgeLive, leagueId, refreshUnread]);

  useEffect(() => {
    const markOffline = () => setOffline(true);
    const markOnline = () => {
      setOffline(false);
      void refreshUnread();
    };
    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    if (!navigator.onLine) markOffline();
    return () => {
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
    };
  }, [refreshUnread]);

  // Chat sends over HTTP and polls while the live room is down, so losing only the live room is not
  // a fault the coach would notice. Say so only when requests themselves are failing.
  const connectionNotice: ConnectionNotice = offline
    ? 'offline'
    : unreachable && !badgeLive
      ? 'reconnecting'
      : 'hidden';

  return {
    hasAccess: !leagueId || refusedLeagueId !== leagueId,
    totalUnread,
    displayLeagueName,
    connectionNotice,
    refreshUnread,
  };
}
