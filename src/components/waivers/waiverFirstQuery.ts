export const PLAYERS_PAGE_SIZE = 100;
export const ACTIVITY_PAGE_SIZE = 50;

/** What the tab asks for first, for the page to answer before the tab's code has loaded. */
export const firstWaiverQuery = (playerId?: string | null): URLSearchParams =>
  new URLSearchParams({
    playersLimit: String(PLAYERS_PAGE_SIZE),
    activityLimit: String(ACTIVITY_PAGE_SIZE),
    ...(playerId ? { playerId } : {}),
  });

/** Whether the address opens the list unfiltered: a filtered one asks for its own players. */
export const opensOnFirstWaiverQuery = (address: Record<string, unknown>): boolean =>
  !Array.isArray(address.playerId) &&
  !Object.keys(address).some((name) => name === 'position' || name.startsWith('players'));
