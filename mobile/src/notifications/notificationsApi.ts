import { api } from '~/api/client';

import type { NotificationList } from './notificationsTypes';

export const notificationsQueryKey = ['notifications'] as const;

export const getNotifications = (signal?: AbortSignal) =>
  api<NotificationList>('/api/notifications', { signal });

export const markNotificationsRead = (which: { all: true } | { ids: string[] }) =>
  api('/api/notifications', { method: 'PATCH', body: which });
