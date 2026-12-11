'use client';

import { useEffect, useRef, useState } from 'react';
import type { League, LeagueFixtureGenerationMode } from '@/types/leagues';
import {
  POSITION_LIMIT_KEYS,
  TIME_PER_PICK_OPTIONS,
  type DraftAutoPickRules,
  type DraftPickOrderMode,
  type PositionLimitKey,
} from '@/lib/draftSettings';
import { buttonStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { MAX_LEAGUE_TEAMS, MIN_LEAGUE_TEAMS } from '@/lib/leagues/leagueCapacity';
import { CompetitionSettingsPanel } from './CompetitionSettingsPanel';
import { ScoringSettingsPanel } from './ScoringSettingsPanel';
import { SeasonYearControl } from './SeasonYearControl';
import {
  createFallbackLeagueSettings,
  fromDateTimeLocalValue,
  normalizeLeagueSettingsPayload,
  POSITION_LIMIT_LABELS,
  toDateTimeLocalValue,
  type LeagueSettingsDraftType,
  type LeagueSettingsMessage,
  type LeagueSettingsResponse,
  type LeagueSettingsWaiverRule,
} from './leagueSettingsNormalize';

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
}) {
  const [settings, setSettings] = useState<LeagueSettingsResponse>(() =>
    createFallbackLeagueSettings(league)
  );
  const [isLoading, setIsLoading] = useState(false);
  // Save stays off until the settings GET succeeds for this league, so the
  // fallback defaults can never be written over the real settings.
  const [loadState, setLoadState] = useState<{
    status: 'loading' | 'loaded' | 'failed';
    league: League;
  }>(() => ({ status: 'loading', league }));
  const [loadAttempt, setLoadAttempt] = useState(0);
  const settingsLoaded = loadState.status === 'loaded' && loadState.league === league;
  const settingsLoadFailed = loadState.status === 'failed' && loadState.league === league;
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<LeagueSettingsMessage | null>(null);
  const loadGenerationRef = useRef(0);
  const saveGenerationRef = useRef(0);
  const saveAbortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSettings(createFallbackLeagueSettings(league));
  }, [league]);

  useEffect(() => {
    if (!isActive || !isAdmin) return;

    const controller = new AbortController();
    const generation = loadGenerationRef.current + 1;
    loadGenerationRef.current = generation;
    saveAbortControllerRef.current?.abort();
    saveAbortControllerRef.current = null;
    saveGenerationRef.current += 1;
    setIsSaving(false);
    async function loadLeagueSettings() {
      try {
        setIsLoading(true);
        setLoadState({ status: 'loading', league });
        setMessage(null);
        const response = await authenticatedFetch(
          `/api/leagues/${league.id}/settings`,
          { signal: controller.signal },
          currentUserId
        );
        const payload = await response.json();

        if (!response.ok || !payload.success) {
          throw new Error(payload.error ?? `status ${response.status}`);
        }

        if (controller.signal.aborted || generation !== loadGenerationRef.current) return;
        setSettings(normalizeLeagueSettingsPayload(payload.data, league));
        setLoadState({ status: 'loaded', league });
      } catch (error) {
        if (
          controller.signal.aborted ||
          generation !== loadGenerationRef.current ||
          (error instanceof Error && error.name === 'AbortError')
        ) {
          return;
        }
        setLoadState({ status: 'failed', league });
      } finally {
        if (!controller.signal.aborted && generation === loadGenerationRef.current) {
          setIsLoading(false);
        }
      }
    }

    void loadLeagueSettings();
    return () => {
      controller.abort();
      if (generation === loadGenerationRef.current) loadGenerationRef.current += 1;
      saveAbortControllerRef.current?.abort();
      saveGenerationRef.current += 1;
    };
  }, [currentUserId, isActive, isAdmin, league, loadAttempt]);

  const updateLeagueSettings = (updates: Partial<LeagueSettingsResponse['league']>) => {
    setSettings((current) => ({
      ...current,
      league: { ...current.league, ...updates },
    }));
  };

  const updateDraftSettings = (updates: Partial<LeagueSettingsResponse['draft']>) => {
    setSettings((current) => ({
      ...current,
      draft: { ...current.draft, ...updates },
    }));
  };

  const updatePositionLimit = (key: PositionLimitKey, value: number) => {
    setSettings((current) => ({
      ...current,
      roster: {
        ...current.roster,
        positionLimits: {
          ...current.roster.positionLimits,
          [key]: value,
        },
      },
    }));
  };

  const updateAutoPickRules = (updates: Partial<DraftAutoPickRules>) => {
    setSettings((current) => ({
      ...current,
      draft: {
        ...current.draft,
        autoPickRules: { ...current.draft.autoPickRules, ...updates },
      },
    }));
  };

  const handleSaveSettings = async () => {
    if (!isAdmin) return;
    if (!settingsLoaded) return;

    const controller = new AbortController();
    const generation = saveGenerationRef.current + 1;
    saveGenerationRef.current = generation;
    saveAbortControllerRef.current?.abort();
    saveAbortControllerRef.current = controller;
    try {
      setIsSaving(true);
      setMessage(null);
      const response = await authenticatedFetch(
        `/api/leagues/${league.id}/settings`,
        {
          method: 'PUT',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(settings),
        },
        currentUserId
      );
      const payload = await response.json();

      if (!response.ok || !payload.success) {
        throw new Error(payload.error ?? `status ${response.status}`);
      }

      if (controller.signal.aborted || generation !== saveGenerationRef.current) return;
      setSettings(normalizeLeagueSettingsPayload(payload.data, league));
      setMessage({ type: 'success', text: 'League settings saved.' });
    } catch (error) {
      if (
        controller.signal.aborted ||
        generation !== saveGenerationRef.current ||
        (error instanceof Error && error.name === 'AbortError')
      ) {
        return;
      }
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to save league settings.',
      });
    } finally {
      if (generation === saveGenerationRef.current) {
        if (saveAbortControllerRef.current === controller) saveAbortControllerRef.current = null;
        setIsSaving(false);
      }
    }
  };

  const formDisabled = !isAdmin || isSaving || !settingsLoaded;
  const draftStructureLock = settings.locks.draftStructure;
  const teamFillPercent = Math.min(100, Math.round((memberCount / settings.league.maxTeams) * 100));

  const updateFixtureGenerationMode = (fixtureGenerationMode: LeagueFixtureGenerationMode) => {
    setSettings((current) => ({
      ...current,
      scoring: { ...current.scoring, fixtureGenerationMode },
    }));
  };

  if (!isAdmin && canAccessCompetitionRules) {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="text-xl font-semibold text-foreground">Competition Rules</h2>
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

  const settingsHeader = (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 className="text-xl font-semibold text-foreground">League Settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {isAdmin ? 'Commissioner controls' : 'Read-only league settings'}
        </p>
      </div>
      {isLoading && (
        <span className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground">
          Loading
        </span>
      )}
    </div>
  );

  if (settingsLoadFailed) {
    return (
      <div className="flex flex-col gap-6">
        {settingsHeader}
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-4"
        >
          <p className="text-sm font-semibold text-foreground">Settings could not load.</p>
          <p className="text-sm text-muted-foreground">
            Nothing has been changed. Try again to load this league&apos;s settings before editing
            them.
          </p>
          <div>
            <button
              type="button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              className={buttonStyles()}
            >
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

      {message && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${
            message.type === 'success'
              ? 'border-border bg-muted text-foreground'
              : 'border-destructive/20 bg-destructive/10 text-destructive-text'
          }`}
        >
          {message.text}
        </div>
      )}

      <fieldset disabled={formDisabled} className="flex flex-col gap-6 disabled:opacity-75">
        <section className="rounded-lg border border-border bg-card p-5">
          <h3 className="text-base font-semibold text-foreground">Basic Information</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              League Name
              <input
                type="text"
                value={settings.league.name}
                onChange={(event) => updateLeagueSettings({ name: event.target.value })}
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar disabled:bg-muted"
              />
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              League Code
              <input
                type="text"
                value={settings.league.code}
                readOnly
                className="h-10 rounded-md border border-border bg-muted px-3 font-mono text-muted-foreground"
              />
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Max Teams
              <input
                type="number"
                min={MIN_LEAGUE_TEAMS}
                max={MAX_LEAGUE_TEAMS}
                value={settings.league.maxTeams}
                onChange={(event) =>
                  updateLeagueSettings({
                    maxTeams: Number.parseInt(event.target.value, 10) || MIN_LEAGUE_TEAMS,
                  })
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              />
            </label>
            <SeasonYearControl leagueId={league.id} currentUserId={currentUserId} />
            <div className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Team Count
              <div className="rounded-md border border-border bg-muted p-3">
                <div className="flex items-center justify-between text-sm">
                  <span>{memberCount} teams filled</span>
                  <span>{settings.league.maxTeams} max</span>
                </div>
                <div className="mt-3 h-2 rounded-full bg-muted">
                  <div
                    className="h-2 rounded-full bg-brand-bar"
                    style={{ width: `${teamFillPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        <ScoringSettingsPanel
          value={settings.scoring}
          lockReason={settings.locks.scoring}
          disabled={formDisabled}
          onChange={(scoring) => setSettings((current) => ({ ...current, scoring }))}
          format={settings.format}
          formatLockReason={draftStructureLock}
          onFormatChange={(format) =>
            setSettings((current) => ({
              ...current,
              format,
              // A Bloodsucker league runs rolling waivers with no FAAB (BR-03).
              ...(format.leagueFormat === 'BLOODSUCKER'
                ? {
                    waiver: { ...current.waiver, waiverRule: 'rolling' as const, faabBudget: null },
                  }
                : {}),
            }))
          }
        />

        <CompetitionSettingsPanel
          leagueId={league.id}
          currentUserId={currentUserId}
          fixtureGenerationMode={settings.scoring.fixtureGenerationMode}
          onFixtureGenerationModeChange={updateFixtureGenerationMode}
        />

        <section className="rounded-lg border border-border bg-card p-5">
          <h3 className="text-base font-semibold text-foreground">Draft Settings</h3>
          {draftStructureLock && (
            <p className="mt-1 text-sm text-muted-foreground">{draftStructureLock}</p>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Draft Date
              <input
                type="datetime-local"
                value={toDateTimeLocalValue(settings.draft.draftDate)}
                onChange={(event) =>
                  updateDraftSettings({ draftDate: fromDateTimeLocalValue(event.target.value) })
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              />
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Draft Type
              <select
                value={settings.draft.draftType}
                disabled={Boolean(draftStructureLock)}
                onChange={(event) =>
                  updateDraftSettings({
                    draftType: event.target.value as LeagueSettingsDraftType,
                  })
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              >
                <option value="snake">Snake</option>
                <option value="linear">Linear</option>
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Pick Order
              <select
                value={settings.draft.pickOrder}
                disabled={Boolean(draftStructureLock)}
                onChange={(event) =>
                  updateDraftSettings({ pickOrder: event.target.value as DraftPickOrderMode })
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              >
                <option value="random">Random</option>
                <option value="manual">Manual</option>
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Time Per Pick
              <select
                value={settings.draft.timePerPick}
                onChange={(event) =>
                  updateDraftSettings({
                    timePerPick: Number.parseInt(event.target.value, 10),
                  })
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              >
                {TIME_PER_PICK_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Time Zone
              <input
                type="text"
                value={settings.draft.timeZone}
                onChange={(event) => updateDraftSettings({ timeZone: event.target.value })}
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              />
            </label>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-5">
          <h3 className="text-base font-semibold text-foreground">Roster Settings</h3>
          {draftStructureLock && (
            <p className="mt-1 text-sm text-muted-foreground">{draftStructureLock}</p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {POSITION_LIMIT_KEYS.map((key) => (
              <label key={key} className="flex flex-col gap-2 text-sm font-medium text-foreground">
                {POSITION_LIMIT_LABELS[key]}
                <input
                  type="number"
                  min={0}
                  max={key === 'BENCH' ? 20 : 30}
                  value={settings.roster.positionLimits[key]}
                  disabled={Boolean(draftStructureLock)}
                  onChange={(event) =>
                    updatePositionLimit(key, Number.parseInt(event.target.value, 10) || 0)
                  }
                  className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
                />
              </label>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-5">
          <h3 className="text-base font-semibold text-foreground">Auto-Pick And Waivers</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <label className="flex min-h-10 items-center gap-3 text-sm font-medium text-foreground">
              <input
                type="checkbox"
                checked={settings.draft.autoPickRules.enabled}
                onChange={(event) => updateAutoPickRules({ enabled: event.target.checked })}
                className="size-4 rounded border-border text-brand-bar focus:ring-brand-bar"
              />
              Enable Auto-Pick
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Auto-Pick Strategy
              <select
                value={settings.draft.autoPickRules.strategy}
                onChange={(event) =>
                  updateAutoPickRules({
                    strategy: event.target.value as DraftAutoPickRules['strategy'],
                  })
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              >
                <option value="queue-first">Queue first</option>
                <option value="best-available">Best available</option>
                <option value="fill-positions">Fill positions</option>
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Waiver Rule
              <select
                value={settings.waiver.waiverRule}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    waiver: {
                      ...current.waiver,
                      waiverRule: event.target.value as LeagueSettingsWaiverRule,
                    },
                  }))
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              >
                <option value="weekly" disabled={settings.format.leagueFormat === 'BLOODSUCKER'}>
                  Weekly
                </option>
                <option value="rolling">Rolling</option>
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              FAAB budget
              <input
                type="number"
                min={1}
                step={1}
                placeholder="Off"
                disabled={settings.format.leagueFormat === 'BLOODSUCKER'}
                value={settings.waiver.faabBudget ?? ''}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    waiver: {
                      ...current.waiver,
                      // Empty means FAAB off; the API rejects anything that is not a whole number of at least 1.
                      faabBudget:
                        event.target.value === '' ? null : Number.parseInt(event.target.value, 10),
                    },
                  }))
                }
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              />
              <span className="text-xs font-normal text-muted-foreground">
                Leave blank to use waiver priority order.
              </span>
            </label>
          </div>
        </section>
      </fieldset>

      {isAdmin && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleSaveSettings()}
            disabled={formDisabled}
            className={buttonStyles({ variant: 'primary' })}
          >
            {isSaving ? 'Saving...' : 'Save league settings'}
          </button>
        </div>
      )}
    </div>
  );
}
