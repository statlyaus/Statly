'use client';

import {
  CalendarIcon,
  CheckCircleIcon,
  CogIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { buttonStyles } from '@/components/ui/controlStyles';
import type { DraftManagerState } from './useDraftManager';

/** Readiness checklist and the button that opens draft settings. */
export function DraftSetupChecklist({ manager }: { manager: DraftManagerState }) {
  const { setShowDraftSettings, isCommissioner, hasEnoughMembers, canCreateDraft, readinessItems } =
    manager;

  return (
    <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {/* Prerequisites Check */}
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {readinessItems.map((item) => (
            <div key={item.label} className="border border-border bg-background p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">{item.label}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
                </div>
                {item.complete ? (
                  <CheckCircleIcon className="h-5 w-5 shrink-0 text-primary" />
                ) : (
                  <ExclamationTriangleIcon className="h-5 w-5 shrink-0 text-destructive-text" />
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

        <div className="border border-border bg-background p-4">
          <div className="flex items-center gap-2">
            <CogIcon className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-foreground">Draft setup preview</h3>
          </div>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Default format</p>
              <p className="font-medium text-foreground">Snake draft</p>
            </div>
            <div>
              <p className="text-muted-foreground">Pick clock</p>
              <p className="font-medium text-foreground">2 minutes per pick</p>
            </div>
            <div>
              <p className="text-muted-foreground">Auto-pick</p>
              <p className="font-medium text-foreground">Queue first, then best available</p>
            </div>
            <div>
              <p className="text-muted-foreground">Draft order</p>
              <p className="font-medium text-foreground">Randomised unless changed</p>
            </div>
          </div>
        </div>
      </div>

      <aside className="border border-border bg-muted/30 p-4">
        <p className="text-sm font-semibold text-foreground">Next step</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Review the schedule and commissioner settings, then create the draft room for league
          members.
        </p>

        {/* Create Draft Button */}
        {canCreateDraft && (
          <button
            type="button"
            onClick={() => setShowDraftSettings(true)}
            className={buttonStyles({ variant: 'primary', className: 'mt-4 w-full' })}
          >
            <CalendarIcon className="size-5" />
            <span>Prepare draft settings</span>
          </button>
        )}

        {!canCreateDraft && (
          <div className="mt-4 border border-border bg-background p-3 text-center">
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
