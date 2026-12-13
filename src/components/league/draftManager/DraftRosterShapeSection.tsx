'use client';

import { useId } from 'react';
import { POSITION_LIMIT_LABELS } from '@/components/league/settings/leagueSettingsNormalize';
import { WholeNumberField } from '@/components/ui/WholeNumberField';
import { maxPositionLimit, POSITION_LIMIT_KEYS } from '@/lib/draftSettings';
import type { DraftManagerState } from './useDraftManager';

/** Per-position roster limits. `onFieldError` hears when a box shows or clears an error. */
export function DraftRosterShapeSection({
  manager,
  onFieldError,
}: {
  manager: DraftManagerState;
  onFieldError?: (id: string, error: string | null) => void;
}) {
  const titleId = useId();
  const { draftSettings, updatePositionLimit, rosterSize, benchSize } = manager;

  return (
    <section className="border border-border bg-background p-5" aria-labelledby={titleId}>
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 id={titleId} className="text-base font-semibold text-foreground">
            Position limits
          </h4>
          <p className="mt-1 text-sm text-muted-foreground">
            Set how many players each team drafts by line.
          </p>
        </div>
        <p className="text-sm font-medium text-foreground">
          {rosterSize} spots, {benchSize} bench
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {POSITION_LIMIT_KEYS.map((key) => (
          <WholeNumberField
            key={key}
            id={`position-${key}`}
            label={POSITION_LIMIT_LABELS[key]}
            min={0}
            max={maxPositionLimit(key)}
            value={draftSettings.positionLimits[key]}
            onValueChange={(value) => updatePositionLimit(key, value)}
            onErrorChange={onFieldError}
            className="flex flex-col"
            labelClassName="block text-xs font-semibold text-muted-foreground"
            inputClassName="mt-1 w-full rounded-cut border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring"
          />
        ))}
      </div>
    </section>
  );
}
