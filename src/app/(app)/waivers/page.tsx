import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { chooseMemberLeague } from '@/server/leagues/chooseMemberLeague';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Waivers | Statly' };

/**
 * Waivers are league-scoped: claims, FAAB balances and free agents exist only inside a league, in its
 * Waivers tab. The main navigation and the dashboard link here, so this lands on that tab for the
 * requested league, the viewer's last-visited league, one being played, or their most recently
 * joined one, choosing only among leagues the viewer has an active team in (as /leaderboard does for Standings).
 */
export default async function WaiversPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}): Promise<never> {
  const { league: requestedLeagueId } = (await searchParams) ?? {};

  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?next=${encodeURIComponent('/waivers')}`);

  const league = await chooseMemberLeague(await loadMemberLeagueOptions(userId), requestedLeagueId);

  redirect(league ? `/leagues/${encodeURIComponent(league.id)}?tab=waivers` : '/dashboard');
}
