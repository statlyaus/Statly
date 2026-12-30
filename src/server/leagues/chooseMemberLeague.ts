import { cookies } from 'next/headers';

import { LAST_LEAGUE_ID_COOKIE, parseLeaguePreference } from '@/lib/uiPreferences';

/**
 * The league a page that is not under `/leagues/[id]` opens on: the one asked for, the one the
 * viewer last visited, one being played, then the most recently joined. It only ever picks from
 * `leagues`, so an id from the address or the cookie grants nothing.
 */
export async function chooseMemberLeague<League extends { id: string; inSeason?: boolean }>(
  leagues: readonly League[],
  requestedLeagueId: string | undefined
): Promise<League | undefined> {
  const listed = (id: string | undefined) => leagues.find((league) => league.id === id);
  const requested = listed(parseLeaguePreference(requestedLeagueId));
  if (requested) return requested;

  const cookieStore = await Promise.resolve()
    .then(() => cookies())
    .catch(() => null);
  return (
    listed(parseLeaguePreference(cookieStore?.get(LAST_LEAGUE_ID_COOKIE)?.value)) ??
    leagues.find((league) => league.inSeason) ??
    leagues[0]
  );
}
