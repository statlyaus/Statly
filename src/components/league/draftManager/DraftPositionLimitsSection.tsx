'use client';

import { useId } from 'react';
import { fieldStyles } from '@/components/ui/controlStyles';
import { isSlowDraftPickSeconds, TIME_PER_PICK_OPTIONS } from '@/lib/draftSettings';
import type { DraftManagerState } from './useDraftManager';

/** Draft type, pick timer, pick order and reminder settings. */
export function DraftPositionLimitsSection({ manager }: { manager: DraftManagerState }) {
  const titleId = useId();
  const { draftSettings, setDraftSettings } = manager;

  return (
    <section className="border border-border bg-background p-5" aria-labelledby={titleId}>
      <div className="mb-4">
        <h4 id={titleId} className="heading-card text-foreground">
          Format and clock
        </h4>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose the draft style and how long each team has on the clock.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Draft type */}
        <div>
          <label htmlFor="draftType" className="mb-1 block text-sm font-medium text-foreground">
            Draft type
          </label>
          <select
            id="draftType"
            value={draftSettings.draftType}
            onChange={(e) =>
              setDraftSettings((prev) => ({
                ...prev,
                draftType: e.target.value as 'snake' | 'linear',
              }))
            }
            className={fieldStyles()}
          >
            <option value="snake">Snake draft</option>
            <option value="linear">Linear draft</option>
          </select>
        </div>

        {/* Time per pick */}
        <div>
          <label htmlFor="timePerPick" className="mb-1 block text-sm font-medium text-foreground">
            Time per pick
          </label>
          <select
            id="timePerPick"
            value={draftSettings.timePerPick}
            onChange={(e) =>
              setDraftSettings((prev) => ({
                ...prev,
                timePerPick: parseInt(e.target.value),
              }))
            }
            className={fieldStyles()}
          >
            {TIME_PER_PICK_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {isSlowDraftPickSeconds(draftSettings.timePerPick) && (
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Slow draft — coaches draft asynchronously across the day. Commissioners can pause the
              clock overnight in the draft room.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
