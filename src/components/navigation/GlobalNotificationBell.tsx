'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell } from 'lucide-react';

import type { GlobalNotificationItem, GlobalNotificationList } from '@/app/api/notifications/route';
import {
  formatWhen,
  KIND_LABEL,
  useNotificationFeed,
  type MarkReadRequest,
} from '@/components/league/social/useNotificationFeed';
import { buttonStyles, focusInset, textLinkStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  HEADER_POPOVER_GAP,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { LAST_LEAGUE_ID_COOKIE, readCookieValue } from '@/lib/uiPreferences';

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

/** The league whose switches the footer opens: the one on the page, then the one last opened. */
function settingsLeague(leagues: GlobalNotificationList['leagues'], pathname: string | null) {
  const onPage = pathname?.match(/^\/leagues\/([^/]+)/)?.[1];
  return (
    leagues.find(({ id }) => id === onPage) ??
    leagues.find(({ id }) => id === readCookieValue(document.cookie, LAST_LEAGUE_ID_COOKIE)) ??
    leagues[0]
  );
}

function NotificationRow({ item, onOpen }: { item: GlobalNotificationItem; onOpen: () => void }) {
  return (
    <li>
      <Link
        href={item.href}
        onClick={onOpen}
        className={`flex gap-3 px-4 py-3 hover:bg-muted ${focusInset}`}
      >
        <span
          aria-hidden="true"
          className={`mt-1.5 size-2 shrink-0 rounded-full ${item.read ? '' : 'bg-primary'}`}
        />
        <span className="min-w-0 flex-1">
          <span
            className={`line-clamp-2 text-sm ${item.read ? 'text-muted-foreground' : 'font-semibold text-foreground'}`}
          >
            {item.read ? null : <span className="sr-only">Unread. </span>}
            {item.title}
          </span>
          <span className="mt-0.5 flex gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 truncate">
              {KIND_LABEL[item.kind]}
              {item.actorTeamName ? ` from ${item.actorTeamName}` : ''} · {item.leagueName}
            </span>
            <span className="ml-auto shrink-0">{formatWhen(item.createdAt)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** The one bell: every league's notices, in the top bar on every signed-in Fantasy page. */
export function GlobalNotificationBell({
  currentUserId,
}: {
  currentUserId: string;
}): React.JSX.Element {
  const pathname = usePathname();
  const { open, onOpenChange, list, failed, load, markRead } = useNotificationFeed({
    url: '/api/notifications',
    currentUserId,
    cache: 'no-store',
    applyRead,
  });
  const unread = list ? list.unread + list.toReview : 0;
  const items = list ? [...list.reports, ...list.items] : [];
  const label = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications';
  const league = open && list ? settingsLeague(list.leagues, pathname) : undefined;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={label}
        className={buttonStyles({
          variant: 'ghost',
          size: 'md',
          className:
            'relative size-11 px-0 text-foreground no-underline hover:bg-muted aria-expanded:bg-muted',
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
        gap={HEADER_POPOVER_GAP}
        aria-label="Notifications"
        className="flex max-h-[min(36rem,calc(100dvh-9rem))] w-96 max-w-[calc(100vw-1rem)] flex-col overflow-hidden p-0 text-foreground"
      >
        <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
          <h2 className="heading-card">Notifications</h2>
          {list && list.unread > 0 ? (
            <button
              type="button"
              className={`${textLinkStyles} min-h-11 text-sm`}
              onClick={() => void markRead({ all: true })}
            >
              Mark all read
            </button>
          ) : null}
        </div>
        {failed && !list ? (
          <div role="alert" className="space-y-3 p-4 text-sm text-muted-foreground">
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
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Loading notifications…
          </p>
        ) : items.length === 0 ? (
          <EmptyState
            className="py-8"
            title="No notifications yet"
            headingLevel={3}
            message="Announcements, trade offers, waiver results, mentions and replies will show up here."
          />
        ) : (
          <ul className="min-h-0 divide-y divide-border overflow-y-auto overscroll-contain">
            {items.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                onOpen={() => {
                  if (!item.read && item.kind !== 'REPORT') void markRead({ ids: [item.id] });
                  onOpenChange(false);
                }}
              />
            ))}
          </ul>
        )}
        {league ? (
          <Link
            href={`/leagues/${encodeURIComponent(league.id)}?tab=team-settings`}
            onClick={() => onOpenChange(false)}
            className={`flex min-h-11 shrink-0 items-center border-t border-border px-4 text-sm font-semibold text-foreground hover:bg-muted ${focusInset}`}
          >
            <span className="truncate">Notification settings for {league.name}</span>
          </Link>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
