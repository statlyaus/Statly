import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Long enough that switching apps to copy a code does not reload anything. */
const AWAY_MS = 60_000;

/**
 * Asks the server for the page again when somebody comes back to it after a minute or more. A phone
 * keeps a tab as it was for days, so without this a ladder shows last week's points until the page
 * is reloaded by hand.
 */
export function useRefreshOnReturn(): void {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= AWAY_MS) router.refresh();
      hiddenAt = null;
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [router]);
}
