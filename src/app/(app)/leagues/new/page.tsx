'use client';

import type { ReactElement } from 'react';

import {
  AlertCircle,
  CalendarClock,
  ChevronLeft,
  Lock,
  Settings2,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { alertStyles, buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { Spinner } from '@/components/ui/Spinner';

import { DraftScheduleField } from '@/components/draft/DraftScheduleField';
import { CategoryPresetChooser } from '@/components/league/setup/CategoryPresetChooser';
import { LeagueMigrationImportSection } from '@/components/league/setup/LeagueMigrationImportSection';
import { formatDraftScheduleSummary } from '@/lib/draftSchedule';
import { MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { matchCategoryPreset } from '@/lib/leagues/categoryPresets';
import {
  selectableLeagueFormatOptions,
  NO_LOSERS_EXPLANATION,
  parseLeagueFormat,
} from '@/lib/leagueFormatOptions';
import { cn } from '@/lib/utils';

import {
  LEAGUE_NAME_MAX_LENGTH,
  NEW_LEAGUE_TEAM_COUNTS,
  useNewLeagueForm,
} from './useNewLeagueForm';

export default function NewLeaguePage(): ReactElement {
  const {
    router,
    formRef,
    leagueNameInputRef,
    leagueName,
    teamCount,
    handleTeamCountChange,
    migrationFlushRef,
    draftSchedule,
    draftType,
    setDraftType,
    pickOrder,
    setPickOrder,
    keeperCount,
    setKeeperCount,
    leagueFormat,
    setLeagueFormat,
    categories,
    categoryDirections,
    handleScoringCategoriesChange,
    ownerTeamName,
    migrationSlots,
    handleMigrationImportChange,
    handleSuggestedTeamCount,
    handleSuggestedLeagueName,
    isImportingMigration,
    setIsImportingMigration,
    isLoading,
    error,
    validationIssue,
    visibleLeagueNameError,
    setHasTouchedLeagueName,
    handleLeagueNameChange,
    handleDraftScheduleChange,
    handleSubmit,
  } = useNewLeagueForm();

  const selectedPreset = matchCategoryPreset(categories, categoryDirections);
  const importedTeamTotal = (ownerTeamName ? 1 : 0) + migrationSlots.length;

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto grid w-full max-w-[1180px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:px-8">
        <section className="min-w-0">
          <button
            type="button"
            onClick={() => router.push('/dashboard#leagues')}
            className={buttonStyles({ size: 'sm' })}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Back to dashboard
          </button>

          <header className="mt-6">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Commissioner setup
            </p>
            <h1 className="heading-page mt-2 text-foreground">Create a new league</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
              Define the competition format, draft controls, and waiver defaults before you invite
              managers.
            </p>
          </header>

          <form ref={formRef} onSubmit={handleSubmit} noValidate className="mt-8 space-y-6">
            <div>
              <label
                htmlFor="leagueName"
                className="flex items-center gap-2 text-sm font-semibold text-foreground"
              >
                League name
                <span className="text-xs font-medium text-muted-foreground">Required</span>
              </label>
              <input
                ref={leagueNameInputRef}
                id="leagueName"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                value={leagueName}
                onChange={(e) => handleLeagueNameChange(e.target.value)}
                onBlur={() => setHasTouchedLeagueName(true)}
                required
                minLength={3}
                maxLength={LEAGUE_NAME_MAX_LENGTH}
                aria-invalid={Boolean(visibleLeagueNameError)}
                aria-describedby={
                  visibleLeagueNameError ? 'leagueName-help leagueName-error' : 'leagueName-help'
                }
                placeholder="e.g. Statly Premier League"
                className={cn(
                  fieldStyles(),
                  'mt-2 font-medium',
                  visibleLeagueNameError && 'border-destructive'
                )}
              />
              <p id="leagueName-help" className="mt-2 text-xs leading-5 text-muted-foreground">
                Use 3 to {LEAGUE_NAME_MAX_LENGTH} characters so managers can recognise the league.
              </p>
              {visibleLeagueNameError && (
                <p
                  id="leagueName-error"
                  role="alert"
                  className="mt-1 text-sm font-medium text-destructive-text"
                >
                  {visibleLeagueNameError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="teamCount" className="text-sm font-semibold text-foreground">
                Number of teams
              </label>
              <select
                id="teamCount"
                value={String(teamCount)}
                onChange={(e) => handleTeamCountChange(Number(e.target.value))}
                className={cn(fieldStyles(), 'mt-2 font-semibold')}
              >
                {NEW_LEAGUE_TEAM_COUNTS.map((count) => (
                  <option key={count} value={String(count)}>
                    {count} teams
                  </option>
                ))}
              </select>
            </div>

            <details
              ref={(el) => {
                if (el && (ownerTeamName || migrationSlots.length > 0) && !el.dataset.autoOpened) {
                  el.open = true;
                  el.dataset.autoOpened = '1';
                }
              }}
              className="border border-border bg-card p-4"
            >
              <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
                Moving a league? Add your mates&apos; teams
                {migrationSlots.length > 0 ? ` (${migrationSlots.length} ready to claim)` : ''}
              </summary>
              <div className="mt-4">
                <LeagueMigrationImportSection
                  teamCount={teamCount}
                  disabled={isLoading}
                  flushRef={migrationFlushRef}
                  onTeamCountSuggest={handleSuggestedTeamCount}
                  onLeagueNameSuggest={handleSuggestedLeagueName}
                  onBusyChange={setIsImportingMigration}
                  onChange={handleMigrationImportChange}
                />
              </div>
            </details>

            <div>
              <label htmlFor="leagueFormat" className="text-sm font-semibold text-foreground">
                League format
              </label>
              <select
                id="leagueFormat"
                value={leagueFormat}
                aria-describedby="leagueFormat-help"
                onChange={(e) => setLeagueFormat(parseLeagueFormat(e.target.value))}
                className={cn(fieldStyles(), 'mt-2 font-semibold')}
              >
                {selectableLeagueFormatOptions().map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p id="leagueFormat-help" className="mt-2 text-xs leading-5 text-muted-foreground">
                {leagueFormat === 'BLOODSUCKER'
                  ? 'One manager skips the draft and takes a player from each team it beats. Needs at least 8 teams (12 recommended) and rolling waivers. Choose the Bloodsucker in league settings once managers join.'
                  : leagueFormat === 'NO_LOSERS'
                    ? NO_LOSERS_EXPLANATION
                    : 'Every manager drafts. Works with either scoring mode.'}
              </p>
            </div>

            <div className="border-t border-border pt-6">
              <CategoryPresetChooser
                categories={categories}
                categoryDirections={categoryDirections}
                disabled={isLoading}
                onChange={handleScoringCategoriesChange}
              />
            </div>

            <DraftScheduleField
              value={draftSchedule}
              onChange={handleDraftScheduleChange}
              heading="Draft date and time"
              description="Schedule the draft now, or leave it open and choose a time after managers join."
            />

            <details className="border border-border bg-card p-4">
              <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
                Draft type, pick order and keepers (defaults:{' '}
                {draftType === 'linear' ? 'Linear' : 'Snake'},{' '}
                {pickOrder === 'manual' ? 'Manual' : 'Random'},{' '}
                {keeperCount === 0
                  ? 'Redraft'
                  : `${keeperCount} ${keeperCount === 1 ? 'keeper' : 'keepers'}`}
                )
              </summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="draftType" className="text-sm font-semibold text-foreground">
                    Draft type
                  </label>
                  <select
                    id="draftType"
                    value={draftType}
                    aria-describedby="draftType-help"
                    onChange={(e) => setDraftType(e.target.value)}
                    className={cn(fieldStyles(), 'mt-2 font-semibold')}
                  >
                    <option value="snake">Snake</option>
                    <option value="linear">Linear</option>
                  </select>
                  <p id="draftType-help" className="mt-2 text-xs leading-5 text-muted-foreground">
                    {draftType === 'linear'
                      ? 'Pick order stays the same in every round.'
                      : 'Pick order reverses each round so late first-round picks go early in round 2.'}
                  </p>
                </div>

                <div>
                  <label htmlFor="pickOrder" className="text-sm font-semibold text-foreground">
                    Pick order
                  </label>
                  <select
                    id="pickOrder"
                    value={pickOrder}
                    onChange={(e) => setPickOrder(e.target.value)}
                    className={cn(fieldStyles(), 'mt-2 font-semibold')}
                  >
                    <option value="random">Random</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="keeperCount" className="text-sm font-semibold text-foreground">
                    Keepers per team
                  </label>
                  <select
                    id="keeperCount"
                    value={String(keeperCount)}
                    aria-describedby="keeperCount-help"
                    onChange={(e) => setKeeperCount(Number.parseInt(e.target.value, 10) || 0)}
                    className={cn(fieldStyles(), 'mt-2 font-semibold')}
                  >
                    {Array.from({ length: MAX_KEEPER_COUNT + 1 }, (_, count) => (
                      <option key={count} value={String(count)}>
                        {count === 0
                          ? '0 (Redraft)'
                          : `${count} ${count === 1 ? 'keeper' : 'keepers'}`}
                      </option>
                    ))}
                  </select>
                  <p id="keeperCount-help" className="mt-2 text-xs leading-5 text-muted-foreground">
                    {keeperCount === 0
                      ? 'Full redraft every season.'
                      : 'Import last season’s rosters on the Draft tab once the league is created.'}
                  </p>
                </div>
              </div>
            </details>

            {validationIssue && (
              <div
                role="alert"
                className={cn(
                  alertStyles({ tone: 'error' }),
                  'flex items-start gap-3 px-4 py-3 text-sm'
                )}
              >
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold">Complete the highlighted field</p>
                  <p className="mt-1">
                    {validationIssue === 'leagueName'
                      ? `Enter a league name with 3 to ${LEAGUE_NAME_MAX_LENGTH} characters.`
                      : 'Review the draft date, time, and time zone before continuing.'}
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className={cn(alertStyles({ tone: 'error' }), 'px-4 py-3 text-sm font-medium')}
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row">
              <button
                type="submit"
                disabled={isLoading || isImportingMigration}
                className={buttonStyles({ variant: 'primary' })}
              >
                {isLoading && <Spinner size="sm" inherit />}
                {isLoading ? 'Creating league' : 'Create league'}
              </button>
              <button
                type="button"
                onClick={() => router.push('/dashboard#leagues')}
                className={buttonStyles()}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>

        <aside
          aria-labelledby="league-summary-title"
          className="space-y-4 border border-border bg-card p-4 lg:sticky lg:top-20 lg:self-start"
        >
          <h2 id="league-summary-title" className="heading-card text-foreground">
            League summary
          </h2>
          {[
            { icon: Trophy, label: 'League size', value: `${teamCount} teams` },
            {
              icon: Users,
              label: 'Imported teams',
              value:
                importedTeamTotal === 0
                  ? '0 teams'
                  : migrationSlots.length > 0
                    ? `${importedTeamTotal} teams (${migrationSlots.length} to claim)`
                    : '1 team (yours)',
              preserveCase: true,
            },
            {
              icon: Settings2,
              label: 'Scoring',
              value: selectedPreset
                ? `${selectedPreset.name} (${categories.length}-cat)`
                : `Custom (${categories.length} categories)`,
              preserveCase: true,
            },
            {
              icon: Lock,
              label: 'Keepers',
              value:
                keeperCount === 0
                  ? 'Redraft (0)'
                  : `${keeperCount} ${keeperCount === 1 ? 'keeper' : 'keepers'} per team`,
              preserveCase: true,
            },
            {
              icon: CalendarClock,
              label: 'Draft',
              value: formatDraftScheduleSummary(draftSchedule) ?? 'Unscheduled',
              preserveCase: true,
            },
            { icon: ShieldCheck, label: 'Waivers', value: 'rolling' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label}>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-cut bg-accent text-brand-bar">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      {item.label}
                    </p>
                    <p
                      className={cn(
                        'mt-1 text-sm font-semibold text-foreground',
                        !item.preserveCase && 'capitalize'
                      )}
                    >
                      {item.value}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </aside>
      </div>
    </div>
  );
}
