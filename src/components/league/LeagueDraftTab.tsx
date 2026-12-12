'use client';

import { useRouter } from 'next/navigation';
import type { League, LeagueMember } from '@/types/leagues';
import { buttonStyles } from '@/components/ui/controlStyles';
import { DraftManager } from './leagueTabPanels';

interface LeagueDraftTabProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
}

/** Draft tab: the readiness card with the draft room link, then the draft manager. */
export function LeagueDraftTab({ league, members, currentUserId }: LeagueDraftTabProps) {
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
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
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
            {draftRoomPath && (
              <button
                type="button"
                onClick={() => router.push(draftRoomPath)}
                className={buttonStyles({ variant: 'primary' })}
              >
                Enter draft room
              </button>
            )}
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
