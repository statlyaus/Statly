import { NextRequest } from 'next/server';
import { vi } from 'vitest';

import type { GlobalNotificationList } from '@/app/api/notifications/route';

const URL = 'http://localhost/api/notifications';

/**
 * Calls the route signed in as `userId`. The test file must mock `@/lib/serverAuth` with
 * `getAuthenticatedUserId: vi.fn()`. Imported on each call, so it is the copy the file's own mocks
 * apply to, even after `vi.resetModules()`. One user at a time: the signed-in user is shared.
 */
async function callBell(userId: string, method: 'GET' | 'PATCH', body?: unknown) {
  const { getAuthenticatedUserId } = await import('@/lib/serverAuth');
  const route = await import('@/app/api/notifications/route');
  vi.mocked(getAuthenticatedUserId).mockResolvedValue(userId);
  const response = await route[method](
    new NextRequest(URL, { method, body: body === undefined ? undefined : JSON.stringify(body) })
  );
  if (!response.ok) throw new Error(`${method} ${URL} returned ${response.status}`);
  return response;
}

/** The top-bar bell: every league's notices, for the signed-in user. */
export async function topBarBell(userId: string): Promise<GlobalNotificationList> {
  const response = await callBell(userId, 'GET');
  return ((await response.json()) as { data: GlobalNotificationList }).data;
}

/** Marks the user's notices read, as the bell does. */
export async function markBellRead(
  userId: string,
  which: { all: true } | { ids: string[] }
): Promise<void> {
  await callBell(userId, 'PATCH', which);
}
