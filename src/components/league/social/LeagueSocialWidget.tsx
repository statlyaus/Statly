'use client';

import { MessageCircle, WifiOff, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useSearchParams } from 'next/navigation';

import { buttonStyles } from '@/components/ui/controlStyles';
import { useSocket } from '@/contexts/SocketContext';
import { useFocusTrap } from '@/hooks/useAccessibility';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import type { LeagueSocialSummary, SocialMessage, SocialRealtimeEnvelope } from '@/types/social';

import { subscribeLeagueSocialRoom } from './leagueSocialRoom';
import { activityDiscussionContext, useLeagueSocialWidget } from './LeagueSocialWidgetProvider';

type ConnectionNotice = 'hidden' | 'offline' | 'reconnecting';
type UnreadCounts = { chat: number; board: number; activity: number };

const leagueNameCache = new Map<string, string>();
const EMPTY_UNREAD: UnreadCounts = { chat: 0, board: 0, activity: 0 };
/** Badge refresh cadence while no live room is delivering events. */
export const UNREAD_POLL_INTERVAL_MS = 30_000;

function LeagueSocialShellLoading(): React.JSX.Element {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full min-h-0 flex-1 items-center justify-center gap-2 bg-muted px-4 text-sm text-muted-foreground"
    >
      <MessageCircle
        className="size-5 animate-pulse motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span>Loading league chat…</span>
    </div>
  );
}

const LeagueSocialShell = dynamic(() => import('./LeagueSocialShell'), {
  ssr: false,
  loading: LeagueSocialShellLoading,
});

export function getDraftIdFromPathname(pathname: string | null): string | null {
  const match = pathname?.match(/^\/drafts\/([^/]+)\/?$/);
  if (!match || ['create', 'history', 'settings'].includes(match[1])) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function isLeagueEvent(value: unknown, leagueId: string): boolean {
  if (!value || typeof value !== 'object' || !('leagueId' in value)) return false;
  return (value as Pick<SocialRealtimeEnvelope, 'leagueId'>).leagueId === leagueId;
}

/** Up to two initials for the league crest in the pop-up header. */
function leagueInitials(name: string | undefined): string {
  return (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

function formatUnread(unread: number): string {
  return unread > 99 ? '99+' : String(unread);
}

export default function LeagueSocialWidget({
  currentUserId,
}: {
  currentUserId: string;
}): React.JSX.Element | null {
  const pathname = usePathname();
  const socket = useSocket();
  const {
    leagueId,
    leagueName,
    mode,
    hasOpened,
    composerContext,
    open,
    minimize,
    clearComposerContext,
  } = useLeagueSocialWidget();
  const [unreadState, setUnreadState] = useState<{
    leagueId: string | null;
    counts: UnreadCounts;
  }>({ leagueId: null, counts: EMPTY_UNREAD });
  const [resolvedLeagueName, setResolvedLeagueName] = useState<string | undefined>(leagueName);
  const [connectionNotice, setConnectionNotice] = useState<ConnectionNotice>('hidden');
  const [badgeLive, setBadgeLive] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const unreadRequestRef = useRef<AbortController | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const minimizeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastPanelFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const unread = unreadState.leagueId === leagueId ? unreadState.counts : EMPTY_UNREAD;
  // Posts and Activity have their own league menu items and badges; the chat button counts chat.
  const totalUnread = unread.chat;
  const displayLeagueName = leagueName ?? resolvedLeagueName;
  const isOpen = mode === 'open';
  const visualViewport = useVisualViewport(isOpen);
  const isMobileModal = isOpen && isMobileViewport;
  const panelRef = useFocusTrap<HTMLElement>(isMobileModal);
  const searchParams = useSearchParams();
  const socialPageView = searchParams?.get('view');
  // The full chat page replaces the pop-up; the Posts and Activity pages keep it.
  const isDedicatedSocialPage =
    /^\/leagues\/[^/]+\/social(?:\/|$)/.test(pathname ?? '') &&
    socialPageView !== 'board' &&
    socialPageView !== 'activity';
  const draftId = getDraftIdFromPathname(pathname);
  const discussActivity = useCallback(
    (activity: SocialMessage) => {
      open({ view: 'chat', context: activityDiscussionContext(activity) });
    },
    [open]
  );
  const handleMinimize = useCallback(() => {
    const activeElement =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (activeElement && panelRef.current?.contains(activeElement)) {
      lastPanelFocusRef.current = activeElement;
    }
    minimize();
  }, [minimize, panelRef]);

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
      if (!response.ok || payload?.success !== true || !payload.data) return;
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
      // The social shell owns retry UI. A badge refresh failure should stay unobtrusive.
    } finally {
      if (unreadRequestRef.current === controller) unreadRequestRef.current = null;
    }
  }, [currentUserId, leagueId]);

  useEffect(() => {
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
    const leaveRoom = subscribeLeagueSocialRoom(socket, leagueId, (status) => {
      setBadgeLive(status === 'live');
      if (status === 'live') void refreshUnread();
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
    const updateForNetwork = () => {
      setConnectionNotice(navigator.onLine ? 'reconnecting' : 'offline');
    };
    const markOffline = () => setConnectionNotice('offline');
    window.addEventListener('online', updateForNetwork);
    window.addEventListener('offline', markOffline);
    if (!navigator.onLine) markOffline();
    return () => {
      window.removeEventListener('online', updateForNetwork);
      window.removeEventListener('offline', markOffline);
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    const markConnected = () => setConnectionNotice('hidden');
    const markReconnecting = () =>
      setConnectionNotice(navigator.onLine ? 'reconnecting' : 'offline');
    socket.on('connect', markConnected);
    socket.on('disconnect', markReconnecting);
    socket.on('connect_error', markReconnecting);
    socket.io.on('reconnect_attempt', markReconnecting);
    if (socket.connected) markConnected();
    return () => {
      socket.off('connect', markConnected);
      socket.off('disconnect', markReconnecting);
      socket.off('connect_error', markReconnecting);
      socket.io.off('reconnect_attempt', markReconnecting);
    };
  }, [socket]);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    let refreshTimeout: number | undefined;
    if (isOpen && !wasOpen) {
      window.requestAnimationFrame(() => {
        const priorPanelFocus = lastPanelFocusRef.current;
        if (priorPanelFocus?.isConnected && panelRef.current?.contains(priorPanelFocus)) {
          priorPanelFocus.focus();
        } else {
          minimizeButtonRef.current?.focus();
        }
      });
      refreshTimeout = window.setTimeout(() => void refreshUnread(), 400);
    } else if (!isOpen && wasOpen) {
      window.requestAnimationFrame(() => launcherRef.current?.focus());
    }
    wasOpenRef.current = isOpen;
    return () => {
      if (refreshTimeout !== undefined) window.clearTimeout(refreshTimeout);
    };
  }, [isOpen, panelRef, refreshUnread]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const syncViewport = () => setIsMobileViewport(mediaQuery.matches);
    syncViewport();
    mediaQuery.addEventListener('change', syncViewport);
    return () => mediaQuery.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    if (!isMobileModal) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isMobileModal]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const openModal = document.querySelector(
        'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'
      );
      if (openModal && openModal !== panelRef.current) return;
      handleMinimize();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [handleMinimize, isOpen, panelRef]);

  if (!leagueId || isDedicatedSocialPage) return null;

  return (
    <>
      {!isOpen ? (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => open()}
          aria-label={
            totalUnread > 0 ? `Open league chat, ${totalUnread} unread` : 'Open league chat'
          }
          aria-expanded="false"
          title={totalUnread > 0 ? `Open league chat (${totalUnread} unread)` : 'Open league chat'}
          className={cn(
            buttonStyles({ variant: 'primary' }),
            'fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-[calc(1.5rem+env(safe-area-inset-right))] z-40 size-14 rounded-cut-float px-0 shadow-hard print:hidden'
          )}
        >
          <MessageCircle className="size-7" aria-hidden="true" />
          {totalUnread > 0 ? (
            <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center bg-brand-bar px-1.5 text-xs font-bold text-brand-bar-foreground ring-2 ring-card">
              <span className="sr-only">{totalUnread} unread</span>
              <span aria-hidden="true">{formatUnread(totalUnread)}</span>
            </span>
          ) : null}
        </button>
      ) : null}

      {hasOpened ? (
        <aside
          ref={panelRef}
          role={isMobileModal ? 'dialog' : undefined}
          aria-modal={isMobileModal ? 'true' : undefined}
          aria-label="League chat"
          aria-hidden={!isOpen}
          inert={!isOpen}
          style={
            visualViewport.height !== null
              ? ({
                  '--vv-height': `${visualViewport.height}px`,
                  '--vv-top': `${visualViewport.offsetTop}px`,
                } as CSSProperties)
              : undefined
          }
          className={`fixed inset-0 max-sm:top-[var(--vv-top,0px)] max-sm:h-[var(--vv-height,100dvh)] z-[45] flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden border-0 bg-muted text-foreground sm:shadow-hard transition-[translate,scale,opacity] duration-200 motion-reduce:transition-none sm:inset-auto sm:bottom-6 sm:right-6 sm:origin-bottom-right sm:h-[clamp(36.25rem,76dvh,45rem)] sm:max-h-[calc(100dvh-3rem)] sm:w-[clamp(26.25rem,32vw,30rem)] sm:max-w-[calc(100vw-3rem)] sm:rounded-cut-float sm:border-[2.5px] sm:border-foreground print:hidden ${
            isOpen
              ? 'translate-y-0 opacity-100 sm:scale-100'
              : 'pointer-events-none translate-y-full opacity-0 sm:translate-y-4 sm:scale-95'
          }`}
        >
          <div className="flex min-h-[4.5rem] shrink-0 items-center gap-3 bg-muted px-4 pt-[env(safe-area-inset-top)] text-foreground">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center bg-brand-bar text-sm font-bold tracking-wide text-brand-bar-foreground"
            >
              {leagueInitials(displayLeagueName) || (
                <MessageCircle aria-hidden="true" className="size-5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xl font-semibold leading-tight text-foreground">
                {displayLeagueName ?? 'Current league'}
              </p>
              <div className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                <span className="truncate">League chat</span>
                {connectionNotice !== 'hidden' ? (
                  <span
                    role="status"
                    className="inline-flex shrink-0 items-center gap-1 font-medium"
                  >
                    <span aria-hidden="true">·</span>
                    <WifiOff className="size-3.5" aria-hidden="true" />
                    {connectionNotice === 'offline' ? 'Offline' : 'Reconnecting…'}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                ref={minimizeButtonRef}
                type="button"
                onClick={handleMinimize}
                className={cn(buttonStyles({ variant: 'ghost', size: 'md' }), 'size-11 px-0')}
                aria-label="Close league chat"
                title="Close"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <LeagueSocialShell
            key={leagueId}
            leagueId={leagueId}
            currentUserId={currentUserId}
            view="chat"
            showHeader={false}
            compact
            visible={isOpen}
            composerLabel={`Message the members of ${displayLeagueName ?? 'this league'}`}
            composerSurface={draftId ? { type: 'draft-chat', draftId } : { type: 'league-chat' }}
            composerContext={composerContext}
            onClearComposerContext={clearComposerContext}
            onDiscussActivity={discussActivity}
            title={displayLeagueName ? `${displayLeagueName} chat` : 'League chat'}
            className="h-full !min-h-0 flex-1 rounded-none border-0 shadow-none"
          />
        </aside>
      ) : null}
    </>
  );
}
