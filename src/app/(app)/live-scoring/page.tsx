import type { Metadata } from 'next';

import { LeagueMatchupsPanel } from '@/components/league/matchups/LeagueMatchupsPanel';
import { LeagueToolPage } from '@/components/league/tools/LeagueToolPage';
import { prisma } from '@/lib/prisma';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Live scoring' };

/** The league page's Matchups tab, with the same viewer and league time. */
async function LiveScoring({ leagueId, userId }: { leagueId: string; userId: string }) {
  const [access, settings] = await Promise.all([
    getLeagueMembershipAccess(leagueId, userId),
    prisma.leagueSettings.findFirst({
      where: { league: { id: leagueId } },
      select: { timeZone: true },
    }),
  ]);
  return (
    <LeagueMatchupsPanel
      leagueId={leagueId}
      currentUserId={userId}
      viewerMemberId={access.memberId}
      timeZone={settings?.timeZone}
    />
  );
}

export default async function LiveScoringPage({
  searchParams,
}: {
  searchParams?: Promise<{ league?: string }>;
}) {
  const { league: requestedLeagueId } = (await searchParams) ?? {};

  return (
    <LeagueToolPage
      path="/live-scoring"
      title="Live Scoring"
      description="This round's category head-to-head matchups"
      requestedLeagueId={requestedLeagueId}
    >
      {({ league, userId }) => <LiveScoring key={league.id} leagueId={league.id} userId={userId} />}
    </LeagueToolPage>
  );
}
