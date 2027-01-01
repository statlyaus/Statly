import { useCallback, useEffect, useState } from 'react';

import { playPickAlertSound } from './pickAlertSound';
import type { PickAlert } from './useLivePickClock';

const SOUND_STORAGE_KEY = 'statly_draft_clock_sound_v1';
const TURN_TITLE = 'Your pick | Draft room | Statly';

/**
 * Tells a coach who is looking elsewhere that they are on the clock: a siren, unless they have muted
 * it on this device, and the browser tab's title.
 */
export function useTurnAlerts(isOnClock: boolean) {
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    try {
      setSoundEnabled(window.localStorage.getItem(SOUND_STORAGE_KEY) !== 'off');
    } catch {
      // Storage can be blocked; the sound then stays on for this visit.
    }
  }, []);

  const toggleSound = useCallback(() => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // Storage can be blocked; the choice then lasts for this visit.
    }
  }, [soundEnabled]);

  const playPickAlert = useCallback(
    (alert: PickAlert) => {
      if (soundEnabled) playPickAlertSound(alert);
    },
    [soundEnabled]
  );

  useEffect(() => {
    if (!isOnClock) return;
    const pageTitle = document.title;
    document.title = TURN_TITLE;
    return () => {
      if (document.title === TURN_TITLE) document.title = pageTitle;
    };
  }, [isOnClock]);

  return { soundEnabled, toggleSound, playPickAlert };
}
