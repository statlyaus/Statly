'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { League } from '@/types/leagues';
import { alertStyles, buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { useFieldErrors } from '@/components/ui/WholeNumberField';
import { cn } from '@/lib/utils';
import { CompetitionSettingsPanel } from './CompetitionSettingsPanel';
import { ScoringSettingsPanel } from './ScoringSettingsPanel';
import { LeagueBasicsSection } from './LeagueBasicsSection';
import { LeagueDraftSettingsSection } from './LeagueDraftSettingsSection';
import { LeagueRosterSettingsSection } from './LeagueRosterSettingsSection';
import { LeagueAutoPickWaiverSection } from './LeagueAutoPickWaiverSection';
import { RosterCorrectionPanel } from './RosterCorrectionPanel';
import { SettingsSectionNav } from './SettingsSectionNav';
import { useLeagueSettings } from './useLeagueSettings';
import { useReportUnsaved, type UnsavedChange } from './useReportUnsaved';
import { useSettingsSection, type SettingsSectionLink } from './useSettingsSection';

const SECTIONS: readonly SettingsSectionLink[] = [
  { id: 'settings-general', label: 'General' },
  { id: 'settings-scoring', label: 'Scoring' },
  { id: 'settings-draft-roster', label: 'Draft & Roster' },
  { id: 'settings-competition', label: 'Competition' },
];

export function LeagueSettingsPanel({
  league,
  memberCount,
  isAdmin,
  canAccessCompetitionRules,
  isActive,
  currentUserId,
  onUnsavedChange,
}: {
  league: League;
  memberCount: number;
  isAdmin: boolean;
  canAccessCompetitionRules: boolean;
  isActive: boolean;
  currentUserId?: string;
  onUnsavedChange?: UnsavedChange;
}): React.JSX.Element {
  const form = useLeagueSettings({ league, memberCount, isAdmin, isActive, currentUserId });
  const {
    settings,
    setSettings,
    isLoading,
    settingsLoadFailed,
    isSaving,
    message,
    retryLoad,
    updateFixtureGenerationMode,
    handleSaveSettings,
    dialog,
    formDisabled,
    draftStructureLock,
  } = form;
  const { current, onSelect, sectionClass } = useSettingsSection(SECTIONS);
  // Number boxes showing an error, by section; Save waits until they are fixed.
  const generalErrors = useFieldErrors();
  const scoringErrors = useFieldErrors();
  const draftRosterErrors = useFieldErrors();
  const sectionsWithErrors = [
    generalErrors.hasFieldErrors ? SECTIONS[0] : null,
    scoringErrors.hasFieldErrors ? SECTIONS[1] : null,
    draftRosterErrors.hasFieldErrors ? SECTIONS[2] : null,
  ].filter((section) => section !== null);
  const [competitionUnsaved, setCompetitionUnsaved] = useState(false);
  useReportUnsaved(
    form.hasUnsavedSettings || competitionUnsaved || sectionsWithErrors.length > 0,
    onUnsavedChange
  );
  const hiddenError = sectionsWithErrors.find(({ id }) => id !== current);
  const draftRosterForm = { ...form, reportFieldError: draftRosterErrors.reportFieldError };

  if (!isAdmin && canAccessCompetitionRules) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="heading-section text-foreground">Competition rules</h2>
          <p className="mt-1 text-sm text-muted-foreground">Co-commissioner controls</p>
        </div>
        <CompetitionSettingsPanel
          leagueId={league.id}
          currentUserId={currentUserId}
          fixtureGenerationMode={settings.scoring.fixtureGenerationMode}
          onFixtureGenerationModeChange={updateFixtureGenerationMode}
          onUnsavedChange={setCompetitionUnsaved}
        />
        <RosterCorrectionPanel leagueId={league.id} />
      </div>
    );
  }

  const onCompetition = current === 'settings-competition';
  const fieldsClass = cn(
    'flex flex-col gap-6 disabled:opacity-75',
    onCompetition && 'max-md:hidden'
  );
  const isOwner = Boolean(currentUserId) && currentUserId === league.ownerId;

  const settingsHeader = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="heading-section text-foreground">
            {isAdmin ? 'League settings' : 'League rules'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAdmin ? 'Commissioner controls' : 'Read-only league settings'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isOwner && (
            <Link
              href={`/commissioner?league=${encodeURIComponent(league.id)}`}
              className={`${textLinkStyles} text-sm max-md:inline-flex max-md:min-h-11 max-md:items-center`}
            >
              Manage managers and transfer ownership
            </Link>
          )}
          {isLoading && (
            <span className="rounded-sm border border-border px-3 py-1 text-sm text-muted-foreground">
              Loading
            </span>
          )}
        </div>
      </div>
      <SettingsSectionNav
        label="League settings sections"
        sections={SECTIONS}
        current={current}
        onSelect={onSelect}
      />
    </div>
  );

  if (settingsLoadFailed) {
    return (
      <div className="flex flex-col gap-6">
        {settingsHeader}
        <div
          role="alert"
          className={alertStyles({
            tone: 'error',
            className: 'flex flex-col gap-3 px-4 py-4',
          })}
        >
          <p className="text-sm font-semibold text-foreground">Settings could not load.</p>
          <p className="text-sm text-muted-foreground">
            Nothing has been changed. Try again to load this league&apos;s settings before editing
            them.
          </p>
          <div>
            <button type="button" onClick={retryLoad} className={buttonStyles()}>
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-md:gap-4">
      {settingsHeader}

      <fieldset disabled={formDisabled} className={fieldsClass}>
        <div id="settings-general" className={cn('scroll-mt-24', sectionClass('settings-general'))}>
          <LeagueBasicsSection
            form={{ ...form, reportFieldError: generalErrors.reportFieldError }}
            league={league}
            memberCount={memberCount}
            currentUserId={currentUserId}
          />
        </div>

        <div id="settings-scoring" className={cn('scroll-mt-24', sectionClass('settings-scoring'))}>
          <ScoringSettingsPanel
            value={settings.scoring}
            lockReason={settings.locks.scoring}
            disabled={formDisabled}
            onFieldError={scoringErrors.reportFieldError}
            onChange={(scoring) => setSettings((current) => ({ ...current, scoring }))}
            format={settings.format}
            formatLockReason={draftStructureLock}
            onFormatChange={(format) =>
              setSettings((current) => ({
                ...current,
                format,
                // A Bloodsucker league runs rolling waivers with no FAAB (BR-03).
                ...(format.leagueFormat === 'BLOODSUCKER'
                  ? { waiver: { ...current.waiver, faabBudget: null } }
                  : {}),
              }))
            }
          />
        </div>

        <div
          id="settings-draft-roster"
          className={cn(
            'flex scroll-mt-24 flex-col gap-6 max-md:gap-4',
            sectionClass('settings-draft-roster')
          )}
        >
          <LeagueDraftSettingsSection form={draftRosterForm} />

          <LeagueRosterSettingsSection form={draftRosterForm} />

          <LeagueAutoPickWaiverSection form={draftRosterForm} />
        </div>
      </fieldset>

      {isAdmin && (
        // The save result sits beside the button, so it is seen after saving a long form. A failure
        // stays until the next save; the polite status region is always mounted so it is announced.
        <div
          className={cn(
            'flex flex-col items-end gap-2 max-md:items-start sm:flex-row sm:items-center sm:justify-end',
            onCompetition && 'max-md:hidden'
          )}
        >
          {hiddenError ? (
            <p className="text-sm text-destructive-text md:hidden">
              Fix the number in {hiddenError.label} before you save.
            </p>
          ) : null}
          {message?.type === 'error' && (
            <div role="alert" className="max-w-md text-sm text-destructive-text sm:text-right">
              <p className="font-semibold">{"Your changes weren't saved."}</p>
              <p>{message.text}</p>
            </div>
          )}
          <p role="status" className="text-sm text-muted-foreground empty:sr-only">
            {message?.type === 'success' ? message.text : null}
          </p>
          <button
            type="button"
            onClick={() => void handleSaveSettings()}
            disabled={formDisabled || sectionsWithErrors.length > 0}
            className={buttonStyles({ variant: 'primary' })}
          >
            {isSaving ? (
              <>
                <Spinner size="sm" inherit />
                Saving…
              </>
            ) : (
              'Save league settings'
            )}
          </button>
        </div>
      )}

      <div
        id="settings-competition"
        className={cn(
          'flex scroll-mt-24 flex-col gap-6 max-md:gap-4',
          sectionClass('settings-competition')
        )}
      >
        <CompetitionSettingsPanel
          leagueId={league.id}
          currentUserId={currentUserId}
          fixtureGenerationMode={settings.scoring.fixtureGenerationMode}
          onFixtureGenerationModeChange={updateFixtureGenerationMode}
          onUnsavedChange={setCompetitionUnsaved}
        />
        {canAccessCompetitionRules ? <RosterCorrectionPanel leagueId={league.id} /> : null}
      </div>
      {dialog}
    </div>
  );
}
