'use client';

import Link from 'next/link';
import { badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import { formatOvernightPauseWindow, normalizeOvernightPauseWindow } from '@/lib/draftQuietHours';
import { formatPickClock, isSlowDraftPickSeconds } from '@/lib/draftSettings';
import { summariseDraft } from './draftStatusSummary';
import type { DraftManagerState } from './useDraftManager';

/** Where the league's draft is up to, what to do next, and its team, round and pick counts. */
export function DraftManagerHeader({ manager }: { manager: DraftManagerState }) {
  const {
    league,
    members,
    draftRounds,
    totalDraftPicks,
    existingDraft,
    draftReadiness,
    draftSettings,
    isCommissioner,
    joinDraftRoom,
    onOpenPlayersResearch,
  } = manager;
  const { state, draftId, badge, badgeTone, title, detail, blockers } = summariseDraft({
    draft: existingDraft,
    readiness: draftReadiness,
    isCommissioner,
    timeZone: draftSettings.timeZone,
  });
  const beforeStart = state === 'none' || state === 'scheduled';
  const quietWindowLabel = isSlowDraftPickSeconds(draftSettings.timePerPick)
    ? formatOvernightPauseWindow(
        normalizeOvernightPauseWindow(
          draftSettings.overnightPauseStartHour,
          draftSettings.overnightPauseEndHour
        )
      )
    : null;
  const leaguePath = `/leagues/${encodeURIComponent(league.id)}`;

  return (
    <div className="p-6 max-md:p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <span className={badgeStyles({ tone: badgeTone, className: 'mb-3' })}>{badge}</span>
          <h2 className="heading-section text-foreground">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{detail}</p>
          {state !== 'none' && state !== 'completed' && (
            <p className="mt-1 text-sm text-muted-foreground">
              Pick clock: {formatPickClock(draftSettings.timePerPick)}
              {quietWindowLabel ? ` · overnight pause ${quietWindowLabel}` : ''}
            </p>
          )}
          {blockers.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {blockers.map((blocker) => (
                <li key={blocker.id ?? `${blocker.code}:${blocker.message}`}>{blocker.message}</li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {state === 'completed' && draftId && (
              <>
                <Link
                  href={`/drafts/history/${encodeURIComponent(draftId)}`}
                  className={buttonStyles({ variant: 'primary' })}
                >
                  See the draft results
                </Link>
                <Link href={`${leaguePath}?tab=lineup`} className={buttonStyles()}>
                  Go to My Team
                </Link>
              </>
            )}
            {state !== 'none' && state !== 'completed' && (
              <button
                type="button"
                onClick={joinDraftRoom}
                className={buttonStyles({ variant: 'primary' })}
              >
                Enter draft room
              </button>
            )}
            {beforeStart && onOpenPlayersResearch && (
              <button type="button" onClick={onOpenPlayersResearch} className={buttonStyles()}>
                Research players
              </button>
            )}
            {beforeStart && (
              <Link
                href={`/drafts/practice?leagueId=${encodeURIComponent(league.id)}`}
                className={buttonStyles()}
              >
                Practice mock draft
              </Link>
            )}
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-3 text-center sm:min-w-80">
          <div className="border-r border-border p-3">
            <p className="text-xs font-medium text-muted-foreground">Teams</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{members.length}</p>
          </div>
          <div className="border-r border-border p-3">
            <p className="text-xs font-medium text-muted-foreground">Rounds</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{draftRounds}</p>
          </div>
          <div className="p-3">
            <p className="text-xs font-medium text-muted-foreground">Picks</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{totalDraftPicks}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
