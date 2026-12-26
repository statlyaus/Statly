import { useSyncExternalStore } from 'react';

// Below Tailwind's md, where a league shows its bottom tab bar.
const PHONE_QUERY = '(width < 48rem)';

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const isPhone = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(PHONE_QUERY).matches;

/**
 * Whether the screen is phone width. False on the server, so use it only to move or load something
 * after the page is up; a layout that differs on phones belongs in `max-md:` classes.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}
