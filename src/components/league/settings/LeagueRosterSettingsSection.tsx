'use client';

import { useId } from 'react';
import { POSITION_LIMIT_KEYS } from '@/lib/draftSettings';
import { POSITION_LIMIT_LABELS } from './leagueSettingsNormalize';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** Position limits, locked once the draft structure is. */
export function LeagueRosterSettingsSection({ form }: { form: LeagueSettingsForm }) {
  const titleId = useId();
  const { settings, updatePositionLimit, draftStructureLock } = form;

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby={titleId}>
      <h3 id={titleId} className="text-base font-semibold text-foreground">
        Roster settings
      </h3>
      {draftStructureLock && (
        <p className="mt-1 text-sm text-muted-foreground">{draftStructureLock}</p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {POSITION_LIMIT_KEYS.map((key) => (
          <label key={key} className="flex flex-col gap-2 text-sm font-medium text-foreground">
            {POSITION_LIMIT_LABELS[key]}
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={key === 'BENCH' ? 20 : 30}
              value={settings.roster.positionLimits[key]}
              disabled={Boolean(draftStructureLock)}
              onChange={(event) =>
                updatePositionLimit(key, Number.parseInt(event.target.value, 10) || 0)
              }
              className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
            />
          </label>
        ))}
      </div>
    </section>
  );
}
