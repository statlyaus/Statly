'use client';

import { useRouter } from 'next/navigation';
import type { League, LeagueMember } from '@/types/leagues';
import { LeagueKeepersPanel } from './LeagueKeepersPanel';
import { DraftManager } from './leagueTabPanels';

interface LeagueDraftTabProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
  onOpenPlayersResearch?: () => void;
}

/** Draft tab: where the draft is up to and its setup, then keepers. */
export function LeagueDraftTab({
  league,
  members,
  currentUserId,
  onOpenPlayersResearch,
}: LeagueDraftTabProps) {
  const router = useRouter();

  return (
    <div className="space-y-4">
      <DraftManager
        league={league}
        members={members}
        currentUserId={currentUserId}
        onOpenPlayersResearch={onOpenPlayersResearch}
        onDraftCreated={(draftId) => router.push(`/drafts/${draftId}`)}
        onJoinDraftRoom={(draftId) => router.push(`/drafts/${draftId}`)}
      />
      <LeagueKeepersPanel leagueId={league.id} currentUserId={currentUserId} />
    </div>
  );
}
