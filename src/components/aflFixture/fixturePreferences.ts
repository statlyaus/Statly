import { useSyncExternalStore } from 'react';

const CLUB_KEY = 'statly.aflClub';
const HIDE_SCORES_KEY = 'statly.hideAflScores';

const listeners = new Set<() => void>();
/** What the browser refused to store. It lasts until the page is closed. */
const chosen = new Map<string, string>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener('storage', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onChange);
  };
}

function read(key: string): string {
  try {
    return chosen.get(key) ?? window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function write(key: string, value: string): void {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
    chosen.delete(key);
  } catch {
    chosen.set(key, value);
  }
  for (const listener of listeners) listener();
}

export interface FixturePreferences {
  /** False on the server and until the page has loaded: hold scores back, they may be unwanted. */
  readonly ready: boolean;
  /** The visitor's club by name, or empty. */
  readonly club: string;
  readonly hideScores: boolean;
}

/** The visitor's club and whether they want scores hidden. Kept in the browser, with no sign-in. */
export function useFixturePreferences(): FixturePreferences {
  const club = useSyncExternalStore(
    subscribe,
    () => read(CLUB_KEY),
    () => null
  );
  const hidden = useSyncExternalStore(
    subscribe,
    () => read(HIDE_SCORES_KEY),
    () => null
  );
  return { ready: club !== null, club: club ?? '', hideScores: hidden === 'yes' };
}

export const chooseClub = (club: string) => write(CLUB_KEY, club);
export const chooseHideScores = (hide: boolean) => write(HIDE_SCORES_KEY, hide ? 'yes' : '');
