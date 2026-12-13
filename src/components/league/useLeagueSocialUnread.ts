import { useEffect, useState } from 'react';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

export type LeagueSocialUnread = { chat: number; board: number; activity: number };

/** Unread counts for the league menu's Chat, Posts and Activity badges. */
export function useLeagueSocialUnread(
  leagueId: string,
  currentUserId: string | undefined
): LeagueSocialUnread {
  const [socialUnread, setSocialUnread] = useState<LeagueSocialUnread>({
    chat: 0,
    board: 0,
    activity: 0,
  });

  useEffect(() => {
    if (!currentUserId) return;
    let cancelled = false;

    const loadUnread = () => {
      void authenticatedFetch(`/api/leagues/${leagueId}/social/summary`, {}, currentUserId)
        .then(async (response) => {
          if (!response.ok) return null;
          return (await response.json()) as {
            data?: {
              unread?: { chat?: number; conversations?: number; board?: number; activity?: number };
            };
          };
        })
        .then((body) => {
          if (cancelled || !body?.data?.unread) return;
          setSocialUnread({
            // The Chat badge counts league chat plus the coach's DMs and groups.
            chat: (body.data.unread.chat ?? 0) + (body.data.unread.conversations ?? 0),
            board: body.data.unread.board ?? 0,
            activity: body.data.unread.activity ?? 0,
          });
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
      const detail = (event as CustomEvent<{ leagueId?: string }>).detail;
      if (!detail?.leagueId || detail.leagueId === leagueId) {
        loadUnread();
      }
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
