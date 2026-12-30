import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { chooseMemberLeague } from '@/server/leagues/chooseMemberLeague';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Standings | Statly' };

/**
 * Retired route: the Ladder tool showed the same panel as a league's Standings tab. Old bookmarks
 * land on that tab for the requested league, the viewer's last-visited league, one being
 * played, or their most recently joined one, choosing only among leagues the viewer has an active team in, as the Tools
 * pages did.
 */
export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}): Promise<never> {
  const { league: requestedLeagueId } = (await searchParams) ?? {};

  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?next=${encodeURIComponent('/leaderboard')}`);

  const league = await chooseMemberLeague(await loadMemberLeagueOptions(userId), requestedLeagueId);

  redirect(league ? `/leagues/${encodeURIComponent(league.id)}?tab=standings` : '/dashboard');
}
