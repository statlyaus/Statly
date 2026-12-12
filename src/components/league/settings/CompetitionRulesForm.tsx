'use client';

import { buttonStyles } from '@/components/ui/controlStyles';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { LeagueFixtureGenerationMode } from '@/types/leagues';
import { MAX_AFL_SEASON_ROUND } from '@/server/leagues/competitionRules';
import {
  invalidExcludedRounds,
  type CompetitionRules,
  type CompetitionSnapshot,
} from './competitionSettingsModel';
import type { CompetitionSettingsState } from './useCompetitionSettings';

/** Competition rules form with save and publish, read-only once published. */
export function CompetitionRulesForm({
  settings,
  snapshot,
  rules,
}: {
  settings: CompetitionSettingsState;
  snapshot: CompetitionSnapshot;
  rules: CompetitionRules;
}) {
  const {
    fixtureGenerationMode,
    onFixtureGenerationModeChange,
    setRules,
    excludedRounds,
    setExcludedRounds,
    isSaving,
    isPublished,
    canManage,
    editable,
    saveRules,
    publish,
  } = settings;
  const badRounds = invalidExcludedRounds(excludedRounds);
  const roundsError =
    badRounds.length > 0
      ? `${badRounds.map((entry) => `"${entry}"`).join(', ')} ${badRounds.length === 1 ? 'is not an AFL round' : 'are not AFL rounds'}. Use rounds 1 to ${MAX_AFL_SEASON_ROUND}, separated by commas.`
      : null;

  return (
    <>
      <fieldset
        disabled={!editable}
        className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3 disabled:opacity-70"
      >
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Start AFL round
          <input
            type="number"
            inputMode="numeric"
            min="1"
            value={rules.seasonStartAflRound}
            onChange={(event) =>
              setRules({ ...rules, seasonStartAflRound: Number(event.target.value) || 1 })
            }
            className="h-10 rounded-md border border-border bg-field px-3"
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Regular-season rounds
          <input
            type="number"
            inputMode="numeric"
            min="1"
            value={rules.regularSeasonRounds}
            onChange={(event) =>
              setRules({ ...rules, regularSeasonRounds: Number(event.target.value) || 1 })
            }
            className="h-10 rounded-md border border-border bg-field px-3"
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Fixture generation
          <select
            value={fixtureGenerationMode}
            onChange={(event) =>
              onFixtureGenerationModeChange(event.target.value as LeagueFixtureGenerationMode)
            }
            className="h-10 rounded-md border border-input bg-background px-3 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="AUTOMATIC">Automatic by league teams</option>
            <option value="MANUAL">Manual commissioner setup</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Finals teams
          <select
            value={rules.finalsTeams}
            onChange={(event) =>
              setRules({
                ...rules,
                finalsTeams: Number(event.target.value) as CompetitionRules['finalsTeams'],
              })
            }
            className="h-10 rounded-md border border-border bg-field px-3"
          >
            <option value={0}>No finals</option>
            <option value={4}>Top 4</option>
            <option value={6}>Top 6</option>
            <option value={8}>Top 8</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Lineup lock
          <select
            value={rules.lockPolicy}
            onChange={(event) =>
              setRules({
                ...rules,
                lockPolicy: event.target.value as CompetitionRules['lockPolicy'],
              })
            }
            className="h-10 rounded-md border border-border bg-field px-3"
          >
            <option value="INDIVIDUAL_GAME_START">Each player at AFL game start</option>
            <option value="THURSDAY_7PM_AEST">Thursday 7:00 pm in league timezone</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Interchange slots
          <input
            type="number"
            inputMode="numeric"
            min="0"
            value={rules.interchangeSlots}
            onChange={(event) =>
              setRules({ ...rules, interchangeSlots: Math.max(0, Number(event.target.value) || 0) })
            }
            className="h-10 rounded-md border border-border bg-field px-3"
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Standings tie-break category
          <select
            value={rules.standingsTieBreakCategory}
            onChange={(event) =>
              setRules({
                ...rules,
                standingsTieBreakCategory: event.target.value as FantasyCategoryKey,
              })
            }
            className="h-10 rounded-md border border-border bg-field px-3"
          >
            {snapshot.categories.map((category) => (
              <option key={category} value={category}>
                {FANTASY_CATEGORIES[category]?.label ?? category}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-2 md:col-span-2">
          <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
            Excluded AFL rounds
            <input
              value={excludedRounds}
              onChange={(event) => setExcludedRounds(event.target.value)}
              placeholder="For example: 3, 13"
              autoComplete="off"
              aria-invalid={roundsError ? true : undefined}
              aria-describedby={roundsError ? 'excluded-rounds-error' : undefined}
              className="h-10 rounded-md border border-border bg-field px-3 aria-[invalid=true]:border-destructive"
            />
          </label>
          {roundsError ? (
            <span id="excluded-rounds-error" className="text-sm font-medium text-destructive-text">
              {roundsError}
            </span>
          ) : null}
        </div>
      </fieldset>

      <div className="mt-5 flex flex-wrap gap-3">
        {canManage && !isPublished ? (
          <button
            type="button"
            onClick={() => void saveRules()}
            disabled={isSaving || Boolean(roundsError)}
            className={buttonStyles()}
          >
            Save rules
          </button>
        ) : null}
        {canManage && !isPublished ? (
          <button
            type="button"
            onClick={() => void publish()}
            disabled={isSaving || Boolean(roundsError)}
            className={buttonStyles({ variant: 'primary' })}
          >
            Publish competition
          </button>
        ) : null}
      </div>
    </>
  );
}
