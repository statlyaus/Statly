import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import type { ReactElement } from 'react';

import { api } from '~/api/client';

import { PushCard } from './PushCard';
import { PushClient } from './PushClient';

const mockAuth = { user: { uid: 'u1' } as { uid: string } | null };
const mockPush = jest.fn();
const mockSelect = jest.fn();
const mockRefetch = jest.fn();
let mockCleanup: (() => Promise<void>) | null = null;

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'project' } } } },
}));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 5, HIGH: 6 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[one]' })),
  addPushTokenListener: jest.fn(() => ({ remove: jest.fn() })),
  setBadgeCountAsync: jest.fn(async () => true),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  unregisterForNotificationsAsync: jest.fn(async () => undefined),
  clearLastNotificationResponse: jest.fn(),
  useLastNotificationResponse: jest.fn(() => null),
}));
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/home',
}));
jest.mock('~/api/client', () => ({ api: jest.fn(async () => ({ ok: true })), ApiError: Error }));
jest.mock('~/auth/AuthProvider', () => ({
  useAuth: () => mockAuth,
  onBeforeSignOut: (cleanup: () => Promise<void>) => {
    mockCleanup = cleanup;
    return () => true;
  },
}));
jest.mock('~/league/LeagueProvider', () => ({ useLeague: () => mockLeague }));
const mockRouter = { push: mockPush };
const mockLeague = {
  selectLeague: mockSelect,
  league: { leagueId: 'mine' },
  home: { isPending: false, data: { leagues: [{ leagueId: 'mine' }] }, refetch: mockRefetch },
};

const native = jest.mocked(Notifications);
/** Set as the module loads, before any test clears the mock. */
const handler = native.setNotificationHandler.mock.calls[0]?.[0];
const permission = (granted: boolean, canAskAgain = true) =>
  ({ granted, canAskAgain }) as Notifications.NotificationPermissionsStatus;
const tap = (data: Record<string, string>) =>
  native.useLastNotificationResponse.mockReturnValue({
    notification: { request: { identifier: 'n', content: { data } } },
  } as unknown as Notifications.NotificationResponse);

function wrap(element: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{element}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.user = { uid: 'u1' };
  native.useLastNotificationResponse.mockReturnValue(null);
  native.getPermissionsAsync.mockResolvedValue(permission(true));
});

const registered = { method: 'POST', body: { token: 'ExponentPushToken[one]', platform: 'ios' } };

it('registers a device that already said yes, and never asks at launch', async () => {
  await render(wrap(<PushClient />));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/api/account/push-devices', registered));
  expect(native.requestPermissionsAsync).not.toHaveBeenCalled();
});

it('forgets the device on the server at sign-out and clears it', async () => {
  const view = await render(wrap(<PushClient />));
  await waitFor(() => expect(api).toHaveBeenCalled());
  await act(async () => mockCleanup?.());
  expect(api).toHaveBeenLastCalledWith('/api/account/push-devices', {
    method: 'DELETE',
    body: { token: 'ExponentPushToken[one]' },
  });
  mockAuth.user = null;
  await view.rerender(wrap(<PushClient />));
  await waitFor(() => expect(native.dismissAllNotificationsAsync).toHaveBeenCalled());
  expect(native.unregisterForNotificationsAsync).not.toHaveBeenCalled();
});

it('stops the device listening when the server could not be told', async () => {
  const client = new QueryClient();
  const tree = () => (
    <QueryClientProvider client={client}>
      <PushClient />
    </QueryClientProvider>
  );
  const view = await render(tree());
  await waitFor(() => expect(api).toHaveBeenCalled());
  jest.mocked(api).mockRejectedValueOnce(new Error('offline'));
  await act(async () => mockCleanup?.().catch(() => undefined));
  mockAuth.user = null;
  await view.rerender(tree());
  await waitFor(() => expect(native.unregisterForNotificationsAsync).toHaveBeenCalled());
});

it('opens a tapped page in its own league', async () => {
  tap({ path: '/trades/t1', leagueId: 'mine' });
  await render(wrap(<PushClient />));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/trades/t1'));
  expect(mockSelect).toHaveBeenCalledWith('mine');
  expect(native.clearLastNotificationResponse).toHaveBeenCalled();
});

it.each([
  ['the page showing', { path: '/home', leagueId: 'mine' }, false],
  ['the same page of another league', { path: '/home', leagueId: 'other' }, true],
  ['another page', { path: '/waivers', leagueId: 'mine' }, true],
])('decides on a banner for %s', async (_case, data, shown) => {
  await render(wrap(<PushClient />));
  const behaviour = await handler?.handleNotification({
    request: { content: { data } },
  } as unknown as Notifications.Notification);
  expect(behaviour?.shouldShowBanner).toBe(shown);
});

it('goes Home when the league is no longer the coach’s', async () => {
  mockRefetch.mockResolvedValue({ data: { leagues: [] } });
  tap({ path: '/trades/t1', leagueId: 'left' });
  await render(wrap(<PushClient />));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/home'));
  expect(mockSelect).not.toHaveBeenCalled();
});

it('asks from the Home card, once', async () => {
  native.getPermissionsAsync.mockResolvedValue(permission(false));
  native.requestPermissionsAsync.mockResolvedValue(permission(true));
  const user = userEvent.setup();
  const view = await render(wrap(<PushCard />));
  await user.press(await screen.findByRole('button', { name: 'Turn on notifications' }));
  expect(native.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(api).toHaveBeenCalledWith('/api/account/push-devices', registered));
  await view.unmount();

  native.getPermissionsAsync.mockResolvedValue(permission(false));
  await render(wrap(<PushCard />));
  await act(async () => undefined);
  expect(screen.queryByText('Get notifications')).not.toBeOnTheScreen();
});
