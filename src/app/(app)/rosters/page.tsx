import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { chooseMemberLeague } from '@/server/leagues/chooseMemberLeague';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Rosters | Statly' };

/**
 * Rosters are league-scoped: a team's players, claims and free agents live in the league's Roster
 * and Waivers tabs, which read Prisma. This page used to read Firestore and its Claim and Add FA
 * buttons did nothing, so it now lands on the Roster tab for the requested league, the viewer's
 * last-visited league, one being played, or their most recently joined one, choosing only among
 * leagues the viewer has an active team in.
 */
export default async function RostersPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}): Promise<never> {
  const { league: requestedLeagueId } = (await searchParams) ?? {};

  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?next=${encodeURIComponent('/rosters')}`);

  const league = await chooseMemberLeague(await loadMemberLeagueOptions(userId), requestedLeagueId);

  redirect(league ? `/leagues/${encodeURIComponent(league.id)}?tab=roster` : '/dashboard');
}
