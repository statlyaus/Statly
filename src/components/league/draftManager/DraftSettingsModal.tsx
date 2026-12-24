'use client';

import { useEffect, useId, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Play, X } from 'lucide-react';
import { DraftScheduleField } from '@/components/draft/DraftScheduleField';
import { buttonStyles, floatingStyles } from '@/components/ui/controlStyles';
import { useEscapeKey, useFocusTrap } from '@/hooks/useAccessibility';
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
    savedSettingsStatus,
  } = manager;
  // Position limit boxes showing an error; Create Draft waits until they are fixed.
  const { hasFieldErrors, reportFieldError } = useFieldErrors();
  const visualViewport = useVisualViewport(true);
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useFocusTrap<HTMLDivElement>(true);

  useEscapeKey(() => {
    if (!savingDraft) {
      setShowDraftSettings(false);
    }
  }, true);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const modalContent = (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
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
        <div className="shrink-0 border-b border-border p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Draft setup
              </p>
              <h3 id={titleId} className="heading-section mt-2 text-foreground">
                Draft settings
              </h3>
              <p
                id={descriptionId}
                className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground"
              >
                Configure the launch time, order, roster shape, and automation before the draft room
                opens.
              </p>
            </div>
            <div className="flex items-start justify-between gap-4 sm:justify-end">
              <div className="text-sm sm:text-right">
                <p className="font-medium text-foreground">{members.length} teams</p>
                <p className="text-muted-foreground">{totalDraftPicks} total picks</p>
              </div>
              <button
                type="button"
                onClick={() => setShowDraftSettings(false)}
                disabled={savingDraft}
                aria-label="Close draft settings"
                className={cn(
                  buttonStyles({ variant: 'ghost', size: 'md' }),
                  'size-11 shrink-0 px-0'
                )}
              >
                <X className="size-5" aria-hidden="true" />
              </button>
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

        <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card p-6 sm:flex-row">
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
            disabled={
              savingDraft ||
              savedSettingsStatus !== 'loaded' ||
              !draftSettings.scheduledTime ||
              hasFieldErrors
            }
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

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
}
