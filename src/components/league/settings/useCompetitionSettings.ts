'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { authenticatedFetch } from '@/lib/authenticatedFetch';

import {
  isAbortError,
  parseExcludedRounds,
  type CompetitionMutationResponse,
  type CompetitionRules,
  type CompetitionSettingsPanelProps,
  type CompetitionSnapshot,
  type FixtureDraft,
} from './competitionSettingsModel';

const LOAD_FAILED = 'Competition settings did not load. Try again in a few minutes.';
/** A failure can come after the write, so it never says that nothing was saved. */
const CHANGE_UNCONFIRMED =
  'We cannot confirm your change was saved. Reload the page to check, then try again.';

/** Loads the league's competition and runs the commissioner's rule, deadline and fixture changes. */
export function useCompetitionSettings({
  leagueId,
  currentUserId,
  fixtureGenerationMode,
  onFixtureGenerationModeChange,
}: CompetitionSettingsPanelProps) {
  const [snapshot, setSnapshot] = useState<CompetitionSnapshot | null>(null);
  const [rules, setRules] = useState<CompetitionRules | null>(null);
  const [excludedRounds, setExcludedRounds] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [fallbackRound, setFallbackRound] = useState('');
  const [fallbackLockAt, setFallbackLockAt] = useState('');
  const [fixtureDrafts, setFixtureDrafts] = useState<Record<string, FixtureDraft>>({});
  const loadGenerationRef = useRef(0);
  const loadAbortControllerRef = useRef<AbortController | null>(null);
  const mutationGenerationRef = useRef(0);
  const mutationAbortControllerRef = useRef<AbortController | null>(null);

  const isPublished = snapshot?.status !== 'SETUP';
  const canManage = Boolean(snapshot?.canManage);
  const editable = canManage && !isPublished && !isSaving;
  const effectiveRules = useMemo(
    () => (rules ? { ...rules, fixtureGenerationMode } : null),
    [fixtureGenerationMode, rules]
  );
  const preflightSummary = useMemo(() => {
    if (!snapshot || !effectiveRules) return null;
    return `${snapshot.teamCount} teams, ${effectiveRules.regularSeasonRounds} regular rounds, ${effectiveRules.finalsTeams || 'no'} finals teams, ${effectiveRules.interchangeSlots} interchange slots`;
  }, [effectiveRules, snapshot]);

  const onFixtureGenerationModeChangeRef = useRef(onFixtureGenerationModeChange);
  onFixtureGenerationModeChangeRef.current = onFixtureGenerationModeChange;

  const loadSnapshot = useCallback(
    async ({ preserveMessage = false }: { preserveMessage?: boolean } = {}) => {
      const controller = new AbortController();
      const generation = loadGenerationRef.current + 1;
      loadGenerationRef.current = generation;
      loadAbortControllerRef.current?.abort();
      loadAbortControllerRef.current = controller;
      setIsLoading(true);
      try {
        const response = await authenticatedFetch(
          `/api/leagues/${leagueId}/competition`,
          { signal: controller.signal },
          currentUserId
        );
        // An outage can answer with no body, which is not JSON.
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.success) throw new Error(payload?.error ?? LOAD_FAILED);
        if (controller.signal.aborted || generation !== loadGenerationRef.current) return;

        const nextSnapshot = payload.data as CompetitionSnapshot;
        setSnapshot(nextSnapshot);
        setRules(nextSnapshot.rules);
        onFixtureGenerationModeChangeRef.current(nextSnapshot.rules.fixtureGenerationMode);
        setExcludedRounds(nextSnapshot.rules.excludedAflRounds.join(', '));
        setFixtureDrafts(
          Object.fromEntries(
            nextSnapshot.rounds.flatMap((competitionRound) => [
              ...competitionRound.matchups.map((matchup) => [
                matchup.id,
                {
                  matchupId: matchup.id,
                  homeMemberId: matchup.homeMemberId ?? '',
                  awayMemberId: matchup.awayMemberId ?? '',
                  byeMemberId: matchup.byeMemberId ?? '',
                },
              ]),
              [
                `new-${competitionRound.round}`,
                { matchupId: null, homeMemberId: '', awayMemberId: '', byeMemberId: '' },
              ],
            ])
          )
        );
        if (!preserveMessage) setMessage(null);
      } catch (error) {
        if (
          controller.signal.aborted ||
          generation !== loadGenerationRef.current ||
          isAbortError(error)
        ) {
          return;
        }
        setMessage(error instanceof Error ? error.message : LOAD_FAILED);
      } finally {
        if (generation === loadGenerationRef.current) {
          if (loadAbortControllerRef.current === controller) loadAbortControllerRef.current = null;
          setIsLoading(false);
        }
      }
    },
    [currentUserId, leagueId]
  );

  useEffect(() => {
    mutationAbortControllerRef.current?.abort();
    mutationAbortControllerRef.current = null;
    mutationGenerationRef.current += 1;
    setIsSaving(false);
    void loadSnapshot();
    return () => {
      loadAbortControllerRef.current?.abort();
      loadGenerationRef.current += 1;
      mutationAbortControllerRef.current?.abort();
      mutationGenerationRef.current += 1;
    };
  }, [loadSnapshot]);

  /**
   * Sends one change to the competition endpoint. A newer change or a reload aborts this one, and
   * only the latest change may report a message or clear the saving state.
   */
  async function mutate({
    method,
    body,
    readError = (payload) => payload.error,
    onSaved,
  }: {
    method: 'PUT' | 'POST' | 'PATCH';
    body: unknown;
    readError?: (payload: CompetitionMutationResponse) => string | undefined;
    onSaved: (payload: CompetitionMutationResponse) => void | Promise<void>;
  }) {
    const controller = new AbortController();
    const generation = mutationGenerationRef.current + 1;
    mutationGenerationRef.current = generation;
    mutationAbortControllerRef.current?.abort();
    mutationAbortControllerRef.current = controller;
    setMessage(null);
    setIsSaving(true);
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${leagueId}/competition`,
        {
          method,
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        currentUserId
      );
      const payload = (await response
        .json()
        .catch(() => null)) as CompetitionMutationResponse | null;
      if (!response.ok || !payload?.success) {
        throw new Error((payload && readError(payload)) ?? CHANGE_UNCONFIRMED);
      }
      if (controller.signal.aborted || generation !== mutationGenerationRef.current) return;
      await onSaved(payload);
    } catch (error) {
      if (
        controller.signal.aborted ||
        generation !== mutationGenerationRef.current ||
        isAbortError(error)
      ) {
        return;
      }
      setMessage(error instanceof Error ? error.message : CHANGE_UNCONFIRMED);
    } finally {
      if (generation === mutationGenerationRef.current) {
        if (mutationAbortControllerRef.current === controller) {
          mutationAbortControllerRef.current = null;
        }
        setIsSaving(false);
      }
    }
  }

  async function saveRules() {
    if (!effectiveRules) return;
    await mutate({
      method: 'PUT',
      body: {
        rules: { ...effectiveRules, excludedAflRounds: parseExcludedRounds(excludedRounds) },
      },
      onSaved: (payload) => {
        const nextRules = payload.data.rules;
        setRules(nextRules);
        onFixtureGenerationModeChange(nextRules.fixtureGenerationMode);
        setMessage('Competition rules saved. Publish when the preflight is complete.');
      },
    });
  }

  /** Imported teams nobody has claimed, or 0 when that cannot be read: it only adds a warning. */
  async function countUnclaimedTeams(): Promise<number> {
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/migration-slots`,
        undefined,
        currentUserId
      );
      const payload = (await response.json()) as { data?: { slots?: { status: string }[] } };
      return payload.data?.slots?.filter((slot) => slot.status === 'UNCLAIMED').length ?? 0;
    } catch {
      return 0;
    }
  }

  async function publish() {
    if (!effectiveRules) return;
    await mutate({
      method: 'POST',
      body: {
        rules: { ...effectiveRules, excludedAflRounds: parseExcludedRounds(excludedRounds) },
      },
      readError: (payload) => payload.details?.join(' ') ?? payload.error,
      onSaved: async (payload) => {
        setMessage(`Competition published as fixture version ${payload.data.fixtureVersion}.`);
        await loadSnapshot({ preserveMessage: true });
      },
    });
  }

  async function saveFallbackDeadline() {
    if (!fallbackRound || !fallbackLockAt) return;
    await mutate({
      method: 'PATCH',
      body: {
        action: 'SET_DEADLINE',
        round: Number(fallbackRound),
        fallbackLockAt: new Date(fallbackLockAt).toISOString(),
      },
      onSaved: async () => {
        setMessage('Round-wide fallback deadline saved.');
        setFallbackLockAt('');
        await loadSnapshot({ preserveMessage: true });
      },
    });
  }

  async function saveFixture(round: number, draftKey: string) {
    const draft = fixtureDrafts[draftKey];
    if (!draft) return;
    await mutate({
      method: 'PATCH',
      body: {
        action: 'SAVE_FIXTURE',
        round,
        fixture: {
          matchupId: draft.matchupId,
          homeMemberId: draft.homeMemberId || null,
          awayMemberId: draft.awayMemberId || null,
          byeMemberId: draft.byeMemberId || null,
        },
      },
      onSaved: async () => {
        setMessage(
          `Round ${round} fixture saved. Any affected matchup score was cleared, and standings were recalculated when required.`
        );
        await loadSnapshot({ preserveMessage: true });
      },
    });
  }

  async function deleteFixture(round: number, matchupId: string) {
    await mutate({
      method: 'PATCH',
      body: { action: 'DELETE_FIXTURE', round, matchupId },
      onSaved: async () => {
        setMessage(`Round ${round} fixture deleted.`);
        await loadSnapshot({ preserveMessage: true });
      },
    });
  }

  return {
    fixtureGenerationMode,
    onFixtureGenerationModeChange,
    snapshot,
    rules,
    setRules,
    excludedRounds,
    setExcludedRounds,
    message,
    isLoading,
    isSaving,
    fallbackRound,
    setFallbackRound,
    fallbackLockAt,
    setFallbackLockAt,
    fixtureDrafts,
    setFixtureDrafts,
    isPublished,
    canManage,
    editable,
    effectiveRules,
    preflightSummary,
    saveRules,
    publish,
    countUnclaimedTeams,
    saveFallbackDeadline,
    saveFixture,
    deleteFixture,
  };
}

export type CompetitionSettingsState = ReturnType<typeof useCompetitionSettings>;
