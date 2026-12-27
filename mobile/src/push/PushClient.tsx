import * as Notifications from 'expo-notifications';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { onBeforeSignOut, useAuth } from '~/auth/AuthProvider';
import { useLeague } from '~/league/LeagueProvider';
import { reportError } from '~/lib/crashReports';

import { clearDevice, createChannels, pushAvailable, registerDevice, removeDevice } from './device';
import { pushTarget } from './pushModel';
import { usePush } from './usePush';

let showing: { path: string; leagueId: string | null } = { path: '', leagueId: null };

if (pushAvailable) {
  Notifications.setNotificationHandler({
    // The page it leads to is already open and updates itself.
    handleNotification: async ({ request }) => {
      const target = pushTarget(request.content.data);
      const show =
        target?.path !== showing.path ||
        (target.leagueId !== null && target.leagueId !== showing.leagueId);
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: false,
      };
    },
  });
}

/** Keeps this device registered for the signed-in coach and opens what they tap. Draws nothing. */
export function PushClient() {
  return pushAvailable ? <Connected /> : null;
}

function Connected() {
  const { user } = useAuth();
  const { registration } = usePush();
  const signedIn = user !== null;
  const wasSignedIn = useRef(false);

  useEffect(() => {
    createChannels().catch(reportError);
    const signOut = onBeforeSignOut(removeDevice);
    return () => void signOut();
  }, []);

  useEffect(() => {
    if (wasSignedIn.current && !signedIn) void clearDevice();
    wasSignedIn.current = signedIn;
    if (!signedIn) return;
    const clearBadge = () => void Notifications.setBadgeCountAsync(0).catch(() => undefined);
    clearBadge();
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') clearBadge();
    });
    return () => front.remove();
  }, [signedIn]);

  const registered = registration.isSuccess;
  useEffect(() => {
    if (!registered) return;
    const changes = Notifications.addPushTokenListener((token) => {
      registerDevice(token).catch(reportError);
    });
    return () => changes.remove();
  }, [registered]);

  const { error } = registration;
  useEffect(() => {
    if (error) reportError(error);
  }, [error]);

  useOpenTapped(signedIn);
  return null;
}

/** Opens a tapped notification's page, whether the tap started the app or found it running. */
function useOpenTapped(signedIn: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const { home, league, selectLeague } = useLeague();
  const leagueId = league?.leagueId ?? null;
  const tapped = Notifications.useLastNotificationResponse();

  useEffect(() => {
    showing = { path: pathname, leagueId };
  }, [pathname, leagueId]);

  // A cold start waits for the first page and for the leagues, so the right one is in view.
  const ready = signedIn && pathname !== '/' && !home.isPending;
  useEffect(() => {
    if (!tapped || !ready) return;
    Notifications.clearLastNotificationResponse();
    const target = pushTarget(tapped.notification.request.content.data);
    if (!target) return;
    const open = async ({ path, leagueId }: typeof target) => {
      if (leagueId) {
        const has = (data: typeof home.data) =>
          data?.leagues.some((league) => league.leagueId === leagueId) ?? false;
        // Not there yet when the coach joined on the website a moment ago.
        if (!has(home.data) && !has((await home.refetch()).data)) return router.push('/home');
        selectLeague(leagueId);
      }
      router.push(path as Href);
    };
    void open(target);
  }, [tapped, ready, home, router, selectLeague]);
}
