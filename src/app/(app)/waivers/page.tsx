import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { LAST_LEAGUE_ID_COOKIE, parseLeaguePreference } from '@/lib/uiPreferences';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Waivers | Statly' };

/**
 * Waivers are league-scoped: claims, FAAB balances and free agents exist only inside a league, in its
 * Waivers tab. The main navigation and the dashboard link here, so this lands on that tab for the
 * requested league, the viewer's last-visited league, or their most recently joined one, choosing
 * only among leagues the viewer has an active team in (as /leaderboard does for Standings).
 */
export default async function WaiversPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}): Promise<never> {
  const { league: requestedLeagueId } = (await searchParams) ?? {};

  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?next=${encodeURIComponent('/waivers')}`);

  const [leagues, cookieStore] = await Promise.all([
    loadMemberLeagueOptions(userId),
    Promise.resolve()
      .then(() => cookies())
      .catch(() => null),
  ]);
  const preferredLeagueId =
    parseLeaguePreference(requestedLeagueId) ??
    parseLeaguePreference(cookieStore?.get(LAST_LEAGUE_ID_COOKIE)?.value);
  const league = leagues.find((option) => option.id === preferredLeagueId) ?? leagues[0];

  redirect(league ? `/leagues/${encodeURIComponent(league.id)}?tab=waivers` : '/dashboard');
}
