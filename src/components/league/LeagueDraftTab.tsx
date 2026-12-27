'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { League, LeagueMember } from '@/types/leagues';
import { buttonStyles } from '@/components/ui/controlStyles';
import { LeagueKeepersPanel } from './LeagueKeepersPanel';
import { DraftManager } from './leagueTabPanels';

interface LeagueDraftTabProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
  onOpenPlayersResearch?: () => void;
}

/** Draft tab: the readiness card with the draft room link, then the draft manager. */
export function LeagueDraftTab({
  league,
  members,
  currentUserId,
  onOpenPlayersResearch,
}: LeagueDraftTabProps) {
  const router = useRouter();
  const draftReadiness = league.draftReadiness ?? null;
  const isDraftComplete =
    draftReadiness?.status === 'completed' ||
    draftReadiness?.lifecycle.isComplete === true ||
    league.status === 'completed';
  const draftRoomPath =
    !isDraftComplete && draftReadiness?.draftId && draftReadiness.lifecycle.canEnterRoom
      ? `/drafts/${draftReadiness.draftId}`
      : null;

  return (
    <div className="space-y-4">
      {draftReadiness && (
        <div className="border border-border bg-card p-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="heading-card text-foreground">
                {draftRoomPath ? 'Draft room ready' : 'Draft setup status'}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {draftRoomPath
                  ? draftReadiness.lifecycle.isRunning
                    ? 'The draft is live now.'
                    : 'The lobby is available for this league.'
                  : (draftReadiness.blockers[0]?.message ??
                    'Save draft settings to prepare the draft room.')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {draftRoomPath && (
                <button
                  type="button"
                  onClick={() => router.push(draftRoomPath)}
                  className={buttonStyles({ variant: 'primary' })}
                >
                  Enter draft room
                </button>
              )}
              {!isDraftComplete && onOpenPlayersResearch && (
                <button type="button" onClick={onOpenPlayersResearch} className={buttonStyles()}>
                  Research players
                </button>
              )}
              {!isDraftComplete && (
                <Link
                  href={`/drafts/practice?leagueId=${encodeURIComponent(league.id)}`}
                  className={buttonStyles()}
                >
                  Practice mock draft
                </Link>
              )}
            </div>
          </div>
          {!draftRoomPath && draftReadiness.blockers.length > 1 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {draftReadiness.blockers.slice(1).map((blocker) => (
                <li key={blocker.id ?? `${blocker.code}:${blocker.message}`}>{blocker.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <LeagueKeepersPanel leagueId={league.id} currentUserId={currentUserId} />
      <DraftManager
        league={league}
        members={members}
        currentUserId={currentUserId}
        onDraftCreated={(draftId) => router.push(`/drafts/${draftId}`)}
        onJoinDraftRoom={(draftId) => router.push(`/drafts/${draftId}`)}
      />
    </div>
  );
}
