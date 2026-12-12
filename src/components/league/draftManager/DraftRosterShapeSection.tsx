'use client';

import { useId } from 'react';
import { POSITION_LIMIT_KEYS } from '@/lib/draftSettings';
import type { DraftManagerState } from './useDraftManager';

/** Per-position roster limits. */
export function DraftRosterShapeSection({ manager }: { manager: DraftManagerState }) {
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
          <div key={key}>
            <label
              htmlFor={`position-${key}`}
              className="block text-xs font-semibold uppercase text-muted-foreground"
            >
              {key}
            </label>
            <input
              id={`position-${key}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={key === 'BENCH' ? 20 : 30}
              value={draftSettings.positionLimits[key]}
              onChange={(e) => updatePositionLimit(key, e.target.value)}
              className="mt-1 w-full rounded-cut border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        ))}
      </div>
    </section>
  );
}
