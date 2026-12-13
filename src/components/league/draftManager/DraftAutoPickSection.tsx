'use client';

import { useId } from 'react';
import type { DraftManagerState } from './useDraftManager';

/** What happens when a team runs out of time (always auto-pick), and draft reminders. */
export function DraftAutoPickSection({ manager }: { manager: DraftManagerState }) {
  const titleId = useId();
  const { draftSettings, setDraftSettings } = manager;

  return (
    <section className="border border-border bg-background p-5" aria-labelledby={titleId}>
      <h4 id={titleId} className="text-base font-semibold text-foreground">
        Auto-pick and reminders
      </h4>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-foreground">Auto-pick when clock expires</p>
          <p className="mt-1 text-sm text-muted-foreground">
            The draft always picks for a manager whose clock runs out, so nobody can stall it. It
            takes their queue first, then the best-rated player, and skips positions their team has
            already filled.
          </p>
        </div>

        {/* Enable Reminders */}
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            id="reminders"
            checked={draftSettings.enableReminders}
            onChange={(e) =>
              setDraftSettings((prev) => ({
                ...prev,
                enableReminders: e.target.checked,
              }))
            }
            className="mt-1 h-4 w-4 rounded border-border text-primary focus:ring-ring"
          />
          <div>
            <label htmlFor="reminders" className="text-sm font-medium text-foreground">
              Post draft reminders in league activity
            </label>
            <p className="mt-1 text-sm text-muted-foreground">
              Within a day of the draft, and again under 2 hours before it starts.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
