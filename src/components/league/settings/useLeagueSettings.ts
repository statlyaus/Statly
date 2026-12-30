import { useEffect, useRef, useState } from 'react';
import type { League, LeagueFixtureGenerationMode } from '@/types/leagues';
import { REQUEST_FAILED_MESSAGE } from '@/lib/api';
import {
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  type PositionLimitKey,
} from '@/lib/draftSettings';
import { MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { announceLeagueChanged } from '@/components/navigation/useLeagueSwitcher';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { useFieldErrors } from '@/components/ui/WholeNumberField';
import {
  changedLeagueSettings,
  createFallbackLeagueSettings,
  normalizeLeagueSettingsPayload,
  type LeagueSettingsMessage,
  type LeagueSettingsResponse,
} from './leagueSettingsNormalize';

interface UseLeagueSettingsOptions {
  league: League;
  memberCount: number;
  isAdmin: boolean;
  isActive: boolean;
  currentUserId?: string;
}

/**
 * The commissioner's league settings form: loads them from the settings route, keeps Save off
 * until that load succeeds, and saves back what was changed.
 */
const SAVE_FAILED_ON_SERVER = 'Something went wrong on our side. Try again in a moment.';
const SAVE_FAILED_OFFLINE = 'Check your connection and try again.';

/** The server answered and refused the save; its message is shown as given. */
class SaveRejected extends Error {}

function saveFailureText(error: unknown): string {
  if (error instanceof SaveRejected) return error.message;
  // fetch rejects with a TypeError when the request never reaches the server.
  if (error instanceof TypeError) return SAVE_FAILED_OFFLINE;
  return SAVE_FAILED_ON_SERVER;
}

export function useLeagueSettings({
  league,
  memberCount,
  isAdmin,
  isActive,
  currentUserId,
}: UseLeagueSettingsOptions) {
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
  // The settings the server last gave. A save sends only what differs from these, so a form left
  // open never puts back a value somebody has changed since.
  const [loadedSettings, setLoadedSettings] = useState(settings);
  const { confirm, dialog } = useConfirmDialog();
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<LeagueSettingsMessage | null>(null);
  // The settings a "saved" message describes; once they change again the message no longer applies.
  const [savedSettings, setSavedSettings] = useState<LeagueSettingsResponse | null>(null);
  const loadGenerationRef = useRef(0);
  const saveGenerationRef = useRef(0);
  const saveAbortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const fallback = createFallbackLeagueSettings(league);
    setSettings(fallback);
    setLoadedSettings(fallback);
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
          throw new Error(payload.error ?? REQUEST_FAILED_MESSAGE);
        }

        if (controller.signal.aborted || generation !== loadGenerationRef.current) return;
        const loaded = normalizeLeagueSettingsPayload(payload.data, league);
        setSettings(loaded);
        setLoadedSettings(loaded);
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
        positionLimits: { ...current.roster.positionLimits, [key]: value },
      },
    }));
  };

  const handleSaveSettings = async () => {
    if (!isAdmin) return;
    if (!settingsLoaded) return;

    // A squad smaller than the keeper number brings it down. Worked out here and not while typing,
    // because a limit can pass through a smaller number on its way to the one that is meant.
    const { positionLimits } = settings.roster;
    const keeperCount = Math.min(
      settings.draft.keeperCount,
      MAX_KEEPER_COUNT,
      getRosterSizeFromPositionLimits(positionLimits) +
        getBenchSizeFromPositionLimits(positionLimits)
    );
    if (keeperCount < loadedSettings.draft.keeperCount) {
      const confirmed = await confirm({
        title:
          keeperCount === 0
            ? 'Turn keepers off?'
            : `Lower keepers to ${keeperCount} for each team?`,
        description:
          keeperCount === 0
            ? 'Every keeper your teams have saved for this season is removed.'
            : `A team that has saved more than ${keeperCount} loses the extra ones, latest first.`,
        confirmLabel: keeperCount === 0 ? 'Turn keepers off' : 'Lower keepers',
        tone: 'danger',
      });
      if (!confirmed) return;
    }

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
          body: JSON.stringify(
            changedLeagueSettings(loadedSettings, {
              ...settings,
              draft: { ...settings.draft, keeperCount },
            })
          ),
        },
        currentUserId
      );
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.success) {
        throw new SaveRejected(
          typeof payload?.error === 'string' && payload.error
            ? payload.error
            : SAVE_FAILED_ON_SERVER
        );
      }

      if (controller.signal.aborted || generation !== saveGenerationRef.current) return;
      const saved = normalizeLeagueSettingsPayload(payload.data, league);
      setSettings(saved);
      setLoadedSettings(saved);
      setSavedSettings(saved);
      announceLeagueChanged();
      setMessage({ type: 'success', text: 'League settings saved.' });
    } catch (error) {
      if (
        controller.signal.aborted ||
        generation !== saveGenerationRef.current ||
        (error instanceof Error && error.name === 'AbortError')
      ) {
        return;
      }
      setMessage({ type: 'error', text: saveFailureText(error) });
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

  // The competition rules below this form edit and save the same fixture mode, so a mode they read
  // from the server is a saved value here too.
  const updateFixtureGenerationMode = (
    fixtureGenerationMode: LeagueFixtureGenerationMode,
    saved = false
  ) => {
    const withMode = (current: LeagueSettingsResponse): LeagueSettingsResponse => ({
      ...current,
      scoring: { ...current.scoring, fixtureGenerationMode },
    });
    setSettings(withMode);
    if (saved) setLoadedSettings(withMode);
  };

  // A co-commissioner edits only the fixture mode here, and their form never loads.
  const hasUnsavedSettings =
    settings.scoring.fixtureGenerationMode !== loadedSettings.scoring.fixtureGenerationMode ||
    (settingsLoaded && JSON.stringify(settings) !== JSON.stringify(loadedSettings));

  return {
    settings,
    hasUnsavedSettings,
    setSettings,
    isLoading,
    settingsLoadFailed,
    isSaving,
    message: message?.type === 'success' && settings !== savedSettings ? null : message,
    retryLoad: () => setLoadAttempt((attempt) => attempt + 1),
    updateLeagueSettings,
    updateDraftSettings,
    updatePositionLimit,
    updateFixtureGenerationMode,
    handleSaveSettings,
    dialog,
    formDisabled,
    draftStructureLock,
    teamFillPercent,
  };
}

/** The form as one of its sections takes it, with that section's own place to report a bad number. */
export type LeagueSettingsForm = ReturnType<typeof useLeagueSettings> &
  Pick<ReturnType<typeof useFieldErrors>, 'reportFieldError'>;
