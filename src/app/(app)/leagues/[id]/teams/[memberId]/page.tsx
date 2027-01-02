import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { getLeagueSettingsAccess, isLeaguePreDraft } from '@/components/league/leagueTabModel';
import { NotLeagueMember } from '@/components/league/NotLeagueMember';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadAuthorizedLeagueDetail } from '@/server/leagues/leagueDetail';
import { loadAuthorizedStandings } from '@/server/leagues/leagueTabData';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';
import { loadAuthorizedLeagueTeamRoster } from '@/server/leagues/teamRosterReadModel';
import { loadAuthorizedLeagueTradeDigest } from '@/server/leagues/trades/tradeReadModel';

import LeagueTeamPageClient from './LeagueTeamPageClient';

export const metadata: Metadata = { title: 'Team' };
export const dynamic = 'force-dynamic';

export default async function LeagueTeamPage({
  params,
}: {
  params: Promise<{ id: string; memberId: string }>;
}): Promise<React.ReactElement> {
  const { id: leagueId, memberId } = await params;
  const userId = await getAuthenticatedUserIdFromServerContext();
  const team = await loadAuthorizedLeagueTeamRoster({ leagueId, memberId, viewerUserId: userId });

  if (!team.ok && team.status === 'forbidden' && userId) {
    return <NotLeagueMember leagues={await loadMemberLeagueOptions(userId)} />;
  }
  if (!team.ok || !userId) notFound();
  // A coach's own team has its own page, where it can be changed.
  if (team.roster.isYours) redirect(`/leagues/${encodeURIComponent(leagueId)}?tab=lineup`);

  const [detail, tradeDigest, standings] = await Promise.all([
    loadAuthorizedLeagueDetail(leagueId, userId),
    // The badge and the band's ladder place are extras, so the page opens without them.
    loadAuthorizedLeagueTradeDigest({ leagueId, userId }).catch(() => null),
    loadAuthorizedStandings({ leagueId, userId }).catch((error: unknown) => {
      console.error('Failed to load league standings', {
        leagueId,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }),
  ]);
  if (!detail.ok) throw new Error('This team could not be loaded.');
  if (!detail.league) notFound();

  return (
    <LeagueTeamPageClient
      league={detail.league}
      members={detail.members}
      userId={userId}
      viewedTeam={{
        memberId: team.roster.memberId,
        teamName: team.roster.teamName,
        coachName: detail.members.find((member) => member.id === team.roster.memberId)?.managerName,
      }}
      standings={standings}
      preDraft={isLeaguePreDraft(detail.league)}
      settingsAccess={getLeagueSettingsAccess(
        detail.league,
        detail.members.find((member) => member.userId === userId),
        userId
      )}
      tradeBadgeCount={tradeDigest?.actionRequired}
    />
  );
}
