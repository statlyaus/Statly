import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { NotLeagueMember } from '@/components/league/NotLeagueMember';
import { getLeagueSettingsAccess, isLeaguePreDraft } from '@/components/league/leagueTabModel';
import { loadAuthorizedLeagueDetail } from '@/server/leagues/leagueDetail';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';
import { loadAuthorizedLeagueTradeDigest } from '@/server/leagues/trades/tradeReadModel';

import SocialPageClient from './SocialPageClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) return { title: 'League social' };
  const result = await loadAuthorizedLeagueDetail(id, userId);
  return {
    title: result.ok && result.league?.name ? `${result.league.name} social` : 'League social',
  };
}

export default async function LeagueSocialPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; post?: string }>;
}) {
  const [{ id }, query, userId] = await Promise.all([
    params,
    searchParams,
    getAuthenticatedUserIdFromServerContext(),
  ]);
  if (!userId) redirect(`/login?next=${encodeURIComponent(`/leagues/${id}/social`)}`);

  const result = await loadAuthorizedLeagueDetail(id, userId);
  if (!result.ok && (result.status === 403 || result.status === 404)) {
    return <NotLeagueMember leagues={await loadMemberLeagueOptions(userId)} />;
  }
  if (!result.ok) throw new Error('League social could not be loaded.');
  if (!result.league) notFound();

  // The badge is a hint, so the page opens without it when the count cannot be read.
  const tradeDigest = await loadAuthorizedLeagueTradeDigest({ leagueId: id, userId }).catch(
    () => null
  );

  return (
    <SocialPageClient
      leagueId={id}
      leagueName={result.league.name}
      preDraft={isLeaguePreDraft(result.league)}
      settingsAccess={getLeagueSettingsAccess(
        result.league,
        result.members.find((member) => member.userId === userId),
        userId
      )}
      tradeBadgeCount={tradeDigest?.actionRequired}
      userId={userId}
      initialView={query.view === 'board' || query.view === 'activity' ? query.view : 'chat'}
      initialPostId={query.post}
    />
  );
}
