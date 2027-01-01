import type { Href } from 'expo-router';

import type { LeagueNotificationKind } from '@/types/social';

import type { NotificationItem } from './notificationsTypes';

const KIND_LABELS: Record<LeagueNotificationKind, string> = {
  ANNOUNCEMENT: 'Announcement',
  TRADE_TALK: 'New trade post',
  BOARD_POST: 'New post',
  REPLY: 'Reply to your post',
  MENTION: 'Mentioned you',
  TRADE: 'Trade',
  WAIVER: 'Waivers',
  REPORT: 'Report to review',
};

/** The server can name a kind added after this build was made. */
export const kindLabel = (kind: string): string =>
  KIND_LABELS[kind as LeagueNotificationKind] ?? 'League update';

/** Where a notice opens in the app. The server names the page on the site. */
export function noticeHref({ href }: Pick<NotificationItem, 'href'>): Href {
  const query = new Map(
    (href.split('?')[1] ?? '').split('&').map((pair) => {
      const [name, value = ''] = pair.split('=');
      return [name, decodeURIComponent(value)] as const;
    })
  );
  const postId = query.get('post');
  if (postId) return { pathname: '/chat/posts/[postId]', params: { postId } };
  if (query.get('view') === 'chat') {
    return { pathname: '/chat/[conversationId]', params: { conversationId: 'league' } };
  }
  const tradeId = query.get('tradeId');
  if (tradeId) return { pathname: '/trades/[tradeId]', params: { tradeId } };
  if (query.get('tab') === 'waivers') return '/waivers';
  return '/home';
}
