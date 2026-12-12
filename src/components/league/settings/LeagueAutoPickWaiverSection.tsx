'use client';

import { useId } from 'react';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** Auto-pick switch, and the FAAB budget (waivers are otherwise rolling priority). */
export function LeagueAutoPickWaiverSection({ form }: { form: LeagueSettingsForm }) {
  const titleId = useId();
  const { settings, setSettings, updateAutoPickRules } = form;

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby={titleId}>
      <h3 id={titleId} className="text-base font-semibold text-foreground">
        Auto-pick and waivers
      </h3>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <label className="flex min-h-10 items-center gap-3 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={settings.draft.autoPickRules.enabled}
            onChange={(event) => updateAutoPickRules({ enabled: event.target.checked })}
            className="size-4 rounded border-border text-brand-bar focus:ring-brand-bar"
          />
          Enable Auto-Pick
        </label>
        <p className="text-sm text-muted-foreground">
          Auto-pick takes the manager&apos;s queue first, then the best-rated player, and skips
          positions their team has already filled.
        </p>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          FAAB budget
          <input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            placeholder="Off"
            disabled={settings.format.leagueFormat === 'BLOODSUCKER'}
            value={settings.waiver.faabBudget ?? ''}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                waiver: {
                  ...current.waiver,
                  // Empty means FAAB off; the API rejects anything that is not a whole number of at least 1.
                  faabBudget:
                    event.target.value === '' ? null : Number.parseInt(event.target.value, 10),
                },
              }))
            }
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          />
          <span className="text-xs font-normal text-muted-foreground">
            Leave blank to use waiver priority order.
          </span>
        </label>
      </div>
    </section>
  );
}
