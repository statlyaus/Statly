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
  type FixtureSwap,
} from './competitionSettingsModel';
import { useReportUnsaved } from './useReportUnsaved';

const LOAD_FAILED = 'Competition settings did not load. Try again in a few minutes.';
/** A failure can come after the write, so it never says that nothing was saved. */
const CHANGE_UNCONFIRMED =
  'We cannot confirm your change was saved. Reload the page to check, then try again.';

/** What a change to the deadline or one fixture came to, shown beside the button that made it. */
export interface CompetitionResult {
  /** `deadline`, `round-<round>` or the key of the fixture row. */
  at: string;
  text: string;
  isError: boolean;
}

/** Every row the fixture editor can show: what is saved, with any unsaved change over it. */
function buildFixtureDrafts(
  snapshot: CompetitionSnapshot | null,
  edits: Record<string, Partial<FixtureDraft>>
): Record<string, FixtureDraft> {
  const drafts: Record<string, FixtureDraft> = {};
  for (const { round, status, matchups } of snapshot?.rounds ?? []) {
    for (const { id, homeMemberId, awayMemberId, byeMemberId } of matchups) {
      drafts[id] = {
        matchupId: id,
        homeMemberId: homeMemberId ?? '',
        awayMemberId: awayMemberId ?? '',
        byeMemberId: byeMemberId ?? '',
        // A finalised round is read-only, so it shows its result and never an unsaved change.
        ...(status === 'FINAL' ? undefined : edits[id]),
      };
    }
    const newKey = `new-${round}`;
    drafts[newKey] = {
      matchupId: null,
      homeMemberId: '',
      awayMemberId: '',
      byeMemberId: '',
      ...edits[newKey],
    };
  }
  return drafts;
}

/** Loads the league's competition and runs the commissioner's rule, deadline and fixture changes. */
export function useCompetitionSettings({
  leagueId,
  currentUserId,
  fixtureGenerationMode,
  onFixtureGenerationModeChange,
  onUnsavedChange,
}: CompetitionSettingsPanelProps) {
  const [loaded, setLoaded] = useState<{ leagueId: string; snapshot: CompetitionSnapshot } | null>(
    null
  );
  const [rules, setRules] = useState<CompetitionRules | null>(null);
  const [savedRules, setSavedRules] = useState<CompetitionRules | null>(null);
  const [excludedRounds, setExcludedRounds] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<CompetitionResult | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [fallbackRound, setFallbackRound] = useState('');
  const [fallbackLockAt, setFallbackLockAt] = useState('');
  // Only what has been changed and not saved yet, by matchup id or `new-<round>`.
  const [fixtureEdits, setFixtureEdits] = useState<Record<string, Partial<FixtureDraft>>>({});
  const loadGenerationRef = useRef(0);
  const loadAbortControllerRef = useRef<AbortController | null>(null);
  const mutationGenerationRef = useRef(0);
  const mutationAbortControllerRef = useRef<AbortController | null>(null);

  const snapshot = loaded?.leagueId === leagueId ? loaded.snapshot : null;
  // A reload after a save keeps the panel up. Another league's snapshot is never shown.
  const isLoading = !snapshot && (isFetching || loaded !== null);
  const fixtureDrafts = useMemo(
    () => buildFixtureDrafts(snapshot, fixtureEdits),
    [fixtureEdits, snapshot]
  );
  const isPublished = snapshot?.status !== 'SETUP';
  const canManage = Boolean(snapshot?.canManage);
  const editable = canManage && !isPublished && !isSaving;
  const effectiveRules = useMemo(
    () => (rules ? { ...rules, fixtureGenerationMode } : null),
    [fixtureGenerationMode, rules]
  );
  // The fixture mode is left out: the settings form that owns it reports that one.
  const rulesUnsaved =
    JSON.stringify({ ...rules, excludedAflRounds: parseExcludedRounds(excludedRounds) }) !==
    JSON.stringify(savedRules);
  const fixturesUnsaved =
    fallbackLockAt !== '' ||
    JSON.stringify(fixtureDrafts) !== JSON.stringify(buildFixtureDrafts(snapshot, {}));
  const hasUnsavedChanges = canManage && (isPublished ? fixturesUnsaved : rulesUnsaved);
  useReportUnsaved(hasUnsavedChanges, onUnsavedChange);
  const preflightSummary = useMemo(() => {
    if (!snapshot || !effectiveRules) return null;
    return `${snapshot.teamCount} teams, ${effectiveRules.regularSeasonRounds} regular rounds, ${effectiveRules.finalsTeams || 'no'} finals teams, ${effectiveRules.interchangeSlots} interchange slots`;
  }, [effectiveRules, snapshot]);

  const onFixtureGenerationModeChangeRef = useRef(onFixtureGenerationModeChange);
  onFixtureGenerationModeChangeRef.current = onFixtureGenerationModeChange;

  const loadSnapshot = useCallback(
    async ({ preserveMessage = false }: { preserveMessage?: boolean } = {}): Promise<boolean> => {
      const controller = new AbortController();
      const generation = loadGenerationRef.current + 1;
      loadGenerationRef.current = generation;
      loadAbortControllerRef.current?.abort();
      loadAbortControllerRef.current = controller;
      setIsFetching(true);
      try {
        const response = await authenticatedFetch(
          `/api/leagues/${leagueId}/competition`,
          { signal: controller.signal },
          currentUserId
        );
        // An outage can answer with no body, which is not JSON.
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.success) throw new Error(payload?.error ?? LOAD_FAILED);
        if (controller.signal.aborted || generation !== loadGenerationRef.current) return false;

        const nextSnapshot = payload.data as CompetitionSnapshot;
        setLoaded({ leagueId, snapshot: nextSnapshot });
        setRules(nextSnapshot.rules);
        setSavedRules(nextSnapshot.rules);
        onFixtureGenerationModeChangeRef.current(nextSnapshot.rules.fixtureGenerationMode, true);
        setExcludedRounds(nextSnapshot.rules.excludedAflRounds.join(', '));
        if (!preserveMessage) setMessage(null);
        return true;
      } catch (error) {
        if (
          controller.signal.aborted ||
          generation !== loadGenerationRef.current ||
          isAbortError(error)
        ) {
          return false;
        }
        setMessage(error instanceof Error ? error.message : LOAD_FAILED);
        return false;
      } finally {
        if (generation === loadGenerationRef.current) {
          if (loadAbortControllerRef.current === controller) loadAbortControllerRef.current = null;
          setIsFetching(false);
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
    setLoaded(null);
    setFixtureEdits({});
    setResult(null);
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
   * only the latest change may report a message or clear the saving state. A failure shows at `at`,
   * or above the rules without one.
   */
  async function mutate({
    method,
    body,
    readError = (payload) => payload.error,
    at,
    onSaved,
  }: {
    method: 'PUT' | 'POST' | 'PATCH';
    body: unknown;
    at?: string;
    readError?: (payload: CompetitionMutationResponse) => string | undefined;
    onSaved: (payload: CompetitionMutationResponse) => void | Promise<void>;
  }) {
    const controller = new AbortController();
    const generation = mutationGenerationRef.current + 1;
    mutationGenerationRef.current = generation;
    mutationAbortControllerRef.current?.abort();
    mutationAbortControllerRef.current = controller;
    setMessage(null);
    setResult(null);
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
      const text = error instanceof Error ? error.message : CHANGE_UNCONFIRMED;
      if (at) setResult({ at, text, isError: true });
      else setMessage(text);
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
        setSavedRules(nextRules);
        onFixtureGenerationModeChange(nextRules.fixtureGenerationMode, true);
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
      at: 'deadline',
      onSaved: async () => {
        setResult({ at: 'deadline', text: 'Round-wide fallback deadline saved.', isError: false });
        setFallbackLockAt('');
        await loadSnapshot({ preserveMessage: true });
      },
    });
  }

  function editFixture(draftKey: string, patch: Partial<FixtureDraft>) {
    setFixtureEdits((current) => ({ ...current, [draftKey]: { ...current[draftKey], ...patch } }));
  }

  /** Drops one row's edit once the reload shows the saved fixture, so a failed reload keeps it. */
  async function reloadSavedFixture(draftKey: string) {
    if (!(await loadSnapshot({ preserveMessage: true }))) return;
    setFixtureEdits(({ [draftKey]: _saved, ...unsaved }) => unsaved);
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
      at: draftKey,
      onSaved: async () => {
        setResult({
          at: draftKey,
          text: `Round ${round} fixture saved. Any affected matchup score was cleared, and standings were recalculated when required.`,
          isError: false,
        });
        await reloadSavedFixture(draftKey);
      },
    });
  }

  async function swapTeams(round: number, matchupId: string, swap: FixtureSwap) {
    await mutate({
      method: 'PATCH',
      body: { action: 'SWAP_TEAMS', round, matchupId, ...swap },
      at: matchupId,
      onSaved: async () => {
        setResult({
          at: matchupId,
          text: `Teams swapped. Both Round ${round} fixtures are saved.`,
          isError: false,
        });
        await reloadSavedFixture(matchupId);
      },
    });
  }

  async function deleteFixture(round: number, matchupId: string) {
    await mutate({
      method: 'PATCH',
      body: { action: 'DELETE_FIXTURE', round, matchupId },
      at: matchupId,
      onSaved: async () => {
        // The row goes with the fixture, so this shows under the round's heading.
        setResult({
          at: `round-${round}`,
          text: `Round ${round} fixture deleted.`,
          isError: false,
        });
        await reloadSavedFixture(matchupId);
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
    result,
    isLoading,
    loadSnapshot,
    isSaving,
    fallbackRound,
    setFallbackRound,
    fallbackLockAt,
    setFallbackLockAt,
    fixtureDrafts,
    editFixture,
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
    swapTeams,
    deleteFixture,
  };
}

export type CompetitionSettingsState = ReturnType<typeof useCompetitionSettings>;
