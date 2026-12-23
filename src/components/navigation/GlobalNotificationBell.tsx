'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import type { GlobalNotificationList } from '@/app/api/notifications/route';
import { buttonStyles, focusInset } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { LeagueNotificationKind } from '@/types/social';

const KIND_LABEL: Record<LeagueNotificationKind, string> = {
  ANNOUNCEMENT: 'Announcement',
  TRADE_TALK: 'Trade talk',
  BOARD_POST: 'New discussion',
  REPLY: 'Reply',
  MENTION: 'Mention',
  REPORT: 'For commissioners',
};

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-AU', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function GlobalNotificationBell({
  currentUserId,
}: {
  currentUserId: string;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<GlobalNotificationList | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await authenticatedFetch(
        '/api/notifications',
        { cache: 'no-store' },
        currentUserId
      );
      if (!response.ok) throw new Error(`Notifications returned ${response.status}`);
      const body = (await response.json()) as { data?: GlobalNotificationList };
      if (!Array.isArray(body.data?.items)) throw new Error('Invalid notifications payload');
      setList(body.data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [currentUserId]);

  useEffect(() => {
    void load();
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [load]);

  function handleOpenChange(next: boolean): void {
    setOpen(next);
    if (next) void load();
  }

  async function markRead(body: { ids: string[] } | { all: true }): Promise<void> {
    setList((current) =>
      current
        ? {
            unread:
              'all' in body
                ? 0
                : Math.max(
                    0,
                    current.unread -
                      current.items.filter((item) => !item.read && body.ids.includes(item.id))
                        .length
                  ),
            items: current.items.map((item) =>
              'all' in body || body.ids.includes(item.id) ? { ...item, read: true } : item
            ),
          }
        : current
    );
    try {
      const response = await authenticatedFetch(
        '/api/notifications',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        currentUserId
      );
      if (!response.ok) throw new Error(`Mark read failed (${response.status})`);
    } catch {
      void load();
    }
  }

  const unread = list?.unread ?? 0;
  const label = unread > 0 ? `All notifications, ${unread} unread` : 'All notifications';

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        aria-label={label}
        className={buttonStyles({
          variant: 'ghost',
          size: 'md',
          className: 'relative size-11 px-0 text-foreground no-underline hover:bg-brand-bar-hover',
        })}
      >
        <Bell className="size-5" aria-hidden="true" />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 min-w-5 rounded-full bg-primary px-1 text-center text-xs font-semibold leading-5 text-primary-foreground"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="All notifications"
        className="w-[min(22rem,calc(100vw-2rem))] bg-card p-3 text-foreground"
      >
        <div className="flex items-center justify-between gap-2 pb-2">
          <h2 className="text-base font-semibold">Notifications</h2>
          {unread > 0 ? (
            <button
              type="button"
              className={buttonStyles({ variant: 'ghost', size: 'sm' })}
              onClick={() => void markRead({ all: true })}
            >
              Mark all read
            </button>
          ) : null}
        </div>
        {failed ? (
          <div className="space-y-2 py-4 text-sm text-muted-foreground">
            <p>Could not load notifications right now.</p>
            <button
              type="button"
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
              onClick={() => void load()}
            >
              Try again
            </button>
          </div>
        ) : !list ? (
          <p className="py-4 text-sm text-muted-foreground">Loading notifications…</p>
        ) : list.items.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">You are all caught up.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {list.items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={() => {
                    if (!item.read) void markRead({ ids: [item.id] });
                    setOpen(false);
                  }}
                  className={`block rounded-cut px-2 py-2.5 text-sm transition-colors hover:bg-secondary ${focusInset} ${
                    item.read ? 'text-muted-foreground' : 'font-medium text-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate font-semibold text-foreground">
                      {item.leagueName} · {KIND_LABEL[item.kind]}
                    </span>
                    <span className="shrink-0">{formatWhen(item.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2">{item.title}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
