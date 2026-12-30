'use client';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { useFieldErrors, WholeNumberField } from '@/components/ui/WholeNumberField';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { LeagueFixtureGenerationMode } from '@/types/leagues';
import { MAX_AFL_SEASON_ROUND } from '@/lib/leagues/competitionRuleConstants';
import {
  invalidExcludedRounds,
  type CompetitionRules,
  type CompetitionSnapshot,
} from './competitionSettingsModel';
import type { CompetitionSettingsState } from './useCompetitionSettings';

const NUMBER_INPUT_CLASS = fieldStyles();

/** Competition rules form with save and publish, read-only once published. */
export function CompetitionRulesForm({
  settings,
  snapshot,
  rules,
}: {
  settings: CompetitionSettingsState;
  snapshot: CompetitionSnapshot;
  rules: CompetitionRules;
}): React.JSX.Element {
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
    countUnclaimedTeams,
  } = settings;
  const badRounds = invalidExcludedRounds(excludedRounds);
  const roundsError =
    badRounds.length > 0
      ? `${badRounds.map((entry) => `"${entry}"`).join(', ')} ${badRounds.length === 1 ? 'is not an AFL round' : 'are not AFL rounds'}. Use rounds 1 to ${MAX_AFL_SEASON_ROUND}, separated by commas.`
      : null;
  const { hasFieldErrors, reportFieldError } = useFieldErrors();
  const { confirm, dialog } = useConfirmDialog();
  const holdSave = isSaving || Boolean(roundsError) || hasFieldErrors;

  async function handlePublish(): Promise<void> {
    const unclaimed = await countUnclaimedTeams();
    const openSpots = snapshot.maxTeams - snapshot.teamCount;
    const joiningCloses =
      openSpots > 0
        ? ` No one can join after this, so your ${openSpots === 1 ? 'open spot stays' : `${openSpots} open spots stay`} empty.`
        : '';
    const shutOut =
      unclaimed > 0
        ? ` ${unclaimed} imported ${unclaimed === 1 ? 'team has' : 'teams have'} not been claimed. Publish now and ${unclaimed === 1 ? 'its coach' : 'their coaches'} can no longer join, so send the invite link first if you still want ${unclaimed === 1 ? 'that team' : 'those teams'} in.`
        : '';
    const confirmed = await confirm({
      title: 'Publish competition?',
      description: `Publishing generates the schedule and permanently locks competition and scoring rules. This cannot be undone.${joiningCloses}${shutOut}`,
      confirmLabel: 'Publish competition',
    });
    if (!confirmed) return;
    await publish();
  }

  return (
    <>
      <fieldset
        disabled={!editable}
        className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3 disabled:opacity-70"
      >
        <WholeNumberField
          id="competition-start-round"
          label="Start AFL round"
          min={1}
          max={MAX_AFL_SEASON_ROUND}
          value={rules.seasonStartAflRound}
          onValueChange={(seasonStartAflRound) => setRules({ ...rules, seasonStartAflRound })}
          onErrorChange={reportFieldError}
          inputClassName={NUMBER_INPUT_CLASS}
        />
        <WholeNumberField
          id="competition-regular-rounds"
          label="Regular-season rounds"
          min={1}
          max={MAX_AFL_SEASON_ROUND}
          value={rules.regularSeasonRounds}
          onValueChange={(regularSeasonRounds) => setRules({ ...rules, regularSeasonRounds })}
          onErrorChange={reportFieldError}
          inputClassName={NUMBER_INPUT_CLASS}
        />
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Fixture generation
          <select
            value={fixtureGenerationMode}
            onChange={(event) =>
              onFixtureGenerationModeChange(event.target.value as LeagueFixtureGenerationMode)
            }
            className={fieldStyles()}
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
            className={fieldStyles()}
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
            className={fieldStyles()}
          >
            <option value="INDIVIDUAL_GAME_START">Each player at AFL game start</option>
            <option value="THURSDAY_7PM_AEST">Thursday 7:00 pm Sydney time</option>
          </select>
        </label>
        <WholeNumberField
          id="competition-interchange"
          label="Interchange slots"
          min={0}
          value={rules.interchangeSlots}
          onValueChange={(interchangeSlots) => setRules({ ...rules, interchangeSlots })}
          onErrorChange={reportFieldError}
          inputClassName={NUMBER_INPUT_CLASS}
        />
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
            className={fieldStyles()}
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
              className={cn(fieldStyles(), 'aria-[invalid=true]:border-destructive')}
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
            disabled={holdSave}
            className={buttonStyles()}
          >
            Save rules
          </button>
        ) : null}
        {canManage && !isPublished ? (
          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={holdSave}
            className={buttonStyles({ variant: 'primary' })}
          >
            Publish competition
          </button>
        ) : null}
      </div>
      {dialog}
    </>
  );
}
