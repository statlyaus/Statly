'use client';

import { Calendar, CheckCircle2, Settings, AlertTriangle } from 'lucide-react';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { formatOvernightPauseWindow, normalizeOvernightPauseWindow } from '@/lib/draftQuietHours';
import { formatPickClock, isSlowDraftPickSeconds } from '@/lib/draftSettings';
import type { DraftManagerState } from './useDraftManager';

/** Readiness checklist and the button that opens draft settings. */
export function DraftSetupChecklist({ manager }: { manager: DraftManagerState }) {
  const {
    setShowDraftSettings,
    isCommissioner,
    hasEnoughMembers,
    canCreateDraft,
    readinessItems,
    draftSettings,
    savedSettingsStatus,
    retrySavedSettings,
  } = manager;

  const formatLabel = draftSettings.draftType === 'linear' ? 'Linear draft' : 'Snake draft';
  const quietWindowLabel = isSlowDraftPickSeconds(draftSettings.timePerPick)
    ? formatOvernightPauseWindow(
        normalizeOvernightPauseWindow(
          draftSettings.overnightPauseStartHour,
          draftSettings.overnightPauseEndHour
        )
      )
    : null;
  const pickClockLabel = quietWindowLabel
    ? `${formatPickClock(draftSettings.timePerPick)} · overnight pause ${quietWindowLabel}`
    : formatPickClock(draftSettings.timePerPick);
  const autoPickLabel = 'Queue first, then best available';
  const draftOrderLabel =
    draftSettings.pickOrder === 'manual'
      ? 'Manual commissioner order'
      : 'Randomised unless changed';

  return (
    <div className="grid gap-6 border-t border-border p-6 max-md:p-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {/* Prerequisites Check */}
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {readinessItems.map((item) => (
            <div key={item.label} className="border-t border-border pt-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">{item.label}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
                </div>
                {item.complete ? (
                  <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
                ) : (
                  <AlertTriangle
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-destructive-text"
                  />
                )}
              </div>
              {!item.complete && (
                <p className="mt-3 text-xs font-medium text-destructive-text">
                  {item.incompleteLabel}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="border-t border-border pt-4">
          <div className="flex items-center gap-2">
            <Settings aria-hidden="true" className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-foreground">Draft setup preview</h3>
          </div>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Draft format</p>
              <p className="font-medium text-foreground">{formatLabel}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Pick clock</p>
              <p className="font-medium text-foreground">{pickClockLabel}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Auto-pick</p>
              <p className="font-medium text-foreground">{autoPickLabel}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Draft order</p>
              <p className="font-medium text-foreground">{draftOrderLabel}</p>
            </div>
          </div>
        </div>
      </div>

      <aside className="border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <p className="text-sm font-semibold text-foreground">Next step</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Review the schedule and commissioner settings, then create the draft room for league
          members.
        </p>

        {/* Create Draft Button */}
        {canCreateDraft && savedSettingsStatus === 'failed' && (
          <div className={alertStyles({ tone: 'error', className: 'mt-4 space-y-3 p-4 text-sm' })}>
            <p role="alert">
              Your saved draft settings did not load, so this page shows the defaults. Load them
              before you create the draft.
            </p>
            <button type="button" onClick={retrySavedSettings} className={buttonStyles()}>
              Try again
            </button>
          </div>
        )}
        {canCreateDraft && savedSettingsStatus !== 'failed' && (
          <button
            type="button"
            onClick={() => setShowDraftSettings(true)}
            disabled={savedSettingsStatus === 'loading'}
            className={buttonStyles({ variant: 'primary', className: 'mt-4 w-full' })}
          >
            <Calendar aria-hidden="true" className="size-5" />
            <span>Prepare draft settings</span>
          </button>
        )}
        {canCreateDraft && savedSettingsStatus === 'loading' && (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            Loading your saved draft settings. You can create the draft once they are here.
          </p>
        )}

        {!canCreateDraft && (
          <div className="mt-4">
            <span className="text-sm text-muted-foreground">
              {!isCommissioner
                ? 'Only a league commissioner can create a draft'
                : !hasEnoughMembers
                  ? 'Need at least 4 members to create a draft'
                  : 'Draft requirements not met'}
            </span>
          </div>
        )}
      </aside>
    </div>
  );
}
