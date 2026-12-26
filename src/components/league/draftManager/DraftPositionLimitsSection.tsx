'use client';

import { useId } from 'react';
import { fieldStyles } from '@/components/ui/controlStyles';
import {
  DEFAULT_OVERNIGHT_PAUSE_WINDOW,
  isValidOvernightHour,
  OVERNIGHT_HOUR_OPTIONS,
} from '@/lib/draftQuietHours';
import { isSlowDraftPickSeconds, TIME_PER_PICK_OPTIONS } from '@/lib/draftSettings';
import type { DraftManagerState } from './useDraftManager';

/** Draft type, pick timer, pick order and reminder settings. */
export function DraftPositionLimitsSection({ manager }: { manager: DraftManagerState }) {
  const titleId = useId();
  const { draftSettings, setDraftSettings } = manager;
  const isSlowDraft = isSlowDraftPickSeconds(draftSettings.timePerPick);
  const hasQuietHours =
    isValidOvernightHour(draftSettings.overnightPauseStartHour) &&
    isValidOvernightHour(draftSettings.overnightPauseEndHour);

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
            onChange={(e) => {
              const nextSeconds = parseInt(e.target.value, 10);
              setDraftSettings((prev) => ({
                ...prev,
                timePerPick: nextSeconds,
                ...(isSlowDraftPickSeconds(nextSeconds)
                  ? {}
                  : { overnightPauseStartHour: null, overnightPauseEndHour: null }),
              }));
            }}
            className={fieldStyles()}
          >
            {TIME_PER_PICK_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {isSlowDraft && (
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Slow draft — coaches draft asynchronously across the day.
            </p>
          )}
        </div>
      </div>

      {isSlowDraft && (
        <div className="mt-4 border-t border-border pt-4">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={hasQuietHours}
              onChange={(event) => {
                if (event.target.checked) {
                  setDraftSettings((prev) => ({
                    ...prev,
                    overnightPauseStartHour: DEFAULT_OVERNIGHT_PAUSE_WINDOW.startHour,
                    overnightPauseEndHour: DEFAULT_OVERNIGHT_PAUSE_WINDOW.endHour,
                  }));
                } else {
                  setDraftSettings((prev) => ({
                    ...prev,
                    overnightPauseStartHour: null,
                    overnightPauseEndHour: null,
                  }));
                }
              }}
            />
            Pause slow-draft clock overnight ({draftSettings.timeZone})
          </label>
          {hasQuietHours && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
                Pause from
                <select
                  value={draftSettings.overnightPauseStartHour as number}
                  onChange={(event) =>
                    setDraftSettings((prev) => ({
                      ...prev,
                      overnightPauseStartHour: parseInt(event.target.value, 10),
                    }))
                  }
                  className={fieldStyles()}
                >
                  {OVERNIGHT_HOUR_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      disabled={option.value === draftSettings.overnightPauseEndHour}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
                Resume at
                <select
                  value={draftSettings.overnightPauseEndHour as number}
                  onChange={(event) =>
                    setDraftSettings((prev) => ({
                      ...prev,
                      overnightPauseEndHour: parseInt(event.target.value, 10),
                    }))
                  }
                  className={fieldStyles()}
                >
                  {OVERNIGHT_HOUR_OPTIONS.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      disabled={option.value === draftSettings.overnightPauseStartHour}
                    >
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
