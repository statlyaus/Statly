export const LAST_LEAGUE_ID_COOKIE = 'statly_last_league_id';
export const UI_PREFERENCE_COOKIE_MAX_AGE = 60 * 60 * 24 * 180;

export function readCookieValue(cookieHeader: string, key: string): string | undefined {
  const prefix = `${key}=`;
  const match = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  if (!match) return undefined;

  const value = match.slice(prefix.length).trim();
  return value ? decodeURIComponent(value) : undefined;
}

export function parseLeaguePreference(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.trim() || undefined;
}

/** `?leagueId=all` asks for every league, where no league at all means the one last opened. */
export const ALL_LEAGUES = 'all';

export function parseLeagueScope(
  requested: string | null,
  lastLeagueId: string | undefined
): string | undefined {
  return requested === ALL_LEAGUES ? undefined : parseLeaguePreference(requested || lastLeagueId);
}

export function buildPreferenceCookie(
  key: string,
  value: string,
  maxAge = UI_PREFERENCE_COOKIE_MAX_AGE
): string {
  const encodedValue = encodeURIComponent(value);
  return `${key}=${encodedValue}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}
