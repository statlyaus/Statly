'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  applyPracticePick,
  buildPracticeDraftReportCard,
  buildPracticeDraftSummary,
  chooseBotPick,
  chooseUserAutoPick,
  computeByeStackWarnings,
  computePositionalCliffAlerts,
  computeRecommendedPicks,
  computeTeamCategoryProfile,
  createPracticeDraftState,
  createTeamDraftFitChecker,
  getEffectiveOverall,
  getOnClockTeam,
  getPicksUntilUserTurn,
  getRoundAndPickInRound,
  getTeamIndexForPick,
  getTeamRosterAllocation,
  getTotalRounds,
  PRACTICE_DRAFT_PRESETS,
  PRACTICE_NINE_CATEGORIES,
  practiceCategoriesOf,
  scorePracticePool,
  undoToLastUserTurn,
  type PracticeBotSpeed,
  type PracticeCategory,
  type PracticeCategoryKey,
  type PracticeDraftConfig,
  type PracticeDraftFormat,
  type PracticeDraftPlayer,
  type PracticeDraftPresetId,
  type PracticeDraftState,
  type PracticeLeaguePreset,
} from '@/lib/draft/practiceDraftEngine';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';
import {
  BOT_SPEED_DELAY_MS,
  clearSavedActiveDraft,
  loadSavedActiveDraft,
  loadSavedCheatSheet,
  loadSavedFinishedDraft,
  loadSavedHistory,
  makeFreshSeed,
  moveListedId,
  saveActiveDraftSnapshot,
  saveCheatSheetIds,
  saveFinishedDraft,
  saveHistoryEntries,
  type PickTrainSlot,
  type PositionFilter,
  type RailTab,
  type SavedMockDraftEntry,
  type SavedPracticeDraft,
  type SortKey,
} from './practiceDraftHelpers';
import { playPickAlertSound } from '../pickAlertSound';

export interface UsePracticeDraftStateOptions {
  leaguePresets?: readonly PracticeLeaguePreset[];
  initialLeagueId?: string | null;
}

export function usePracticeDraftState(
  pool: PracticeDraftPlayer[],
  options?: UsePracticeDraftStateOptions
) {
  // Setup state
  const [teamCount, setTeamCount] = useState<number>(8);
  const [userSlotChoice, setUserSlotChoice] = useState<number | 'RANDOM'>('RANDOM');
  const [format, setFormat] = useState<PracticeDraftFormat>('SNAKE');
  const [presetId, setPresetId] = useState<PracticeDraftPresetId>('QUICK_10');
  const [customLimits, setCustomLimits] = useState<DraftPositionLimits | null>(null);
  const [selectedLeagueName, setSelectedLeagueName] = useState<string | null>(null);
  const [setupCategories, setSetupCategories] =
    useState<readonly PracticeCategory[]>(PRACTICE_NINE_CATEGORIES);
  const [pickSeconds, setPickSeconds] = useState<number>(60);
  const [botSpeed, setBotSpeed] = useState<PracticeBotSpeed>('FAST');

  // Active draft state
  const [draftState, setDraftState] = useState<PracticeDraftState | null>(null);
  const [paused, setPaused] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [puntedCategories, setPuntedCategories] = useState<PracticeCategoryKey[]>([]);
  const [search, setSearch] = useState('');
  const [positionFilter, setPositionFilter] = useState<PositionFilter>('ALL');
  const [clubFilter, setClubFilter] = useState<string>('ALL');
  const [hideUnranked, setHideUnranked] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [railTab, setRailTab] = useState<RailTab>('SQUAD');
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [copiedRecap, setCopiedRecap] = useState(false);
  const [savedHistory, setSavedHistory] = useState<SavedMockDraftEntry[]>([]);
  const [savedActiveDraft, setSavedActiveDraft] = useState<SavedPracticeDraft | null>(null);
  const [finishedDraft, setFinishedDraft] = useState<SavedPracticeDraft | null>(null);
  const [cheatSheetIds, setCheatSheetIds] = useState<string[]>([]);
  const [useCheatSheetOrder, setUseCheatSheetOrder] = useState(false);
  const savedCompletionRef = useRef<number | null>(null);

  // A draft under way, or resumed, keeps the categories it started with.
  const categories = draftState ? practiceCategoriesOf(draftState.config) : setupCategories;
  const players = useMemo(() => scorePracticePool(pool, categories), [categories, pool]);

  useEffect(() => {
    setSavedHistory(loadSavedHistory());
    setSavedActiveDraft(loadSavedActiveDraft());
    setFinishedDraft(loadSavedFinishedDraft());
    setCheatSheetIds(loadSavedCheatSheet());
  }, []);

  const persistCheatSheet = useCallback((next: string[]) => {
    setCheatSheetIds(next);
    saveCheatSheetIds(next);
  }, []);

  const toggleCheatSheet = useCallback(
    (playerId: string) => {
      const next = cheatSheetIds.includes(playerId)
        ? cheatSheetIds.filter((id) => id !== playerId)
        : [...cheatSheetIds, playerId];
      persistCheatSheet(next);
    },
    [cheatSheetIds, persistCheatSheet]
  );

  const allClubs = useMemo(
    () => Array.from(new Set(players.map((p) => p.club).filter(Boolean))).sort(),
    [players]
  );

  const onClockTeam = useMemo(() => (draftState ? getOnClockTeam(draftState) : null), [draftState]);
  const isUserTurn = Boolean(onClockTeam?.isUser && draftState && !draftState.completed);
  const picksUntilUser = useMemo(
    () => (draftState ? getPicksUntilUserTurn(draftState) : null),
    [draftState]
  );

  const applyLeaguePreset = useCallback((league: PracticeLeaguePreset) => {
    setTeamCount(league.teamCount);
    setFormat(league.format);
    setCustomLimits({ ...league.positionLimits });
    setSelectedLeagueName(league.leagueName);
    setSetupCategories(league.categories ?? PRACTICE_NINE_CATEGORIES);
    setPresetId('STANDARD_22');
    setUserSlotChoice(
      typeof league.userDraftSlot === 'number' &&
        league.userDraftSlot >= 1 &&
        league.userDraftSlot <= league.teamCount
        ? league.userDraftSlot
        : 'RANDOM'
    );
  }, []);

  const appliedInitialLeagueRef = useRef<string | null>(null);
  const initialLeagueId = options?.initialLeagueId ?? null;
  const leaguePresets = options?.leaguePresets;

  useEffect(() => {
    if (!initialLeagueId || !leaguePresets || leaguePresets.length === 0) return;
    if (appliedInitialLeagueRef.current === initialLeagueId) return;
    const matched = leaguePresets.find((preset) => preset.leagueId === initialLeagueId);
    if (!matched) return;
    appliedInitialLeagueRef.current = initialLeagueId;
    applyLeaguePreset(matched);
  }, [applyLeaguePreset, initialLeagueId, leaguePresets]);

  const selectPreset = useCallback((id: PracticeDraftPresetId) => {
    setPresetId(id);
    setCustomLimits(null);
    setSelectedLeagueName(null);
    setSetupCategories(PRACTICE_NINE_CATEGORIES);
  }, []);

  const handleSelectTeamCount = useCallback((count: number) => {
    setTeamCount(count);
    setUserSlotChoice((prev) => (typeof prev === 'number' && prev > count ? 'RANDOM' : prev));
  }, []);

  const resumeSavedDraft = useCallback(() => {
    if (!savedActiveDraft) return;
    setDraftState(savedActiveDraft.draftState);
    setQueueIds(savedActiveDraft.queueIds);
    setPuntedCategories(savedActiveDraft.puntedCategories);
    setUseCheatSheetOrder(savedActiveDraft.useCheatSheetOrder);
    setSecondsLeft(savedActiveDraft.draftState.config.pickSeconds);
    setPaused(false);
    setInspectedPlayerId(null);
    setBoardOpen(false);
    savedCompletionRef.current = null;
    setSavedActiveDraft(null);
  }, [savedActiveDraft]);

  const discardSavedDraft = useCallback(() => {
    clearSavedActiveDraft();
    setSavedActiveDraft(null);
  }, []);

  const openFinishedDraft = useCallback(() => {
    if (!finishedDraft) return;
    // Marked as saved, so opening it again neither dates it today nor clears a draft in progress.
    savedCompletionRef.current = finishedDraft.draftState.config.seed;
    setDraftState(finishedDraft.draftState);
    setPuntedCategories(finishedDraft.puntedCategories);
    setBoardOpen(false);
  }, [finishedDraft]);

  const closeReport = useCallback(() => setDraftState(null), []);

  const handleResetDraft = useCallback(() => {
    clearSavedActiveDraft();
    setSavedActiveDraft(null);
    setDraftState(null);
  }, []);

  const startDraft = useCallback(() => {
    clearSavedActiveDraft();
    setSavedActiveDraft(null);
    const seed = makeFreshSeed();
    const resolvedSlot =
      userSlotChoice === 'RANDOM'
        ? (seed % teamCount) + 1
        : Math.min(teamCount, Math.max(1, userSlotChoice));
    const limits = customLimits
      ? { ...customLimits }
      : { ...PRACTICE_DRAFT_PRESETS[presetId].positionLimits };
    const config: PracticeDraftConfig = {
      teamCount,
      userSlot: resolvedSlot,
      format,
      presetId,
      positionLimits: limits,
      pickSeconds,
      botSpeed,
      seed,
      categories: setupCategories,
    };
    setDraftState(createPracticeDraftState(config, players.length));
    setPaused(false);
    setSecondsLeft(pickSeconds);
    setQueueIds([]);
    setPuntedCategories([]);
    setSearch('');
    setPositionFilter('ALL');
    setClubFilter('ALL');
    setHideUnranked(false);
    setSortKey('rank');
    setRailTab('SQUAD');
    setVisibleLimit(80);
    setInspectedPlayerId(null);
    setBoardOpen(false);
    setCopiedRecap(false);
    savedCompletionRef.current = null;
  }, [
    botSpeed,
    customLimits,
    format,
    pickSeconds,
    players.length,
    presetId,
    setupCategories,
    teamCount,
    userSlotChoice,
  ]);

  const handleUserDraft = useCallback((player: PracticeDraftPlayer) => {
    setDraftState((current) => {
      if (!current || current.completed) return current;
      const team = getOnClockTeam(current);
      if (!team?.isUser) return current;
      return applyPracticePick(current, player, false);
    });
    setQueueIds((prev) => prev.filter((id) => id !== player.id));
    setInspectedPlayerId((prev) => (prev === player.id ? null : prev));
  }, []);

  const handleUserAutoPick = useCallback(() => {
    setDraftState((current) => {
      if (!current || current.completed) return current;
      const team = getOnClockTeam(current);
      if (!team?.isUser) return current;
      const priorityIds = useCheatSheetOrder ? [...queueIds, ...cheatSheetIds] : queueIds;
      const picked = chooseUserAutoPick(current, players, priorityIds);
      if (!picked) return { ...current, completed: true };
      return applyPracticePick(current, picked, true);
    });
  }, [cheatSheetIds, players, queueIds, useCheatSheetOrder]);

  const handleSimToUserTurn = useCallback(() => {
    setDraftState((current) => {
      if (!current || current.completed) return current;
      let next = current;
      while (!next.completed) {
        const team = getOnClockTeam(next);
        if (!team || team.isUser) break;
        const picked = chooseBotPick(next, players, team);
        if (!picked) {
          next = { ...next, completed: true };
          break;
        }
        next = applyPracticePick(next, picked, true);
      }
      return next;
    });
  }, [players]);

  const handleUndoLastPick = useCallback(() => {
    setDraftState((current) => (current ? undoToLastUserTurn(current) : current));
  }, []);

  const togglePuntCategory = useCallback((key: PracticeCategoryKey) => {
    setPuntedCategories((prev) =>
      prev.includes(key) ? prev.filter((cat) => cat !== key) : [...prev, key]
    );
  }, []);

  // Siren when it becomes the user's turn
  useEffect(() => {
    if (soundEnabled && isUserTurn && !paused) {
      playPickAlertSound('your-turn');
    }
  }, [draftState?.currentPickNumber, isUserTurn, paused, soundEnabled]);

  // Bot turn progression
  useEffect(() => {
    if (!draftState || draftState.completed || paused) return;
    const team = getOnClockTeam(draftState);
    if (!team || team.isUser) return;

    const delay = BOT_SPEED_DELAY_MS[draftState.config.botSpeed];
    const timer = window.setTimeout(() => {
      setDraftState((current) => {
        if (!current || current.completed) return current;
        const activeTeam = getOnClockTeam(current);
        if (!activeTeam || activeTeam.isUser) return current;
        const picked = chooseBotPick(current, players, activeTeam);
        if (!picked) return { ...current, completed: true };
        return applyPracticePick(current, picked, true);
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [draftState, paused, players]);

  // Reset user pick timer whenever the pick number changes
  const currentPickNumber = draftState?.currentPickNumber;
  const isDraftCompleted = draftState?.completed;
  const draftPickSeconds = draftState?.config.pickSeconds;
  useEffect(() => {
    if (currentPickNumber === undefined || isDraftCompleted || draftPickSeconds === undefined) {
      return;
    }
    setSecondsLeft(draftPickSeconds);
  }, [currentPickNumber, isDraftCompleted, draftPickSeconds]);

  // User countdown timer + 10-second warning siren
  useEffect(() => {
    if (!draftState || draftState.completed || paused) return;
    if (draftState.config.pickSeconds <= 0) return;
    const team = getOnClockTeam(draftState);
    if (!team?.isUser) return;

    if (secondsLeft === 10 && soundEnabled) {
      playPickAlertSound('ten-seconds');
    }

    if (secondsLeft <= 0) {
      handleUserAutoPick();
      // With the pick, not after it: the user can be on the clock again straight away (either side
      // of a snake turn), and a clock still at zero would take that pick too.
      setSecondsLeft(draftState.config.pickSeconds);
      return;
    }

    const timer = window.setTimeout(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [draftState, handleUserAutoPick, paused, secondsLeft, soundEnabled]);

  // Persist in-progress draft so a page refresh doesn't lose picks
  useEffect(() => {
    if (!draftState) return;
    if (draftState.completed) {
      if (savedCompletionRef.current !== draftState.config.seed) clearSavedActiveDraft();
      return;
    }
    saveActiveDraftSnapshot({ draftState, queueIds, puntedCategories, useCheatSheetOrder });
  }, [draftState, puntedCategories, queueIds, useCheatSheetOrder]);

  // Save completed mock draft to localStorage once per draft seed
  useEffect(() => {
    if (!draftState?.completed) return;
    if (savedCompletionRef.current === draftState.config.seed) return;
    savedCompletionRef.current = draftState.config.seed;
    const finished = { draftState, queueIds, puntedCategories, useCheatSheetOrder };
    saveFinishedDraft(finished);
    setFinishedDraft(finished);

    const report = buildPracticeDraftReportCard(draftState);
    const summaries = buildPracticeDraftSummary(draftState);
    const userSummary = summaries.find((s) => s.isUser);
    const uTeam = draftState.teams.find((t) => t.isUser);
    if (!report || !userSummary || !uTeam) return;

    const entry: SavedMockDraftEntry = {
      id: `${draftState.config.seed}`,
      savedAt: new Date().toLocaleDateString('en-AU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
      teamCount: draftState.config.teamCount,
      format: draftState.config.format,
      rounds: getTotalRounds(draftState.config.positionLimits),
      grade: report.grade,
      rank: userSummary.rank,
      totalZ: Number(userSummary.totalOverall.toFixed(1)),
      topPicks: uTeam.picks.slice(0, 3).map((p) => p.player.name),
      punts: puntedCategories.map((key) => categories.find((c) => c.key === key)?.short ?? key),
    };

    const next = [entry, ...loadSavedHistory().filter((item) => item.id !== entry.id)].slice(0, 5);
    saveHistoryEntries(next);
    setSavedHistory(next);
  }, [categories, draftState, puntedCategories, queueIds, useCheatSheetOrder]);

  const draftedIdSet = useMemo(
    () => new Set(draftState?.draftedPlayerIds ?? []),
    [draftState?.draftedPlayerIds]
  );

  const userTeam = useMemo(
    () => draftState?.teams.find((team) => team.isUser) ?? null,
    [draftState?.teams]
  );

  const userRosterAllocation = useMemo(
    () => (draftState ? getTeamRosterAllocation(userTeam, draftState.config.positionLimits) : null),
    [draftState, userTeam]
  );

  const checkUserRosterFit = useMemo(
    () =>
      draftState
        ? createTeamDraftFitChecker(userTeam, draftState.config.positionLimits)
        : (): { allowed: boolean; reason?: string } => ({ allowed: false }),
    [draftState, userTeam]
  );

  const userCategoryProfile = useMemo(
    () => computeTeamCategoryProfile(userTeam, categories),
    [categories, userTeam]
  );

  const recommendations = useMemo(
    () => (draftState ? computeRecommendedPicks(draftState, players, userTeam, 3) : []),
    [draftState, players, userTeam]
  );

  const cliffAlerts = useMemo(
    () => (draftState ? computePositionalCliffAlerts(draftState, players, puntedCategories) : []),
    [draftState, players, puntedCategories]
  );

  const byeStackWarnings = useMemo(() => computeByeStackWarnings(userTeam), [userTeam]);

  const cheatSheetPlayers = useMemo(() => {
    const byId = new Map(players.map((player) => [player.id, player]));
    return cheatSheetIds
      .map((id) => byId.get(id))
      .filter((player): player is PracticeDraftPlayer => Boolean(player));
  }, [cheatSheetIds, players]);

  const moveCheatSheetItem = useCallback(
    (playerId: string, direction: -1 | 1) =>
      persistCheatSheet(moveListedId(cheatSheetIds, cheatSheetPlayers, playerId, direction)),
    [cheatSheetIds, cheatSheetPlayers, persistCheatSheet]
  );

  const inspectedPlayer = useMemo(
    () =>
      inspectedPlayerId && !draftedIdSet.has(inspectedPlayerId)
        ? (players.find((p) => p.id === inspectedPlayerId) ?? null)
        : null,
    [draftedIdSet, inspectedPlayerId, players]
  );

  const filteredPlayers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = players.filter((player) => {
      if (draftedIdSet.has(player.id)) return false;
      if (hideUnranked && player.overall === null) return false;
      if (positionFilter !== 'ALL' && !positionSuitsSlot(player.position, positionFilter)) {
        return false;
      }
      if (clubFilter !== 'ALL' && player.club !== clubFilter) return false;
      if (!query) return true;
      return (
        player.name.toLowerCase().includes(query) ||
        player.club.toLowerCase().includes(query) ||
        player.position.toLowerCase().includes(query)
      );
    });

    const sortMetric = (player: PracticeDraftPlayer): number => {
      if (sortKey === 'rank') {
        const eff = getEffectiveOverall(player, puntedCategories);
        return eff !== null ? eff : -999 - player.rank;
      }
      if (sortKey === 'games') return player.games ?? -1;
      const val = player.perGame?.[sortKey];
      if (val === null || val === undefined || !Number.isFinite(val)) return -Infinity;
      return categories.some((cat) => cat.key === sortKey && cat.lowWins) ? -val : val;
    };

    if (useCheatSheetOrder && cheatSheetIds.length > 0 && sortKey === 'rank') {
      const sheetIndex = new Map(cheatSheetIds.map((id, i) => [id, i]));
      return [...list].sort((a, b) => {
        const ai = sheetIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const bi = sheetIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
        return sortMetric(b) - sortMetric(a) || a.rank - b.rank;
      });
    }

    if (sortKey === 'rank' && puntedCategories.length === 0) return list;
    return [...list].sort((a, b) => sortMetric(b) - sortMetric(a) || a.rank - b.rank);
  }, [
    categories,
    cheatSheetIds,
    clubFilter,
    draftedIdSet,
    hideUnranked,
    players,
    positionFilter,
    puntedCategories,
    search,
    sortKey,
    useCheatSheetOrder,
  ]);

  const queuedPlayers = useMemo(() => {
    const byId = new Map(players.map((player) => [player.id, player]));
    return queueIds
      .filter((id) => !draftedIdSet.has(id))
      .map((id) => byId.get(id))
      .filter((player): player is PracticeDraftPlayer => Boolean(player));
  }, [draftedIdSet, players, queueIds]);

  const toggleQueue = useCallback((playerId: string) => {
    setQueueIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
  }, []);

  const moveQueueItem = useCallback(
    (playerId: string, direction: -1 | 1) =>
      setQueueIds((prev) => moveListedId(prev, queuedPlayers, playerId, direction)),
    [queuedPlayers]
  );

  const pickTrainSlots = useMemo<PickTrainSlot[]>(() => {
    if (!draftState || draftState.completed) return [];
    const start = Math.max(1, draftState.currentPickNumber - 2);
    const end = Math.min(draftState.totalPicks, draftState.currentPickNumber + 8);
    const pickByNum = new Map(draftState.picks.map((p) => [p.pickNumber, p]));
    const slots: PickTrainSlot[] = [];
    for (let num = start; num <= end; num += 1) {
      const teamIdx = getTeamIndexForPick(
        num,
        draftState.config.teamCount,
        draftState.config.format
      );
      const team = draftState.teams[teamIdx];
      const { round, pickInRound } = getRoundAndPickInRound(num, draftState.config.teamCount);
      slots.push({
        pickNumber: num,
        round,
        pickInRound,
        team,
        pick: pickByNum.get(num) ?? null,
        status:
          num < draftState.currentPickNumber
            ? 'done'
            : num === draftState.currentPickNumber
              ? 'current'
              : 'upcoming',
      });
    }
    return slots;
  }, [draftState]);

  const clearCheatSheet = useCallback(() => {
    persistCheatSheet([]);
    setUseCheatSheetOrder(false);
  }, [persistCheatSheet]);

  return {
    // Setup state & actions
    teamCount,
    handleSelectTeamCount,
    userSlotChoice,
    setUserSlotChoice,
    format,
    setFormat,
    presetId,
    selectPreset,
    customLimits,
    selectedLeagueName,
    pickSeconds,
    setPickSeconds,
    botSpeed,
    setBotSpeed,
    applyLeaguePreset,
    savedActiveDraft,
    resumeSavedDraft,
    discardSavedDraft,
    savedHistory,
    finishedDraftId: finishedDraft ? `${finishedDraft.draftState.config.seed}` : null,
    openFinishedDraft,
    closeReport,
    startDraft,

    // Active draft state & actions
    draftState,
    categories,
    paused,
    setPaused,
    soundEnabled,
    setSoundEnabled,
    secondsLeft,
    queueIds,
    puntedCategories,
    setPuntedCategories,
    togglePuntCategory,
    search,
    setSearch,
    positionFilter,
    setPositionFilter,
    clubFilter,
    setClubFilter,
    hideUnranked,
    setHideUnranked,
    sortKey,
    setSortKey,
    railTab,
    setRailTab,
    visibleLimit,
    setVisibleLimit,
    inspectedPlayerId,
    setInspectedPlayerId,
    boardOpen,
    setBoardOpen,
    copiedRecap,
    setCopiedRecap,
    cheatSheetIds,
    useCheatSheetOrder,
    setUseCheatSheetOrder,
    toggleCheatSheet,
    moveCheatSheetItem,
    clearCheatSheet,
    handleResetDraft,
    handleUserDraft,
    handleUserAutoPick,
    handleSimToUserTurn,
    handleUndoLastPick,
    toggleQueue,
    moveQueueItem,

    // Derived values
    allClubs,
    onClockTeam,
    isUserTurn,
    picksUntilUser,
    draftedIdSet,
    userTeam,
    userRosterAllocation,
    checkUserRosterFit,
    userCategoryProfile,
    recommendations,
    cliffAlerts,
    byeStackWarnings,
    cheatSheetPlayers,
    inspectedPlayer,
    filteredPlayers,
    queuedPlayers,
    pickTrainSlots,
  };
}
