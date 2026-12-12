'use client';

import type { DraftManagerState } from './useDraftManager';

/** Auto-pick rules used when a team runs out of time. */
export function DraftAutoPickSection({ manager }: { manager: DraftManagerState }) {
  const { draftSettings, setDraftSettings, updateAutoPickRules } = manager;

  return (
    <section className="border border-border bg-background p-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="border border-border bg-card p-4">
          <div className="flex items-start gap-3">
            <input
              type="checkbox"
              id="autoPickEnabled"
              checked={draftSettings.autoPickRules.enabled}
              onChange={(e) => updateAutoPickRules({ enabled: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-border text-primary focus:ring-ring"
            />
            <div>
              <label htmlFor="autoPickEnabled" className="text-sm font-medium text-foreground">
                Auto-pick when clock expires
              </label>
              <p className="mt-1 text-sm text-muted-foreground">
                Keeps the draft moving when a manager misses their pick. It takes their queue first,
                then the best-rated player, and skips positions their team has already filled.
              </p>
            </div>
          </div>
        </div>

        {/* Enable Reminders */}
        <div className="border border-border bg-card p-4">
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
      </div>
    </section>
  );
}
