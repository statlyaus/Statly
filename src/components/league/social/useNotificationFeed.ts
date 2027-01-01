import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { LeagueNotificationKind } from '@/types/social';

export type MarkReadRequest = { ids: string[] } | { all: true };

export const KIND_LABEL: Record<LeagueNotificationKind, string> = {
  ANNOUNCEMENT: 'Announcement',
  TRADE_TALK: 'Trade talk',
  BOARD_POST: 'New discussion',
  REPLY: 'Reply',
  MENTION: 'Mention',
  TRADE: 'Trade',
  WAIVER: 'Waivers',
  REPORT: 'For commissioners',
};

export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-AU', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** The bell's list: loaded on each new page, on opening and on return to the tab. */
export function useNotificationFeed<List extends { items: unknown[] }>({
  url,
  currentUserId,
  cache,
  applyRead,
}: {
  url: string;
  currentUserId: string;
  cache?: RequestCache;
  /** The list to show while the server records what was read. */
  applyRead: (list: List, request: MarkReadRequest) => List;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<List | null>(null);
  const [failed, setFailed] = useState(false);
  const pathname = usePathname();

  const load = useCallback(async () => {
    try {
      const response = await authenticatedFetch(url, cache ? { cache } : {}, currentUserId);
      if (!response.ok) throw new Error(`Notifications returned ${response.status}`);
      const body = (await response.json()) as { data?: List };
      if (!Array.isArray(body.data?.items)) throw new Error('Notifications response had no list');
      setList(body.data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [url, cache, currentUserId]);

  // The bar outlives each page, and a page can settle what a notice is about.
  useEffect(() => {
    void load();
  }, [load, pathname]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [load]);

  function onOpenChange(next: boolean): void {
    setOpen(next);
    if (next) void load();
  }

  async function markRead(request: MarkReadRequest): Promise<void> {
    const before = list;
    setList((current) => (current ? applyRead(current, request) : current));
    try {
      const response = await authenticatedFetch(
        url,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        },
        currentUserId
      );
      if (!response.ok) throw new Error(`Mark read returned ${response.status}`);
    } catch {
      // Nothing was recorded, so undo the optimistic list even if the server can't be reached again.
      setList(before);
      void load();
    }
  }

  return { open, onOpenChange, list, failed, load, markRead };
}
