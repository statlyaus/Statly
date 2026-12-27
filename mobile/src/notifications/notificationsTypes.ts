import type { LeagueNotificationKind } from '@/types/social';

/** One entry of GET /api/notifications */
export interface NotificationItem {
  id: string;
  leagueId: string;
  leagueName: string;
  kind: LeagueNotificationKind;
  title: string;
  /** The page it opens on the site. */
  href: string;
  createdAt: string;
  read: boolean;
}

/** GET /api/notifications: the newest 25 across every league the coach is in */
export interface NotificationList {
  unread: number;
  items: NotificationItem[];
}
