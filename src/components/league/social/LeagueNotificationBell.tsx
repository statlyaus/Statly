'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';

import { buttonStyles, focusInset, textLinkStyles } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { LeagueNotificationList } from '@/types/social';

import {
  formatWhen,
  KIND_LABEL,
  useNotificationFeed,
  type MarkReadRequest,
} from './useNotificationFeed';

/** Reports clear when they are handled, so reading leaves them unread and counted. */
function applyRead(list: LeagueNotificationList, request: MarkReadRequest): LeagueNotificationList {
  const isRead = (id: string) => 'all' in request || request.ids.includes(id);
  const newlyRead = list.items.filter((item) => !item.read && isRead(item.id)).length;
  return {
    ...list,
    unread: 'all' in request ? list.toReview : list.unread - newlyRead,
    items: list.items.map((item) =>
      item.kind !== 'REPORT' && isRead(item.id) ? { ...item, read: true } : item
    ),
  };
}

/** The league header's bell: the member's notices, each opening what it is about. */
export function LeagueNotificationBell({
  leagueId,
  currentUserId,
}: {
  leagueId: string;
  currentUserId: string;
}): React.JSX.Element {
  const { open, onOpenChange, list, failed, load, markRead } = useNotificationFeed({
    url: `/api/leagues/${encodeURIComponent(leagueId)}/social/notifications`,
    currentUserId,
    applyRead,
  });
  const unread = list?.unread ?? 0;
  const label = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications';

  return (
    <div className="relative ml-auto sm:ml-0">
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger
          aria-label={label}
          className={buttonStyles({
            variant: 'ghost',
            size: 'md',
            className:
              'relative size-11 px-0 text-muted-foreground no-underline hover:bg-secondary hover:text-foreground',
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
          aria-label="Notifications"
          className="w-[min(22rem,calc(100vw-2rem))] bg-card p-3 text-foreground"
        >
          <div className="flex items-center justify-between gap-2 pb-2">
            <h2 className="heading-card">Notifications</h2>
            {unread > (list?.toReview ?? 0) ? (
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
            <div role="alert" className="space-y-2 py-2 text-sm text-muted-foreground">
              <p>Notifications could not load.</p>
              <button
                type="button"
                className={buttonStyles({ size: 'sm' })}
                onClick={() => void load()}
              >
                Try again
              </button>
            </div>
          ) : list && list.items.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">
              Nothing yet. Announcements, trade offers and waiver results show up here, and so do
              new discussions you switch on in notification settings.
            </p>
          ) : list ? (
            <ul className="-mx-1 max-h-80 overflow-y-auto">
              {list.items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={() => {
                      // Reports clear when they are handled, not when they are opened.
                      if (!item.read && item.kind !== 'REPORT') void markRead({ ids: [item.id] });
                      onOpenChange(false);
                    }}
                    className={`flex gap-2 rounded-cut px-2 py-2 hover:bg-secondary ${focusInset}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-primary'}`}
                    />
                    <span className="min-w-0">
                      <span className="block text-xs text-muted-foreground">
                        {item.read ? null : <span className="sr-only">Unread. </span>}
                        {KIND_LABEL[item.kind]}
                        {item.actorTeamName ? ` from ${item.actorTeamName}` : ''} ·{' '}
                        {formatWhen(item.createdAt)}
                      </span>
                      <span className="block line-clamp-2 text-sm font-medium">{item.title}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="py-2 text-sm text-muted-foreground">
              Loading…
            </p>
          )}
          <div className="mt-2 border-t border-border pt-2">
            <Link
              href={`/leagues/${encodeURIComponent(leagueId)}?tab=team-settings`}
              onClick={() => onOpenChange(false)}
              className={`${textLinkStyles} text-xs`}
            >
              Notification settings
            </Link>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
