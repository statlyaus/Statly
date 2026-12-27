import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from '~/api/client';

import { pushPermission, type PushPermission } from './pushModel';

const projectId: string | undefined =
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

/** Off in the browser preview, and in a build with no EAS project to send through. */
export const pushAvailable = Platform.OS !== 'web' && Boolean(projectId);

/** This device's registration for the signed-in coach, finished or on its way. */
let registration: Promise<string> | null = null;

/** Android shows these in its own settings, and asks nothing before at least one exists. */
export async function createChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const { DEFAULT, HIGH } = AndroidImportance;
  await Promise.all([
    Notifications.setNotificationChannelAsync('drafts', { name: 'Drafts', importance: HIGH }),
    Notifications.setNotificationChannelAsync('lineups', { name: 'Lineups', importance: HIGH }),
    Notifications.setNotificationChannelAsync('trades', {
      name: 'Trades and waivers',
      importance: DEFAULT,
    }),
    Notifications.setNotificationChannelAsync('chat', { name: 'Chat', importance: DEFAULT }),
  ]);
}

export async function readPermission(): Promise<PushPermission> {
  return pushPermission(await Notifications.getPermissionsAsync());
}

/** Shows the system's own question. Only ever called from a button that says what it is for. */
export async function askPermission(): Promise<PushPermission> {
  await createChannels();
  return pushPermission(
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    })
  );
}

/** Signs this device up for the coach's notifications. Safe to repeat. */
export function registerDevice(changed?: Notifications.DevicePushToken): Promise<string> {
  const attempt = (async () => {
    const { data: token } = await Notifications.getExpoPushTokenAsync({
      projectId,
      ...(changed ? { devicePushToken: changed } : {}),
    });
    await api('/api/account/push-devices', {
      method: 'POST',
      body: { token, platform: Platform.OS },
    });
    return token;
  })();
  registration = attempt;
  return attempt;
}

/** Asks the server to forget this device while the coach's credential still works. */
export async function removeDevice(): Promise<void> {
  const token = await registration?.catch(() => null);
  if (!token) return;
  await api('/api/account/push-devices', { method: 'DELETE', body: { token } });
  registration = null;
}

/**
 * Clears what the outgoing coach left on the device. When the server could not be told, the device
 * itself stops listening, so the next person never reads the last coach's notifications.
 */
export async function clearDevice(): Promise<void> {
  const stillRegistered = registration !== null;
  registration = null;
  await Promise.allSettled([
    Notifications.dismissAllNotificationsAsync(),
    Notifications.setBadgeCountAsync(0),
    stillRegistered ? Notifications.unregisterForNotificationsAsync() : undefined,
  ]);
}
