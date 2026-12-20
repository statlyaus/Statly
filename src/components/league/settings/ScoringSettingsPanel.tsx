import { useId } from 'react';
import { WholeNumberField } from '@/components/ui/WholeNumberField';
import { MAX_LINEUP_SLOTS } from '@/lib/leagues/lineupConstants';
import {
  selectableLeagueFormatOptions,
  NO_LOSERS_EXPLANATION,
  parseLeagueFormat,
} from '@/lib/leagueFormatOptions';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import { FANTASY_CATEGORIES } from '@/types/fantasyCategories';
import type {
  CategoryDirection,
  LeagueFixtureGenerationMode,
  LeagueFormat,
  LeagueLineupSlotSettings,
  LeagueScoringMode,
} from '@/types/leagues';

interface ScoringSettingsValue {
  scoringFormat: 'nine-category';
  categories: FantasyCategoryKey[];
  scoringMode: LeagueScoringMode;
  fixtureGenerationMode: LeagueFixtureGenerationMode;
  lineupSlots: LeagueLineupSlotSettings;
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  scoringSettingsLockedAt: string | null;
}

export interface LeagueFormatSettingsValue {
  leagueFormat: LeagueFormat;
  bloodsuckerMemberId: string | null;
  // Active members the commissioner can choose as the Bloodsucker.
  candidates: { memberId: string; teamName: string }[];
}

interface ScoringSettingsPanelProps {
  value: ScoringSettingsValue;
  // Why scoring can no longer change, from the settings API.
  lockReason?: string | null;
  disabled?: boolean;
  onChange: (value: ScoringSettingsValue) => void;
  // Told when a lineup slot box shows or clears an error, so the form can hold Save.
  onFieldError?: (id: string, error: string | null) => void;
  // The league format is independent of scoring but sits beside it; it locks with the draft.
  format: LeagueFormatSettingsValue;
  formatLockReason?: string | null;
  onFormatChange: (format: LeagueFormatSettingsValue) => void;
}

const SELECT_CLASS =
  'h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring';

const SLOT_LABELS: Record<keyof LeagueLineupSlotSettings, string> = {
  FWD: 'Forwards',
  DEF: 'Defenders',
  MID: 'Midfielders',
  RUC: 'Rucks',
  UTIL: 'Utility',
};

export function ScoringSettingsPanel({
  value,
  lockReason,
  disabled,
  onChange,
  onFieldError,
  format,
  formatLockReason,
  onFormatChange,
}: ScoringSettingsPanelProps) {
  const titleId = useId();
  const bloodsuckerId = useId();
  const bloodsuckerHintId = `${bloodsuckerId}-hint`;
  const isLocked = Boolean(lockReason ?? value.scoringSettingsLockedAt);
  // No Losers changes scoring, so publication also locks moving into or out of it.
  const isFormatLocked =
    Boolean(formatLockReason) || (isLocked && format.leagueFormat === 'NO_LOSERS');

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby={titleId}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 id={titleId} className="text-base font-semibold text-foreground">
            Scoring settings
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure H2H mode, active lineup slots, and category directions before fixtures lock.
          </p>
          {isLocked && (
            <p className="mt-1 text-sm text-muted-foreground">
              {lockReason ?? 'Scoring settings are locked because the competition was published.'}
            </p>
          )}
        </div>
        {isLocked && (
          <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-muted-foreground">
            Locked
          </span>
        )}
      </div>

      <div className="mt-4 grid max-w-3xl gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
            Scoring mode
            <select
              value={value.scoringMode}
              disabled={disabled || isLocked}
              onChange={(event) =>
                onChange({ ...value, scoringMode: event.target.value as LeagueScoringMode })
              }
              className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
            >
              <option value="H2H_EACH_CATEGORY">H2H Each Category</option>
              <option value="H2H_MOST_CATEGORIES">H2H Most Categories</option>
            </select>
          </label>
          <p className="text-xs font-normal leading-5 text-muted-foreground">
            {value.scoringMode === 'H2H_MOST_CATEGORIES'
              ? 'Head-to-head: winning more categories than your opponent earns one round win.'
              : 'Head-to-head: every category win, loss or draw counts on your ladder record.'}
          </p>
        </div>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          League format
          <select
            value={format.leagueFormat}
            disabled={disabled || isFormatLocked}
            onChange={(event) =>
              onFormatChange({
                ...format,
                leagueFormat: parseLeagueFormat(event.target.value),
              })
            }
            className={SELECT_CLASS}
          >
            {selectableLeagueFormatOptions(format.leagueFormat).map((option) => (
              <option
                key={option.value}
                value={option.value}
                disabled={
                  isLocked && option.value === 'NO_LOSERS' && format.leagueFormat !== 'NO_LOSERS'
                }
              >
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {format.leagueFormat === 'NO_LOSERS' && (
          <p className="text-xs font-normal leading-5 text-muted-foreground sm:col-span-2">
            {NO_LOSERS_EXPLANATION}
          </p>
        )}
        {format.leagueFormat === 'BLOODSUCKER' && (
          <div className="flex flex-col gap-2 text-sm font-medium text-foreground sm:col-span-2">
            <label htmlFor={bloodsuckerId}>Bloodsucker</label>
            <select
              id={bloodsuckerId}
              aria-describedby={bloodsuckerHintId}
              value={format.bloodsuckerMemberId ?? ''}
              disabled={disabled || isFormatLocked}
              onChange={(event) =>
                onFormatChange({ ...format, bloodsuckerMemberId: event.target.value || null })
              }
              className={SELECT_CLASS}
            >
              <option value="">Choose a Bloodsucker</option>
              {format.candidates.map((candidate) => (
                <option key={candidate.memberId} value={candidate.memberId}>
                  {candidate.teamName}
                </option>
              ))}
            </select>
            <span id={bloodsuckerHintId} className="text-xs font-normal text-muted-foreground">
              {formatLockReason ?? (
                <>
                  Skips the draft and takes a player from each team it beats. Needs at least 8 teams
                  (12 recommended), rolling waivers and no{' '}
                  <abbr title="Free Agent Acquisition Budget" className="no-underline">
                    FAAB
                  </abbr>
                  .
                </>
              )}
            </span>
          </div>
        )}
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold text-foreground">Lineup slots</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {(Object.keys(SLOT_LABELS) as Array<keyof LeagueLineupSlotSettings>).map((slot) => (
            <WholeNumberField
              key={slot}
              id={`lineup-slot-${slot}`}
              label={SLOT_LABELS[slot]}
              min={1}
              max={MAX_LINEUP_SLOTS}
              disabled={disabled || isLocked}
              value={value.lineupSlots[slot]}
              onValueChange={(count) =>
                onChange({ ...value, lineupSlots: { ...value.lineupSlots, [slot]: count } })
              }
              onErrorChange={onFieldError}
              inputClassName="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
            />
          ))}
        </div>
      </fieldset>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {value.categories.map((category) => (
          <label key={category} className="flex flex-col gap-2 text-sm font-medium text-foreground">
            {FANTASY_CATEGORIES[category]?.label ?? category}
            <select
              value={value.categoryDirections[category] ?? 'HIGH_WINS'}
              disabled={disabled || isLocked}
              onChange={(event) =>
                onChange({
                  ...value,
                  categoryDirections: {
                    ...value.categoryDirections,
                    [category]: event.target.value as CategoryDirection,
                  },
                })
              }
              className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
            >
              <option value="HIGH_WINS">Higher wins</option>
              <option value="LOW_WINS">Lower wins</option>
            </select>
          </label>
        ))}
      </div>
    </section>
  );
}
