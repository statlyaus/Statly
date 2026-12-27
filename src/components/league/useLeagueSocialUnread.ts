import { useEffect, useState } from 'react';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

export type UnreadCounts = { chat: number; board: number; activity: number };

/**
 * Detail of the `statly:social-read` event. A sender that has just read the counts passes them on,
 * with the `performance.now()` at which it asked the server for them.
 */
export type SocialReadDetail = { leagueId?: string } & (
  { unread: UnreadCounts; askedAt: number } | { unread?: undefined }
);

/** The Chat badge counts league chat plus the coach's DMs and groups. */
export function toUnreadCounts(
  unread: Partial<UnreadCounts & { conversations: number }>
): UnreadCounts {
  return {
    chat: (unread.chat ?? 0) + (unread.conversations ?? 0),
    board: unread.board ?? 0,
    activity: unread.activity ?? 0,
  };
}

/** Unread counts for the league menu's Chat, Posts and Activity badges. */
export function useLeagueSocialUnread(
  leagueId: string,
  currentUserId: string | undefined
): UnreadCounts {
  const [socialUnread, setSocialUnread] = useState<UnreadCounts>({
    chat: 0,
    board: 0,
    activity: 0,
  });

  useEffect(() => {
    if (!currentUserId) return;
    let cancelled = false;
    let shownAskedAt = 0;

    // Answers can arrive out of order, so one asked for earlier never replaces a later one.
    const show = (counts: UnreadCounts, askedAt: number) => {
      if (cancelled || askedAt < shownAskedAt) return;
      shownAskedAt = askedAt;
      setSocialUnread(counts);
    };

    const loadUnread = () => {
      const askedAt = performance.now();
      void authenticatedFetch(`/api/leagues/${leagueId}/social/summary`, {}, currentUserId)
        .then(async (response) => {
          if (!response.ok) return null;
          return (await response.json()) as {
            data?: { unread?: Parameters<typeof toUnreadCounts>[0] };
          };
        })
        .then((body) => {
          if (body?.data?.unread) show(toUnreadCounts(body.data.unread), askedAt);
        })
        .catch(() => {
          // Social has its own retry state; league navigation remains available.
        });
    };

    loadUnread();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') loadUnread();
    };
    const handleSocialRead = (event: Event) => {
      const detail = (event as CustomEvent<SocialReadDetail | null>).detail;
      if (detail?.leagueId && detail.leagueId !== leagueId) return;
      if (detail?.unread) show(detail.unread, detail.askedAt);
      else loadUnread();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('statly:social-read', handleSocialRead);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('statly:social-read', handleSocialRead);
    };
  }, [currentUserId, leagueId]);

  return socialUnread;
}
