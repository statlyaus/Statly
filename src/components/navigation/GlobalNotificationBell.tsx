'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';

import type { GlobalNotificationList } from '@/app/api/notifications/route';
import {
  formatWhen,
  KIND_LABEL,
  useNotificationFeed,
  type MarkReadRequest,
} from '@/components/league/social/useNotificationFeed';
import { buttonStyles, focusInset } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

function applyRead(list: GlobalNotificationList, request: MarkReadRequest): GlobalNotificationList {
  const isRead = (id: string) => 'all' in request || request.ids.includes(id);
  const newlyRead = list.items.filter((item) => !item.read && isRead(item.id)).length;
  // Reports to review are left alone: they stay unread until they are handled.
  return {
    ...list,
    unread: 'all' in request ? 0 : Math.max(0, list.unread - newlyRead),
    items: list.items.map((item) => (isRead(item.id) ? { ...item, read: true } : item)),
  };
}

export function GlobalNotificationBell({
  currentUserId,
}: {
  currentUserId: string;
}): React.JSX.Element {
  const { open, onOpenChange, list, failed, load, markRead } = useNotificationFeed({
    url: '/api/notifications',
    currentUserId,
    cache: 'no-store',
    applyRead,
  });
  const unread = list ? list.unread + list.toReview : 0;
  const items = list ? [...list.reports, ...list.items] : [];
  const label = unread > 0 ? `All notifications, ${unread} unread` : 'All notifications';

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={label}
        className={buttonStyles({
          variant: 'ghost',
          size: 'md',
          className: 'relative size-11 px-0 text-foreground no-underline hover:bg-muted',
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
          <h2 className="heading-card">Notifications</h2>
          {list && list.unread > 0 ? (
            <button
              type="button"
              className={buttonStyles({ variant: 'ghost', size: 'sm' })}
              onClick={() => void markRead({ all: true })}
            >
              Mark all read
            </button>
          ) : null}
        </div>
        {failed && !list ? (
          <div role="alert" className="space-y-2 py-4 text-sm text-muted-foreground">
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
          <p role="status" className="py-4 text-sm text-muted-foreground">
            Loading notifications…
          </p>
        ) : items.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">You are all caught up.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={() => {
                    if (!item.read && item.kind !== 'REPORT') void markRead({ ids: [item.id] });
                    onOpenChange(false);
                  }}
                  className={`block rounded-cut px-2 py-2.5 text-sm transition-colors hover:bg-secondary ${focusInset} ${
                    item.read ? 'text-muted-foreground' : 'font-medium text-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate font-semibold text-foreground">
                      {item.read ? null : <span className="sr-only">Unread. </span>}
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
