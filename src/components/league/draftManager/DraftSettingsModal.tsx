'use client';

import type { CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Play } from 'lucide-react';
import { DraftScheduleField } from '@/components/draft/DraftScheduleField';
import { buttonStyles, floatingStyles } from '@/components/ui/controlStyles';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/Spinner';
import { useFieldErrors } from '@/components/ui/WholeNumberField';
import { getMinimumDraftStartDate } from '../draftManagerHelpers';
import { DraftAutoPickSection } from './DraftAutoPickSection';
import { DraftOrderSection } from './DraftOrderSection';
import { DraftPositionLimitsSection } from './DraftPositionLimitsSection';
import { DraftRosterShapeSection } from './DraftRosterShapeSection';
import type { DraftManagerState } from './useDraftManager';

/** Draft settings dialog: schedule, rules, order, roster shape and auto-pick. */
export function DraftSettingsModal({ manager }: { manager: DraftManagerState }) {
  const {
    members,
    setShowDraftSettings,
    savingDraft,
    draftSettings,
    updateDraftSchedule,
    createDraft,
    draftSchedule,
    totalDraftPicks,
  } = manager;
  // Position limit boxes showing an error; Create Draft waits until they are fixed.
  const { hasFieldErrors, reportFieldError } = useFieldErrors();
  const visualViewport = useVisualViewport(true);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        style={
          visualViewport.height !== null
            ? ({
                '--vv-modal-max-h': `${Math.round(visualViewport.height * 0.92)}px`,
              } as CSSProperties)
            : undefined
        }
        className={cn(
          floatingStyles(),
          'flex max-h-[var(--vv-modal-max-h,92dvh)] w-full max-w-5xl flex-col overflow-hidden'
        )}
      >
        <div className="border-b border-border p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Draft setup
              </p>
              <h3 className="mt-2 text-2xl font-semibold text-foreground">Draft settings</h3>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Configure the launch time, order, roster shape, and automation before the draft room
                opens.
              </p>
            </div>
            <div className="text-sm sm:text-right">
              <p className="font-medium text-foreground">{members.length} teams</p>
              <p className="text-muted-foreground">{totalDraftPicks} total picks</p>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
          <DraftScheduleField
            value={draftSchedule}
            onChange={updateDraftSchedule}
            heading="Draft start time"
            description="Set the league-local time when the draft room should open."
            allowUnscheduled={false}
            minimumInstant={getMinimumDraftStartDate()}
          />

          <DraftPositionLimitsSection manager={manager} />

          <DraftOrderSection manager={manager} />

          <DraftRosterShapeSection manager={manager} onFieldError={reportFieldError} />

          <DraftAutoPickSection manager={manager} />
        </div>

        <div className="flex flex-col gap-3 border-t border-border bg-card p-6 sm:flex-row">
          <button
            type="button"
            onClick={() => setShowDraftSettings(false)}
            disabled={savingDraft}
            className={buttonStyles({ className: 'flex-1' })}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={createDraft}
            disabled={savingDraft || !draftSettings.scheduledTime || hasFieldErrors}
            className={buttonStyles({ variant: 'primary', className: 'flex-1' })}
          >
            {savingDraft ? (
              <>
                <Spinner size="sm" inherit />
                <span>Creating...</span>
              </>
            ) : (
              <>
                <Play aria-hidden="true" className="size-5" />
                <span>Create Draft</span>
              </>
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
