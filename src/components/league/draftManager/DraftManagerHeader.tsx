'use client';

import { PlayIcon } from '@heroicons/react/24/outline';
import type { DraftManagerState } from './useDraftManager';

/** Draft panel heading with the team, pick and roster counts. */
export function DraftManagerHeader({ manager }: { manager: DraftManagerState }) {
  const { members, rosterSize, totalDraftPicks } = manager;

  return (
    <div className="border-b border-border p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <div className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <PlayIcon className="h-4 w-4 text-primary" />
            Draft Management
          </div>
          <h2 className="text-2xl font-semibold text-foreground">Prepare the league draft room</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Set the start time, draft order, roster limits, and auto-pick behaviour before the room
            opens to league members.
          </p>
        </div>
        <div className="grid min-w-0 grid-cols-3 overflow-hidden border border-border bg-background text-center sm:min-w-80">
          <div className="border-r border-border p-3">
            <p className="text-xs font-medium text-muted-foreground">Teams</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{members.length}</p>
          </div>
          <div className="border-r border-border p-3">
            <p className="text-xs font-medium text-muted-foreground">Rounds</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{rosterSize}</p>
          </div>
          <div className="p-3">
            <p className="text-xs font-medium text-muted-foreground">Picks</p>
            <p className="mt-1 text-lg font-semibold text-foreground">{totalDraftPicks}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
