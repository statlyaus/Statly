'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import { MIN_LEAGUE_TEAMS } from '@/lib/leagues/leagueCapacity';
import {
  draftScheduleFromInstant,
  type DraftScheduleValue,
  resolveDraftSchedule,
} from '@/lib/draftSchedule';
import {
  DEFAULT_DRAFT_POSITION_LIMITS,
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  normalizeDraftPickOrderMode,
  normalizeDraftPositionLimits,
  type PositionLimitKey,
} from '@/lib/draftSettings';
import { isValidTimeZone } from '@/lib/timezone';
import type { League } from '@/types/leagues';
import {
  buildDraftCreatePayload,
  buildDraftParticipants,
  DRAFT_START_OFFSET_MS,
  type DraftManagerProps,
  type DraftResponseShape,
  type DraftSettings,
  type ExistingDraft,
  getMinimumDraftStartDate,
  getOrderedDraftMembers,
  type LeagueDraftReadModel,
  toDraftScheduleValue,
  toExistingDraft,
  toScheduledTime,
} from '../draftManagerHelpers';

const CONNECTIVITY_ERROR_MESSAGE =
  'Unable to connect to the server. Please check your connection and try again.';

function isConnectivityError(error: Error): boolean {
  const message = error.message;
  return (
    message.includes('Failed to fetch') ||
    message.includes('Load failed') ||
    message.includes('NetworkError') ||
    message.includes('fetch failed')
  );
}

function isDraftLinkedToLeague(league: League, createdDraft: DraftResponseShape): boolean {
  return createdDraft.leagueId === league.id || createdDraft.league?.id === league.id;
}

import { useDraftOrder } from './useDraftOrder';

function parseInitialDraftTime(draftDate: string | undefined, timeZone: string): string {
  if (!draftDate) return '';
  const parsed = new Date(draftDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return toScheduledTime(draftScheduleFromInstant(parsed, timeZone));
}

function resolveInitialTimeZone(leagueTimeZone?: string): string {
  return leagueTimeZone && isValidTimeZone(leagueTimeZone) ? leagueTimeZone : 'Australia/Melbourne';
}

/** Commissioner draft setup: readiness, settings, draft order and creating the league's draft. */
export function useDraftManager({
  league,
  members,
  currentUserId,
  onOpenPlayersResearch,
  onDraftCreated,
  onJoinDraftRoom,
}: DraftManagerProps) {
  const router = useRouter();
  const [showDraftSettings, setShowDraftSettings] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [isLoadingDraft, setIsLoadingDraft] = useState(true);
  const [existingDraft, setExistingDraft] = useState<ExistingDraft | null>(null);
  // The league page's readiness, until this tab reads its own: a draft made here changes it.
  const [draftReadiness, setDraftReadiness] = useState(league.draftReadiness ?? null);
  const [error, setError] = useState<string | null>(null);
  // Creating the draft saves whatever this page shows, so it waits for the league's own settings.
  const [savedSettingsStatus, setSavedSettingsStatus] = useState<'loading' | 'loaded' | 'failed'>(
    'loading'
  );
  const [savedSettingsAttempt, setSavedSettingsAttempt] = useState(0);

  const [draftSettings, setDraftSettings] = useState<DraftSettings>(() => {
    const initialTimeZone = resolveInitialTimeZone(league.timeZone);
    return {
      scheduledTime: parseInitialDraftTime(league.draftDate, initialTimeZone),
      draftType: league.draftType === 'linear' ? 'linear' : 'snake',
      timePerPick: 120,
      overnightPauseStartHour: null,
      overnightPauseEndHour: null,
      timeZone: initialTimeZone,
      enableReminders: true,
      pickOrder: normalizeDraftPickOrderMode(league.pickOrder),
      positionLimits: { ...DEFAULT_DRAFT_POSITION_LIMITS },
    };
  });

  const { draftOrderMembers, draftOrderRandomized, randomizeDraftOrder, reorderDraftOrder } =
    useDraftOrder(members, (pickOrder) => setDraftSettings((prev) => ({ ...prev, pickOrder })));

  const currentMember = members.find((member) => member.userId === currentUserId);
  // Mirrors the server's rule (`membership.canManage`): the league owner or a co-commissioner. Every
  // member carries a role, so a role name is not commissioner access. The server still decides.
  const isCommissioner =
    (Boolean(currentUserId) && currentUserId === league.ownerId) ||
    currentMember?.isCoCommissioner === true;
  const hasEnoughMembers = members.length >= MIN_LEAGUE_TEAMS;
  const canCreateDraft = isCommissioner && hasEnoughMembers && !existingDraft;

  const refreshDraftState = useCallback(async () => {
    try {
      const response = await fetchApi(`leagues/${league.id}/draft`);
      const data = response.data as LeagueDraftReadModel | undefined;
      if (response.success && data?.draftReadiness) setDraftReadiness(data.draftReadiness);
      if (response.success && data?.draft) {
        setExistingDraft(toExistingDraft(data.draft));
      } else if (response.success) {
        setExistingDraft(null);
      }
    } catch (error) {
      // Handle different types of errors
      if (error instanceof Error) {
        if (isConnectivityError(error)) {
          console.warn('Development server not running or API unreachable');
          setError(CONNECTIVITY_ERROR_MESSAGE);
        } else {
          console.error('Error checking existing draft:', error);
          setError(`Failed to check draft status: ${error.message}`);
        }
      } else {
        console.error('Unknown error checking draft:', error);
        setError('An unexpected error occurred while checking draft status');
      }
    } finally {
      setIsLoadingDraft(false);
    }
  }, [league.id]);

  // Seed schedule defaults from saved league settings, falling back to browser time zone and defaults only when unset.
  useEffect(() => {
    setDraftSettings((prev) => {
      let next = prev;

      if (!league.timeZone) {
        try {
          const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
          if (userTimeZone && isValidTimeZone(userTimeZone) && userTimeZone !== next.timeZone) {
            next = { ...next, timeZone: userTimeZone };
          }
        } catch {
          // Ignore if not available
        }
      }

      if (!next.scheduledTime) {
        const defaultSchedule = draftScheduleFromInstant(
          new Date(Date.now() + DRAFT_START_OFFSET_MS),
          next.timeZone
        );
        next = {
          ...next,
          scheduledTime: toScheduledTime(defaultSchedule),
        };
      }

      return next;
    });

    let cancelled = false;
    void fetchApi(`leagues/${league.id}/settings`)
      .then((response) => {
        if (cancelled) return;
        if (!response?.success || !response.data) throw new Error('League settings unavailable');
        const { draft: saved = {}, roster } = response.data as {
          draft?: {
            draftDate?: string | null;
            timeZone?: string | null;
            draftType?: string | null;
            pickOrder?: string | null;
            timePerPick?: number | null;
            overnightPauseStartHour?: number | null;
            overnightPauseEndHour?: number | null;
          };
          roster?: { positionLimits?: Partial<Record<PositionLimitKey, number>> | null };
        };
        setDraftSettings((prev) => {
          const nextTimeZone =
            saved.timeZone && isValidTimeZone(saved.timeZone) ? saved.timeZone : prev.timeZone;
          const savedScheduled = saved.draftDate
            ? parseInitialDraftTime(saved.draftDate, nextTimeZone)
            : '';
          return {
            ...prev,
            timeZone: nextTimeZone,
            scheduledTime: savedScheduled || prev.scheduledTime,
            draftType:
              saved.draftType === 'linear' || saved.draftType === 'snake'
                ? saved.draftType
                : prev.draftType,
            pickOrder: saved.pickOrder
              ? normalizeDraftPickOrderMode(saved.pickOrder)
              : prev.pickOrder,
            timePerPick:
              typeof saved.timePerPick === 'number' && saved.timePerPick > 0
                ? saved.timePerPick
                : prev.timePerPick,
            overnightPauseStartHour:
              typeof saved.overnightPauseStartHour === 'number'
                ? saved.overnightPauseStartHour
                : null,
            overnightPauseEndHour:
              typeof saved.overnightPauseEndHour === 'number' ? saved.overnightPauseEndHour : null,
            positionLimits: roster?.positionLimits
              ? normalizeDraftPositionLimits(roster.positionLimits)
              : prev.positionLimits,
          };
        });
        setSavedSettingsStatus('loaded');
      })
      .catch((error: unknown) => {
        console.error('Saved draft settings could not be loaded', error);
        if (!cancelled) setSavedSettingsStatus('failed');
      });

    return () => {
      cancelled = true;
    };
  }, [league.id, league.timeZone, savedSettingsAttempt]);

  const retrySavedSettings = () => {
    setSavedSettingsStatus('loading');
    setSavedSettingsAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    void refreshDraftState();
  }, [refreshDraftState]);

  // The box only sends a whole number in range, so it is stored as typed.
  const updatePositionLimit = (key: PositionLimitKey, value: number) => {
    setDraftSettings((prev) => ({
      ...prev,
      positionLimits: { ...prev.positionLimits, [key]: value },
    }));
  };

  const updateDraftSchedule = (value: DraftScheduleValue) => {
    setError(null);
    setDraftSettings((prev) => ({
      ...prev,
      scheduledTime: toScheduledTime(value),
      timeZone: value.timeZone,
    }));
  };

  const createDraft = async () => {
    if (!canCreateDraft || savedSettingsStatus !== 'loaded') return;

    setSavingDraft(true);
    setError(null);

    try {
      const scheduleResolution = resolveDraftSchedule(
        toDraftScheduleValue(draftSettings),
        getMinimumDraftStartDate()
      );
      if (scheduleResolution.status !== 'valid') {
        setError(
          scheduleResolution.status === 'invalid'
            ? scheduleResolution.error.message
            : 'Choose a draft date and start time.'
        );
        return;
      }

      const orderedMembers = getOrderedDraftMembers({
        members,
        draftOrderMembers,
        draftSettings,
        draftOrderRandomized,
      });
      const participants = buildDraftParticipants({ orderedMembers, league });
      const draftPayload = buildDraftCreatePayload({
        league,
        members,
        draftSettings,
        participants,
      });

      const response = await fetchApi('drafts', {
        method: 'POST',
        body: JSON.stringify(draftPayload),
      });

      if (response.success) {
        const createdDraft = response.data as DraftResponseShape;

        if (!isDraftLinkedToLeague(league, createdDraft)) {
          throw new Error('Draft was created without the expected league link');
        }

        setExistingDraft(toExistingDraft(createdDraft));
        await refreshDraftState();

        setShowDraftSettings(false);

        const draftId = createdDraft.id;
        if (onDraftCreated) {
          onDraftCreated(draftId);
        } else {
          // Navigate to draft room by default
          router.push(`/drafts/${draftId}`);
        }
      } else {
        throw new Error(response.error || 'Failed to create draft');
      }
    } catch (error) {
      if (error instanceof Error) {
        if (isConnectivityError(error)) {
          setError(CONNECTIVITY_ERROR_MESSAGE);
        } else {
          setError(error.message);
        }
      } else {
        setError('Failed to create draft');
      }
      console.error('Draft creation error:', error);
      // The draft may exist by now: a manager who joined while this form was open can have made it.
      await refreshDraftState();
    } finally {
      setSavingDraft(false);
    }
  };

  const joinDraftRoom = () => {
    if (existingDraft) {
      if (onJoinDraftRoom) {
        onJoinDraftRoom(existingDraft.id);
      } else {
        router.push(`/drafts/${existingDraft.id}`);
      }
    }
  };

  const draftSchedule = toDraftScheduleValue(draftSettings);
  const rosterSize = getRosterSizeFromPositionLimits(draftSettings.positionLimits);
  const benchSize = getBenchSizeFromPositionLimits(draftSettings.positionLimits);
  // Every spot is drafted, the bench included.
  const draftRounds = rosterSize + benchSize;
  const totalDraftPicks = members.length * draftRounds;
  const readinessItems = [
    {
      label: 'League members',
      detail: `${members.length}/${league.maxTeams} teams joined`,
      complete: hasEnoughMembers,
      incompleteLabel: 'Need at least 4 teams',
    },
    {
      label: 'Commissioner access',
      detail: isCommissioner
        ? 'You can configure and launch the draft'
        : 'Owner or co-commissioner only',
      complete: isCommissioner,
      incompleteLabel: 'Commissioner only',
    },
    {
      label: 'Roster shape',
      detail: `${rosterSize} roster spots per team, ${benchSize} bench`,
      complete: true,
      incompleteLabel: '',
    },
  ];

  return {
    league,
    members,
    currentUserId,
    onOpenPlayersResearch,
    onDraftCreated,
    onJoinDraftRoom,
    showDraftSettings,
    setShowDraftSettings,
    savingDraft,
    setSavingDraft,
    isLoadingDraft,
    existingDraft,
    setExistingDraft,
    draftReadiness,
    error,
    savedSettingsStatus,
    retrySavedSettings,
    setError,
    draftOrderRandomized,
    draftSettings,
    setDraftSettings,
    currentMember,
    isCommissioner,
    hasEnoughMembers,
    canCreateDraft,
    draftOrderMembers,
    refreshDraftState,
    randomizeDraftOrder,
    reorderDraftOrder,
    updatePositionLimit,
    updateDraftSchedule,
    createDraft,
    joinDraftRoom,
    draftSchedule,
    rosterSize,
    benchSize,
    draftRounds,
    totalDraftPicks,
    readinessItems,
  };
}

export type DraftManagerState = ReturnType<typeof useDraftManager>;
