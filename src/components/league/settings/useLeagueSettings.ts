import { useEffect, useRef, useState } from 'react';
import type { League, LeagueFixtureGenerationMode } from '@/types/leagues';
import { REQUEST_FAILED_MESSAGE } from '@/lib/api';
import {
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  type PositionLimitKey,
} from '@/lib/draftSettings';
import { MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { useFieldErrors } from '@/components/ui/WholeNumberField';
import {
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
 * until that load succeeds, and saves the whole form back.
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
  // The pick order the server last gave. Changing it to random redraws the draft order, so a save
  // sends it only when it was changed in this form; the Draft tab may have set it since.
  const [loadedPickOrder, setLoadedPickOrder] = useState(settings.draft.pickOrder);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<LeagueSettingsMessage | null>(null);
  // The settings a "saved" message describes; once they change again the message no longer applies.
  const [savedSettings, setSavedSettings] = useState<LeagueSettingsResponse | null>(null);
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
          throw new Error(payload.error ?? REQUEST_FAILED_MESSAGE);
        }

        if (controller.signal.aborted || generation !== loadGenerationRef.current) return;
        const loaded = normalizeLeagueSettingsPayload(payload.data, league);
        setSettings(loaded);
        setLoadedPickOrder(loaded.draft.pickOrder);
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
    setSettings((current) => {
      const nextLimits = {
        ...current.roster.positionLimits,
        [key]: value,
      };
      const maxKeepers = Math.min(
        MAX_KEEPER_COUNT,
        getRosterSizeFromPositionLimits(nextLimits) + getBenchSizeFromPositionLimits(nextLimits)
      );
      const nextKeeperCount = Math.min(current.draft.keeperCount, maxKeepers);
      return {
        ...current,
        roster: {
          ...current.roster,
          positionLimits: nextLimits,
        },
        draft: {
          ...current.draft,
          keeperCount: nextKeeperCount,
          ...(nextKeeperCount === 0 ? { keeperLockAt: null } : {}),
        },
      };
    });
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
      const { pickOrder, ...draft } = settings.draft;
      const response = await authenticatedFetch(
        `/api/leagues/${league.id}/settings`,
        {
          method: 'PUT',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...settings,
            draft: pickOrder === loadedPickOrder ? draft : settings.draft,
          }),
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
      setLoadedPickOrder(saved.draft.pickOrder);
      setSavedSettings(saved);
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

  const updateFixtureGenerationMode = (fixtureGenerationMode: LeagueFixtureGenerationMode) => {
    setSettings((current) => ({
      ...current,
      scoring: { ...current.scoring, fixtureGenerationMode },
    }));
  };

  return {
    settings,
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
    formDisabled,
    draftStructureLock,
    teamFillPercent,
  };
}

/** The form as one of its sections takes it, with that section's own place to report a bad number. */
export type LeagueSettingsForm = ReturnType<typeof useLeagueSettings> &
  Pick<ReturnType<typeof useFieldErrors>, 'reportFieldError'>;
