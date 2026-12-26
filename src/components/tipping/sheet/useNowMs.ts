import { useEffect, useState } from 'react';

/** The browser's clock, read every 30 seconds; null until the page has loaded. */
export function useNowMs(): number | null {
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return nowMs;
}
