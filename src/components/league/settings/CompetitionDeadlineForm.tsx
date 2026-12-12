'use client';

import { buttonStyles } from '@/components/ui/controlStyles';
import type { CompetitionSnapshot } from './competitionSettingsModel';
import type { CompetitionSettingsState } from './useCompetitionSettings';

/** Sets a round-wide fallback lineup deadline after publication. */
export function CompetitionDeadlineForm({
  settings,
  snapshot,
}: {
  settings: CompetitionSettingsState;
  snapshot: CompetitionSnapshot;
}) {
  const {
    isSaving,
    fallbackRound,
    setFallbackRound,
    fallbackLockAt,
    setFallbackLockAt,
    saveFallbackDeadline,
  } = settings;

  return (
    <div className="grid gap-3 border border-border p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
      <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
        Round-wide fallback deadline
        <select
          value={fallbackRound}
          onChange={(event) => setFallbackRound(event.target.value)}
          className="h-10 rounded-md border border-border bg-field px-3"
        >
          <option value="">Choose round</option>
          {snapshot.rounds
            .filter((competitionRound) => competitionRound.status !== 'NO_MATCHUP')
            .map((competitionRound) => (
              <option key={competitionRound.id} value={competitionRound.round}>
                Round {competitionRound.round}
                {competitionRound.fallbackLockAt ? ' (override set)' : ''}
              </option>
            ))}
        </select>
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
        Deadline
        <input
          type="datetime-local"
          value={fallbackLockAt}
          onChange={(event) => setFallbackLockAt(event.target.value)}
          className="h-10 rounded-md border border-border bg-field px-3"
        />
      </label>
      <button
        type="button"
        onClick={() => void saveFallbackDeadline()}
        disabled={isSaving || !fallbackRound || !fallbackLockAt}
        className={buttonStyles()}
      >
        Set deadline
      </button>
    </div>
  );
}
