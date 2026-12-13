import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { LAST_LEAGUE_ID_COOKIE, parseLeaguePreference } from '@/lib/uiPreferences';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Rosters | Statly' };

/**
 * Rosters are league-scoped: a team's players, claims and free agents live in the league's Roster
 * and Waivers tabs, which read Prisma. This page used to read Firestore and its Claim and Add FA
 * buttons did nothing, so it now lands on the Roster tab for the requested league, the viewer's
 * last-visited league, or their most recently joined one, choosing only among leagues the viewer
 * has an active team in.
 */
export default async function RostersPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}): Promise<never> {
  const { league: requestedLeagueId } = (await searchParams) ?? {};

  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?callbackUrl=${encodeURIComponent('/rosters')}`);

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

  redirect(league ? `/leagues/${encodeURIComponent(league.id)}?tab=roster` : '/dashboard');
}
