'use client';

import { useId } from 'react';
import { WholeNumberField } from '@/components/ui/WholeNumberField';
import { maxPositionLimit, POSITION_LIMIT_KEYS } from '@/lib/draftSettings';
import { POSITION_LIMIT_LABELS } from './leagueSettingsNormalize';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** Position limits, locked once the draft structure is. */
export function LeagueRosterSettingsSection({ form }: { form: LeagueSettingsForm }) {
  const titleId = useId();
  const { settings, updatePositionLimit, draftStructureLock, reportFieldError } = form;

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
          <WholeNumberField
            key={key}
            id={`league-position-${key}`}
            label={POSITION_LIMIT_LABELS[key]}
            min={0}
            max={maxPositionLimit(key)}
            value={settings.roster.positionLimits[key]}
            disabled={Boolean(draftStructureLock)}
            onValueChange={(value) => updatePositionLimit(key, value)}
            onErrorChange={reportFieldError}
            inputClassName="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
          />
        ))}
      </div>
    </section>
  );
}
