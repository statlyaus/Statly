'use client';

import Link from 'next/link';
import type { League } from '@/types/leagues';
import { alertStyles, buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { CompetitionSettingsPanel } from './CompetitionSettingsPanel';
import { ScoringSettingsPanel } from './ScoringSettingsPanel';
import { LeagueBasicsSection } from './LeagueBasicsSection';
import { LeagueDraftSettingsSection } from './LeagueDraftSettingsSection';
import { LeagueRosterSettingsSection } from './LeagueRosterSettingsSection';
import { LeagueAutoPickWaiverSection } from './LeagueAutoPickWaiverSection';
import { useLeagueSettings } from './useLeagueSettings';

export function LeagueSettingsPanel({
  league,
  memberCount,
  isAdmin,
  canAccessCompetitionRules,
  isActive,
  currentUserId,
}: {
  league: League;
  memberCount: number;
  isAdmin: boolean;
  canAccessCompetitionRules: boolean;
  isActive: boolean;
  currentUserId?: string;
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
    formDisabled,
    hasFieldErrors,
    reportFieldError,
    draftStructureLock,
  } = form;

  if (!isAdmin && canAccessCompetitionRules) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Competition rules</h2>
          <p className="mt-1 text-sm text-muted-foreground">Co-commissioner controls</p>
        </div>
        <CompetitionSettingsPanel
          leagueId={league.id}
          currentUserId={currentUserId}
          fixtureGenerationMode={settings.scoring.fixtureGenerationMode}
          onFixtureGenerationModeChange={updateFixtureGenerationMode}
        />
      </div>
    );
  }

  const isOwner = Boolean(currentUserId) && currentUserId === league.ownerId;

  const settingsHeader = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-foreground">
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
              className={`${textLinkStyles} text-sm`}
            >
              Manage managers and transfer ownership
            </Link>
          )}
          {isLoading && (
            <span className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground">
              Loading
            </span>
          )}
        </div>
      </div>
      <nav aria-label="League settings sections" className="flex flex-wrap gap-2">
        <a href="#settings-general" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
          General
        </a>
        <a href="#settings-scoring" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
          Scoring
        </a>
        <a href="#settings-draft-roster" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
          Draft &amp; Roster
        </a>
        <a href="#settings-competition" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
          Competition
        </a>
      </nav>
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
    <div className="flex flex-col gap-6">
      {settingsHeader}

      <fieldset disabled={formDisabled} className="flex flex-col gap-6 disabled:opacity-75">
        <div id="settings-general" className="scroll-mt-24">
          <LeagueBasicsSection
            form={form}
            league={league}
            memberCount={memberCount}
            currentUserId={currentUserId}
          />
        </div>

        <div id="settings-scoring" className="scroll-mt-24">
          <ScoringSettingsPanel
            value={settings.scoring}
            lockReason={settings.locks.scoring}
            disabled={formDisabled}
            onFieldError={reportFieldError}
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

        <div id="settings-draft-roster" className="flex scroll-mt-24 flex-col gap-6">
          <LeagueDraftSettingsSection form={form} />

          <LeagueRosterSettingsSection form={form} />

          <LeagueAutoPickWaiverSection form={form} />
        </div>
      </fieldset>

      {isAdmin && (
        // The save result sits beside the button, so it is seen after saving a long form. A failure
        // stays until the next save; the polite status region is always mounted so it is announced.
        <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center sm:justify-end">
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
            disabled={formDisabled || hasFieldErrors}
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

      <div id="settings-competition" className="scroll-mt-24">
        <CompetitionSettingsPanel
          leagueId={league.id}
          currentUserId={currentUserId}
          fixtureGenerationMode={settings.scoring.fixtureGenerationMode}
          onFixtureGenerationModeChange={updateFixtureGenerationMode}
        />
      </div>
    </div>
  );
}
