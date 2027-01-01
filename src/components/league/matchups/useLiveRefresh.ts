import { useEffect, useRef } from 'react';

/** How often a page with live scores reads them again while its tab is visible. */
export const LIVE_SCORING_REFRESH_MS = 60_000;

/**
 * Reads live scores again every minute, and at once when the tab is shown again. No realtime event
 * carries them. Nothing runs while `active` is false or the tab is hidden.
 */
export function useLiveRefresh(active: boolean, refresh: () => void): void {
  const latestRefresh = useRef(refresh);
  useEffect(() => {
    latestRefresh.current = refresh;
  });
  useEffect(() => {
    if (!active) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') latestRefresh.current();
    };
    const intervalId = window.setInterval(refreshIfVisible, LIVE_SCORING_REFRESH_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [active]);
}
