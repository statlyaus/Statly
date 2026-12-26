'use client';

import { useId, useState, type ReactElement } from 'react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { disclosureSummary } from '@/components/ui/Disclosure';
import {
  CATEGORY_PRESETS,
  diffPresetFromStandard,
  evaluateCustomCategoryBalance,
  getCategoryPreset,
  matchCategoryPreset,
  recommendCategoryPreset,
  type CategoryPreset,
  type PresetRecommenderAnswers,
} from '@/lib/leagues/categoryPresets';
import { cn } from '@/lib/utils';
import { normalizeCategoryDirections } from '@/lib/leagues/categoryDirections';
import {
  FANTASY_CATEGORIES,
  FANTASY_CATEGORY_KEYS,
  isSelectableFantasyCategory,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import { LEAGUE_CONSTRAINTS, type CategoryDirection } from '@/types/leagues';

export interface CategorySelectionChange {
  categories: FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
}

interface CategoryPresetChooserProps {
  categories: FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  disabled?: boolean;
  /** The league's scoring is locked: nothing can be changed, and the category list opens as text. */
  locked?: boolean;
  /** Compact mode hides the 3-question recommender inside a disclosure for Settings. */
  compact?: boolean;
  onChange: (next: CategorySelectionChange) => void;
}

const SELECTABLE_CATEGORIES = FANTASY_CATEGORY_KEYS.filter(isSelectableFantasyCategory);

const LINE_LABELS: ReadonlyArray<{ key: 'FWD' | 'MID' | 'DEF' | 'RUC'; label: string }> = [
  { key: 'FWD', label: 'Forwards' },
  { key: 'MID', label: 'Midfield' },
  { key: 'DEF', label: 'Defence' },
  { key: 'RUC', label: 'Rucks' },
];

function formatCategoryChipLabel(
  key: FantasyCategoryKey,
  directions: Partial<Record<FantasyCategoryKey, CategoryDirection>>
): string {
  const cat = FANTASY_CATEGORIES[key];
  const short = cat.shortLabel ?? cat.label;
  return directions[key] === 'LOW_WINS' ? `${short} (Low)` : short;
}

export function CategoryPresetChooser({
  categories,
  categoryDirections,
  disabled: formDisabled = false,
  locked = false,
  compact = false,
  onChange,
}: CategoryPresetChooserProps): ReactElement {
  const disabled = formDisabled || locked;
  const headingId = useId();
  const [answers, setAnswers] = useState<PresetRecommenderAnswers>({
    experience: 'points',
    riskStyle: 'balanced_ratio',
    ruckRole: 'around_ground',
  });
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  const activePreset = matchCategoryPreset(categories, categoryDirections);
  const recommendedId = recommendCategoryPreset(answers);
  const recommendedPreset = getCategoryPreset(recommendedId);
  const balanceWarnings = evaluateCustomCategoryBalance(categories, categoryDirections);

  const applyPreset = (preset: CategoryPreset) => {
    if (disabled) return;
    onChange({
      categories: [...preset.categories],
      categoryDirections: normalizeCategoryDirections(preset.categories, preset.categoryDirections),
    });
  };

  const toggleCategory = (key: FantasyCategoryKey) => {
    if (disabled) return;
    const exists = categories.includes(key);
    if (exists) {
      if (categories.length <= LEAGUE_CONSTRAINTS.categories.min) return;
      const nextCategories = categories.filter((item) => item !== key);
      onChange({
        categories: nextCategories,
        categoryDirections: normalizeCategoryDirections(nextCategories, categoryDirections),
      });
      return;
    }

    if (categories.length >= LEAGUE_CONSTRAINTS.categories.max) return;
    const nextCategories = [...categories, key];
    const defaultDirection: CategoryDirection =
      key === 'turnovers' || key === 'clangers' || key === 'freesAgainst'
        ? 'LOW_WINS'
        : 'HIGH_WINS';
    onChange({
      categories: nextCategories,
      categoryDirections: normalizeCategoryDirections(nextCategories, {
        ...categoryDirections,
        [key]: categoryDirections[key] ?? defaultDirection,
      }),
    });
  };

  const setDirection = (key: FantasyCategoryKey, direction: CategoryDirection) => {
    if (disabled) return;
    onChange({
      categories,
      categoryDirections: {
        ...normalizeCategoryDirections(categories, categoryDirections),
        [key]: direction,
      },
    });
  };

  const recommenderContent = (
    <div className="space-y-4">
      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="text-sm font-semibold text-foreground">
          1. How familiar is your league with category fantasy?
        </legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={answers.experience === 'points'}
            onClick={() => setAnswers((prev) => ({ ...prev, experience: 'points' }))}
            className={chipStyles({ picked: answers.experience === 'points' })}
          >
            First time (coming from points)
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={answers.experience === 'categories'}
            onClick={() => setAnswers((prev) => ({ ...prev, experience: 'categories' }))}
            className={chipStyles({ picked: answers.experience === 'categories' })}
          >
            We know category fantasy
          </button>
        </div>
      </fieldset>

      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="text-sm font-semibold text-foreground">
          2. Should efficiency or errors hurt players?
        </legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={answers.riskStyle === 'counting'}
            onClick={() => setAnswers((prev) => ({ ...prev, riskStyle: 'counting' }))}
            className={chipStyles({ picked: answers.riskStyle === 'counting' })}
          >
            No — higher always wins
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={answers.riskStyle === 'balanced_ratio'}
            onClick={() => setAnswers((prev) => ({ ...prev, riskStyle: 'balanced_ratio' }))}
            className={chipStyles({ picked: answers.riskStyle === 'balanced_ratio' })}
          >
            Balanced — 1 efficiency check (DE%)
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={answers.riskStyle === 'punish_errors'}
            onClick={() => setAnswers((prev) => ({ ...prev, riskStyle: 'punish_errors' }))}
            className={chipStyles({ picked: answers.riskStyle === 'punish_errors' })}
          >
            Yes — punish turnovers or clangers
          </button>
        </div>
      </fieldset>

      <fieldset className="space-y-2" disabled={disabled}>
        <legend className="text-sm font-semibold text-foreground">
          3. How big a role should pure tap rucks play?
        </legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={answers.ruckRole === 'around_ground'}
            onClick={() => setAnswers((prev) => ({ ...prev, ruckRole: 'around_ground' }))}
            className={chipStyles({ picked: answers.ruckRole === 'around_ground' })}
          >
            Around-the-ground impact only
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={answers.ruckRole === 'hitouts'}
            onClick={() => setAnswers((prev) => ({ ...prev, ruckRole: 'hitouts' }))}
            className={chipStyles({ picked: answers.ruckRole === 'hitouts' })}
          >
            Give rucks their own anchor (Hitouts)
          </button>
        </div>
      </fieldset>

      <div className={cn(alertStyles({ tone: 'info' }), 'p-4')}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
              Recommended match: {recommendedPreset.name}
            </p>
            <p className="text-sm font-medium text-foreground">{recommendedPreset.tagline}</p>
            <p className="text-xs leading-5 text-muted-foreground">
              {recommendedPreset.boostedSummary}
            </p>
          </div>
          <button
            type="button"
            disabled={disabled || activePreset?.id === recommendedPreset.id}
            onClick={() => applyPreset(recommendedPreset)}
            className={cn(buttonStyles({ variant: 'primary', size: 'sm' }), noTilt, 'shrink-0')}
          >
            {activePreset?.id === recommendedPreset.id
              ? `Using ${recommendedPreset.name}`
              : `Use ${recommendedPreset.name}`}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LINE_LABELS.map(({ key, label }) => {
            const pct = recommendedPreset.lineProfile[key];
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                  <span>{label}</span>
                  <span className="tabular-nums">{pct}%</span>
                </div>
                <div className="h-1.5 w-full bg-background">
                  <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 id={headingId} className="text-sm font-semibold text-foreground">
            Scoring categories ({categories.length} selected)
          </h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Pick one of six curated 9-category styles or customise from any preset. You can still
            switch presets anytime before fixtures lock.
          </p>
        </div>
        <span className={badgeStyles({ tone: activePreset ? 'brand' : 'neutral', size: 'sm' })}>
          {activePreset ? activePreset.name : `Custom (${categories.length} cats)`}
        </span>
      </div>

      {compact ? (
        <details className="border-t border-border pt-4">
          <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
            Help me pick a 9-category preset (3 quick questions)
          </summary>
          <div className="mt-4">{recommenderContent}</div>
        </details>
      ) : (
        recommenderContent
      )}

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
          All 9-category presets
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {CATEGORY_PRESETS.map((preset) => {
            const isSelected = activePreset?.id === preset.id;
            const diff = diffPresetFromStandard(preset);
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => applyPreset(preset)}
                className={cn(
                  buttonStyles({ variant: 'outline', size: 'md' }),
                  noTilt,
                  'h-auto w-full flex-col items-start justify-start gap-2 p-4 text-left font-normal',
                  isSelected && 'bg-warning text-warning-foreground hover:bg-warning'
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-display text-sm font-extrabold">{preset.name}</span>
                  {preset.badge && (
                    <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                      {preset.badge}
                    </span>
                  )}
                </div>
                <span className="text-xs leading-5 opacity-90">{preset.tagline}</span>
                <span className="text-[0.6875rem] font-semibold tracking-wide opacity-80">
                  {preset.categories
                    .map((key) => formatCategoryChipLabel(key, preset.categoryDirections))
                    .join(' · ')}
                </span>
                {preset.id !== 'statly_standard' &&
                  (diff.added.length > 0 || diff.removed.length > 0) && (
                    <span className="text-[0.6875rem] font-medium opacity-75">
                      vs Standard:{' '}
                      {[
                        ...diff.removed.map((k) => `-${FANTASY_CATEGORIES[k].shortLabel ?? k}`),
                        ...diff.added.map(
                          (k) => `+${formatCategoryChipLabel(k, preset.categoryDirections)}`
                        ),
                      ].join(' ')}
                    </span>
                  )}
              </button>
            );
          })}
        </div>
      </div>

      {balanceWarnings.length > 0 && (
        <div
          role="note"
          aria-label="Category balance check"
          className={cn(alertStyles({ tone: 'outage' }), 'space-y-1 p-3 text-xs')}
        >
          <p className="font-bold uppercase tracking-[0.08em] text-warning-text">Balance check</p>
          {balanceWarnings.map((warning) => (
            <p key={warning.code} className="leading-5 text-foreground">
              {warning.message}
            </p>
          ))}
        </div>
      )}

      <div className="border-t border-border pt-4">
        <button
          type="button"
          aria-expanded={showCustomPicker}
          onClick={() => setShowCustomPicker((prev) => !prev)}
          className={buttonStyles({
            variant: 'ghost',
            size: 'sm',
          })}
        >
          {locked
            ? `${showCustomPicker ? 'Hide' : 'Show'} all categories`
            : showCustomPicker
              ? 'Hide custom category picker'
              : 'Customise from this preset'}
        </button>

        {showCustomPicker && locked && (
          <div className="mt-4 space-y-3 text-sm text-foreground">
            <ul
              aria-label="Scoring categories"
              className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
            >
              {categories.map((key) => (
                <li key={key}>
                  <span className="font-semibold">{FANTASY_CATEGORIES[key].label}</span>:{' '}
                  {categoryDirections[key] === 'LOW_WINS' ? 'lower wins' : 'higher wins'}
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">
              Not scored:{' '}
              {SELECTABLE_CATEGORIES.filter((key) => !categories.includes(key))
                .map((key) => FANTASY_CATEGORIES[key].label)
                .join(', ')}
            </p>
          </div>
        )}
        {showCustomPicker && !locked && (
          <div className="mt-4 space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              Choose {LEAGUE_CONSTRAINTS.categories.min} to {LEAGUE_CONSTRAINTS.categories.max}{' '}
              scoring categories ({categories.length}/{LEAGUE_CONSTRAINTS.categories.max} chosen).
            </p>
            <div className="flex flex-wrap gap-2">
              {SELECTABLE_CATEGORIES.map((key) => {
                const picked = categories.includes(key);
                const atLimit = !picked && categories.length >= LEAGUE_CONSTRAINTS.categories.max;
                const atMin = picked && categories.length <= LEAGUE_CONSTRAINTS.categories.min;
                const cat = FANTASY_CATEGORIES[key];
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={disabled || atLimit || atMin}
                    aria-pressed={picked}
                    onClick={() => toggleCategory(key)}
                    className={chipStyles({ picked })}
                  >
                    <span>{cat.shortLabel ?? cat.label}</span>
                    <span className="text-xs font-normal opacity-80">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((key) => (
                <label
                  key={key}
                  className="flex flex-col gap-1.5 text-xs font-semibold text-foreground"
                >
                  {FANTASY_CATEGORIES[key].label}
                  <select
                    value={categoryDirections[key] ?? 'HIGH_WINS'}
                    disabled={disabled}
                    onChange={(event) => setDirection(key, event.target.value as CategoryDirection)}
                    className={cn(fieldStyles({ size: 'sm' }))}
                  >
                    <option value="HIGH_WINS">Higher wins</option>
                    <option value="LOW_WINS">Lower wins</option>
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
