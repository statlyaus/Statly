'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bot,
  Check,
  Copy,
  FastForward,
  LayoutGrid,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

import PracticeDraftBoardModal from '@/components/draft/PracticeDraftBoardModal';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { buttonStyles } from '@/components/ui/controlStyles';
import {
  applyPracticePick,
  BOT_PERSONALITY_LABELS,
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
  undoToLastUserTurn,
  type PracticeBotSpeed,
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

interface PracticeDraftWorkspaceProps {
  players: PracticeDraftPlayer[];
  statsSeason: number | null;
  leaguePresets?: PracticeLeaguePreset[];
  isAuthenticated?: boolean;
}

interface SavedMockDraftEntry {
  id: string;
  savedAt: string;
  teamCount: number;
  format: PracticeDraftFormat;
  rounds: number;
  grade: string;
  rank: number;
  totalZ: number;
  topPicks: string[];
  punts: string[];
}

const HISTORY_STORAGE_KEY = 'statly_practice_draft_history_v1';
const CHEAT_SHEET_STORAGE_KEY = 'statly_practice_cheat_sheet_v1';
const ACTIVE_DRAFT_STORAGE_KEY = 'statly_practice_draft_active_v1';

interface SavedActiveDraft {
  draftState: PracticeDraftState;
  queueIds: string[];
  puntedCategories: PracticeCategoryKey[];
}

type PositionFilter = 'ALL' | 'DEF' | 'MID' | 'RUC' | 'FWD';
type RailTab = 'SQUAD' | 'QUEUE' | 'SHEET' | 'LOG' | 'TEAMS';
type SortKey = 'rank' | 'games' | 'disposals' | 'hitouts' | PracticeCategoryKey;

const TEAM_COUNT_OPTIONS = [4, 6, 8, 10, 12] as const;
const TIMER_OPTIONS = [
  { value: 0, label: 'Untimed' },
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 90, label: '90s' },
] as const;

const BOT_SPEED_DELAY_MS: Record<PracticeBotSpeed, number> = {
  INSTANT: 60,
  FAST: 320,
  REALISTIC: 950,
};

const POSITION_FILTERS: readonly PositionFilter[] = ['ALL', 'DEF', 'MID', 'RUC', 'FWD'];

function formatOverall(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value >= 0 ? `+${value.toFixed(1)}` : value.toFixed(1);
}

function formatStat(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(1);
}

function zBadgeClass(z: number | null | undefined, punted = false): string {
  if (punted) return 'line-through text-muted-foreground';
  if (z === null || z === undefined || !Number.isFinite(z)) return 'text-muted-foreground';
  if (z >= 1.5) return 'rounded bg-success-soft px-1.5 py-0.5 font-semibold text-success';
  if (z >= 0.5) return 'font-medium text-foreground';
  return 'text-muted-foreground';
}

function playClockChime(frequency = 660, durationSec = 0.14): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec);
    window.setTimeout(() => void ctx.close(), 250);
  } catch {
    // Ignore autoplay restrictions or environments without Web Audio.
  }
}

function makeFreshSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function loadSavedHistory(): SavedMockDraftEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedMockDraftEntry[]).slice(0, 5) : [];
  } catch {
    return [];
  }
}

function loadSavedCheatSheet(): string[] {
  try {
    const raw = window.localStorage.getItem(CHEAT_SHEET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function loadSavedActiveDraft(): SavedActiveDraft | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedActiveDraft> | null;
    if (
      !parsed?.draftState ||
      parsed.draftState.completed ||
      !parsed.draftState.config?.positionLimits ||
      typeof parsed.draftState.currentPickNumber !== 'number' ||
      typeof parsed.draftState.totalPicks !== 'number' ||
      !Array.isArray(parsed.draftState.teams) ||
      !Array.isArray(parsed.draftState.picks)
    ) {
      return null;
    }
    return {
      draftState: parsed.draftState,
      queueIds: Array.isArray(parsed.queueIds)
        ? parsed.queueIds.filter((id): id is string => typeof id === 'string')
        : [],
      puntedCategories: Array.isArray(parsed.puntedCategories) ? parsed.puntedCategories : [],
    };
  } catch {
    return null;
  }
}

function clearSavedActiveDraft(): void {
  try {
    window.localStorage.removeItem(ACTIVE_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function formatByeRounds(byeRounds?: number[]): string {
  if (!byeRounds || byeRounds.length === 0) return '—';
  const midSeason = byeRounds.filter((r) => r >= 11 && r <= 16);
  const shown = midSeason.length > 0 ? midSeason : byeRounds;
  return shown.map((r) => `R${r}`).join('/');
}

export default function PracticeDraftWorkspace({
  players,
  statsSeason,
  leaguePresets = [],
  isAuthenticated = true,
}: PracticeDraftWorkspaceProps) {
  // Setup state
  const [teamCount, setTeamCount] = useState<number>(8);
  const [userSlotChoice, setUserSlotChoice] = useState<number | 'RANDOM'>('RANDOM');
  const [format, setFormat] = useState<PracticeDraftFormat>('SNAKE');
  const [presetId, setPresetId] = useState<PracticeDraftPresetId>('QUICK_10');
  const [customLimits, setCustomLimits] = useState<DraftPositionLimits | null>(null);
  const [selectedLeagueName, setSelectedLeagueName] = useState<string | null>(null);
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
  const [savedActiveDraft, setSavedActiveDraft] = useState<SavedActiveDraft | null>(null);
  const [cheatSheetIds, setCheatSheetIds] = useState<string[]>([]);
  const [useCheatSheetOrder, setUseCheatSheetOrder] = useState(false);
  const savedCompletionRef = useRef<number | null>(null);

  useEffect(() => {
    setSavedHistory(loadSavedHistory());
    setSavedActiveDraft(loadSavedActiveDraft());
    setCheatSheetIds(loadSavedCheatSheet());
  }, []);

  const persistCheatSheet = useCallback((next: string[]) => {
    setCheatSheetIds(next);
    try {
      window.localStorage.setItem(CHEAT_SHEET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors.
    }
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

  const moveCheatSheetItem = useCallback(
    (playerId: string, direction: -1 | 1) => {
      const idx = cheatSheetIds.indexOf(playerId);
      if (idx < 0) return;
      const target = idx + direction;
      if (target < 0 || target >= cheatSheetIds.length) return;
      const next = [...cheatSheetIds];
      [next[idx], next[target]] = [next[target], next[idx]];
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
    setPresetId('STANDARD_22');
    setUserSlotChoice('RANDOM');
  }, []);

  const resumeSavedDraft = useCallback(() => {
    if (!savedActiveDraft) return;
    setDraftState(savedActiveDraft.draftState);
    setQueueIds(savedActiveDraft.queueIds);
    setPuntedCategories(savedActiveDraft.puntedCategories);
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
    };
    setDraftState(createPracticeDraftState(config, players.length));
    setPaused(false);
    setSecondsLeft(pickSeconds);
    setQueueIds([]);
    setPuntedCategories([]);
    setSearch('');
    setPositionFilter('ALL');
    setClubFilter('ALL');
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

  // Audio chime when it becomes the user's turn
  useEffect(() => {
    if (soundEnabled && isUserTurn && !paused) {
      playClockChime(740, 0.14);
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
  useEffect(() => {
    if (!draftState || draftState.completed) return;
    setSecondsLeft(draftState.config.pickSeconds);
  }, [draftState?.currentPickNumber, draftState?.completed, draftState?.config.pickSeconds]);

  // User countdown timer + 10-second warning chime
  useEffect(() => {
    if (!draftState || draftState.completed || paused) return;
    if (draftState.config.pickSeconds <= 0) return;
    const team = getOnClockTeam(draftState);
    if (!team?.isUser) return;

    if (secondsLeft === 10 && soundEnabled) {
      playClockChime(520, 0.18);
    }

    if (secondsLeft <= 0) {
      handleUserAutoPick();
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
      clearSavedActiveDraft();
      return;
    }
    try {
      window.localStorage.setItem(
        ACTIVE_DRAFT_STORAGE_KEY,
        JSON.stringify({ draftState, queueIds, puntedCategories })
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [draftState, puntedCategories, queueIds]);

  // Save completed mock draft to localStorage once per draft seed
  useEffect(() => {
    if (!draftState?.completed) return;
    if (savedCompletionRef.current === draftState.config.seed) return;
    savedCompletionRef.current = draftState.config.seed;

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
      punts: puntedCategories.map(
        (key) => PRACTICE_NINE_CATEGORIES.find((c) => c.key === key)?.short ?? key
      ),
    };

    try {
      const next = [entry, ...loadSavedHistory().filter((item) => item.id !== entry.id)].slice(
        0,
        5
      );
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      setSavedHistory(next);
    } catch {
      // Ignore storage quota errors.
    }
  }, [draftState, puntedCategories]);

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

  const userCategoryProfile = useMemo(() => computeTeamCategoryProfile(userTeam), [userTeam]);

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
      return val !== null && val !== undefined && Number.isFinite(val) ? val : -1;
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

  const moveQueueItem = useCallback((playerId: string, direction: -1 | 1) => {
    setQueueIds((prev) => {
      const idx = prev.indexOf(playerId);
      if (idx < 0) return prev;
      const target = idx + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  }, []);

  const pickTrainSlots = useMemo(() => {
    if (!draftState || draftState.completed) return [];
    const start = Math.max(1, draftState.currentPickNumber - 2);
    const end = Math.min(draftState.totalPicks, draftState.currentPickNumber + 8);
    const pickByNum = new Map(draftState.picks.map((p) => [p.pickNumber, p]));
    const slots = [];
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
            ? ('done' as const)
            : num === draftState.currentPickNumber
              ? ('current' as const)
              : ('upcoming' as const),
      });
    }
    return slots;
  }, [draftState]);

  // Setup screen
  if (!draftState) {
    const activeLimits = customLimits ?? PRACTICE_DRAFT_PRESETS[presetId].positionLimits;
    return (
      <div className="min-h-screen bg-muted text-foreground">
        <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          <div>
            <Link
              href="/drafts"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Draft Hub
            </Link>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Practice draft vs bots
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Full 9-category AFL Fantasy mock draft room powered by the live {players.length}
              -player pool{statsSeason ? ` and ${statsSeason} rankings` : ''}. Includes
              punt-category re-ranking, snake pick train, tier-cliff alerts, live team balance, and
              report cards.
            </p>
          </div>

          {savedActiveDraft && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-foreground bg-card px-5 py-4 shadow-sm">
              <div className="text-sm">
                <span className="font-semibold">Resume draft in progress.</span>{' '}
                <span className="text-muted-foreground">
                  Pick #{savedActiveDraft.draftState.currentPickNumber} of{' '}
                  {savedActiveDraft.draftState.totalPicks} (
                  {savedActiveDraft.draftState.config.teamCount} teams,{' '}
                  {savedActiveDraft.draftState.config.format.toLowerCase()}).
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={discardSavedDraft}
                  className={buttonStyles({ variant: 'outline', size: 'sm' })}
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={resumeSavedDraft}
                  className={buttonStyles({ variant: 'primary', size: 'sm' })}
                >
                  <Play className="size-3.5" aria-hidden="true" />
                  Resume draft
                </button>
              </div>
            </section>
          )}

          {!isAuthenticated && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4 shadow-sm">
              <div className="text-sm">
                <span className="font-semibold">Practising as a guest.</span>{' '}
                <span className="text-muted-foreground">
                  Sign in to import your league&apos;s exact settings or start a real league with
                  mates.
                </span>
              </div>
              <Link
                href={`/login?next=${encodeURIComponent('/drafts/practice')}`}
                className={buttonStyles({ variant: 'primary', size: 'sm' })}
              >
                Sign in / Create account
              </Link>
            </section>
          )}

          {leaguePresets.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">Import from your league</h2>
                  <p className="text-xs text-muted-foreground">
                    Practice with your real league&apos;s exact team count, draft order, and roster
                    limits.
                  </p>
                </div>
                {selectedLeagueName && (
                  <span className="rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">
                    Loaded: {selectedLeagueName}
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {leaguePresets.map((league) => (
                  <button
                    key={league.leagueId}
                    type="button"
                    onClick={() => applyLeaguePreset(league)}
                    className={buttonStyles({
                      variant: selectedLeagueName === league.leagueName ? 'primary' : 'outline',
                    })}
                  >
                    {league.leagueName} ({league.teamCount}T ·{' '}
                    {getTotalRounds(league.positionLimits)}
                    R)
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="grid gap-6 md:grid-cols-2">
              <fieldset className="md:col-span-2">
                <legend className="text-sm font-semibold">Draft length &amp; roster spots</legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {(Object.keys(PRACTICE_DRAFT_PRESETS) as PracticeDraftPresetId[]).map((id) => {
                    const preset = PRACTICE_DRAFT_PRESETS[id];
                    const selected = !customLimits && presetId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setPresetId(id);
                          setCustomLimits(null);
                          setSelectedLeagueName(null);
                        }}
                        className={buttonStyles({
                          variant: selected ? 'primary' : 'outline',
                          className: 'h-auto flex-col items-start p-4 text-left',
                        })}
                      >
                        <span className="font-semibold">{preset.label}</span>
                        <span className="mt-1 text-xs font-normal">{preset.description}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-sm font-semibold">League size</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TEAM_COUNT_OPTIONS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => {
                        setTeamCount(count);
                        if (typeof userSlotChoice === 'number' && userSlotChoice > count) {
                          setUserSlotChoice('RANDOM');
                        }
                      }}
                      className={buttonStyles({
                        variant: teamCount === count ? 'primary' : 'outline',
                      })}
                    >
                      {count} teams
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-sm font-semibold">Draft order</legend>
                <div className="mt-2 flex gap-2">
                  {(['SNAKE', 'LINEAR'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setFormat(option)}
                      className={buttonStyles({
                        variant: format === option ? 'primary' : 'outline',
                      })}
                    >
                      {option === 'SNAKE' ? 'Snake' : 'Linear'}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div>
                <label htmlFor="practice-draft-slot" className="block text-sm font-semibold">
                  Your draft position
                </label>
                <select
                  id="practice-draft-slot"
                  value={String(userSlotChoice)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setUserSlotChoice(value === 'RANDOM' ? 'RANDOM' : Number(value));
                  }}
                  className="mt-2 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
                >
                  <option value="RANDOM">Random pick slot (1–{teamCount})</option>
                  {Array.from({ length: teamCount }, (_, i) => i + 1).map((slot) => (
                    <option key={slot} value={String(slot)}>
                      Pick #{slot}
                    </option>
                  ))}
                </select>
              </div>

              <fieldset>
                <legend className="text-sm font-semibold">Your pick clock</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TIMER_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setPickSeconds(option.value)}
                      className={buttonStyles({
                        variant: pickSeconds === option.value ? 'primary' : 'outline',
                      })}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="md:col-span-2">
                <legend className="text-sm font-semibold">Bot pick pace</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'INSTANT', label: 'Instant' },
                      { id: 'FAST', label: 'Fast (0.3s)' },
                      { id: 'REALISTIC', label: 'Realistic (1s)' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setBotSpeed(option.id)}
                      className={buttonStyles({
                        variant: botSpeed === option.id ? 'primary' : 'outline',
                      })}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <div className="text-xs text-muted-foreground">
                {teamCount} teams × {getTotalRounds(activeLimits)} rounds ={' '}
                <span className="font-semibold text-foreground">
                  {teamCount * getTotalRounds(activeLimits)} total picks
                </span>{' '}
                ({activeLimits.DEF} DEF · {activeLimits.MID} MID · {activeLimits.RUC} RUC ·{' '}
                {activeLimits.FWD} FWD · {activeLimits.BENCH} BENCH)
              </div>
              <button
                type="button"
                onClick={startDraft}
                disabled={players.length === 0}
                className={buttonStyles({ variant: 'primary' })}
              >
                <Bot className="size-4" aria-hidden="true" />
                Start practice draft
              </button>
            </div>
          </section>

          {savedHistory.length > 0 && (
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-sm font-semibold">Recent practice drafts</h2>
              <ul className="mt-3 divide-y divide-border text-xs">
                {savedHistory.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex size-8 items-center justify-center rounded-lg bg-foreground text-xs font-bold text-background">
                        {item.grade}
                      </span>
                      <div>
                        <div className="font-semibold text-foreground">
                          #{item.rank} of {item.teamCount} ({item.format}, {item.rounds}R · Total Z{' '}
                          {formatOverall(item.totalZ)})
                        </div>
                        <div className="text-muted-foreground">
                          Top picks: {item.topPicks.join(', ')}
                          {item.punts.length > 0 ? ` · Punted: ${item.punts.join(', ')}` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="text-muted-foreground">{item.savedAt}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    );
  }

  // Post-draft Report Card screen
  if (draftState.completed) {
    const summaries = buildPracticeDraftSummary(draftState);
    const reportCard = buildPracticeDraftReportCard(draftState);
    const userSummary = summaries.find((item) => item.isUser);

    const handleCopyRecap = () => {
      const lines = [
        `Statly AFL Fantasy Practice Draft (${draftState.config.teamCount} teams, ${draftState.config.format})`,
        `Grade: ${reportCard?.grade ?? '—'} (Rank #${userSummary?.rank ?? '—'} of ${summaries.length})`,
        ...(puntedCategories.length > 0
          ? [
              `Punted: ${puntedCategories
                .map((k) => PRACTICE_NINE_CATEGORIES.find((c) => c.key === k)?.short ?? k)
                .join(', ')}`,
            ]
          : []),
        '',
        'My Squad:',
        ...(userTeam?.picks ?? []).map(
          (p) =>
            `R${p.round}.${p.pickInRound} (#${p.pickNumber}) ${p.player.name} (${p.player.club} - ${p.player.position}) Z: ${formatOverall(p.player.overall)}`
        ),
      ];
      void navigator.clipboard?.writeText(lines.join('\n'));
      setCopiedRecap(true);
      window.setTimeout(() => setCopiedRecap(false), 2000);
    };

    return (
      <div className="min-h-screen bg-muted text-foreground">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          <header className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-foreground text-2xl font-bold text-background">
                {reportCard?.grade ?? '—'}
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Trophy className="size-3.5" aria-hidden="true" />
                  Draft Report Card · {draftState.config.teamCount}-Team {draftState.config.format}
                </div>
                <h1 className="mt-0.5 text-2xl font-semibold tracking-tight sm:text-3xl">
                  {userSummary
                    ? `Ranked #${userSummary.rank} of ${summaries.length} (${formatOverall(userSummary.totalOverall)} Total Z)`
                    : 'Draft complete'}
                </h1>
                {reportCard && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Strongest:{' '}
                    <span className="font-semibold text-foreground">
                      {reportCard.strongest.map((c) => `${c.short} (#${c.rank})`).join(', ')}
                    </span>{' '}
                    · Needs work:{' '}
                    <span className="font-semibold text-foreground">
                      {reportCard.weakest.map((c) => `${c.short} (#${c.rank})`).join(', ')}
                    </span>
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setBoardOpen(true)} className={buttonStyles()}>
                <LayoutGrid className="size-4" aria-hidden="true" />
                Full board
              </button>
              <button type="button" onClick={handleCopyRecap} className={buttonStyles()}>
                {copiedRecap ? (
                  <>
                    <Check className="size-4" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-4" aria-hidden="true" />
                    Copy recap
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={startDraft}
                className={buttonStyles({ variant: 'primary' })}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Draft again
              </button>
            </div>
          </header>

          {reportCard && (
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-base font-semibold">Your 9-category league ranks</h2>
              <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-9">
                {reportCard.categoryRanks.map((cat) => {
                  const isTop = cat.rank <= Math.ceil(reportCard.teamCount / 3);
                  const isBottom = cat.rank >= reportCard.teamCount - 1;
                  return (
                    <div
                      key={cat.key}
                      className={`rounded-xl border p-2.5 text-center ${
                        isTop
                          ? 'border-success bg-success-soft'
                          : isBottom
                            ? 'border-warning bg-warning-soft'
                            : 'border-border bg-muted'
                      }`}
                    >
                      <div className="text-xs font-semibold text-muted-foreground">{cat.short}</div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums">#{cat.rank}</div>
                      <div className="text-xs tabular-nums text-muted-foreground">
                        {formatOverall(cat.totalZ)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-base font-semibold">League draft leaderboard</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Team</th>
                      <th className="py-2 pr-3">Total Z</th>
                      <th className="py-2">Biggest steal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {summaries.map((item) => (
                      <tr key={item.teamId} className={item.isUser ? 'bg-muted font-semibold' : ''}>
                        <td className="py-2.5 pr-3">#{item.rank}</td>
                        <td className="py-2.5 pr-3">
                          <div>{item.teamName}</div>
                          {item.personality && (
                            <div className="text-xs font-normal text-muted-foreground">
                              {BOT_PERSONALITY_LABELS[item.personality]}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {formatOverall(item.totalOverall)}
                        </td>
                        <td className="py-2.5 text-xs text-muted-foreground">
                          {item.bestValuePick
                            ? `${item.bestValuePick.player.name} (#${item.bestValuePick.pickNumber})`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-base font-semibold">Your drafted squad</h2>
              <ul className="mt-3 divide-y divide-border text-sm">
                {(userTeam?.picks ?? []).map((pick) => (
                  <li key={pick.pickNumber} className="flex items-center justify-between py-2">
                    <div className="flex items-center gap-2">
                      <span className="w-10 text-xs tabular-nums text-muted-foreground">
                        R{pick.round}.{pick.pickInRound}
                      </span>
                      <ClubSquare club={pick.player.club} />
                      <span className="font-medium">{pick.player.name}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded bg-muted px-2 py-0.5 font-semibold">
                        {pick.player.position}
                      </span>
                      <span className="w-12 text-right font-semibold tabular-nums">
                        {formatOverall(pick.player.overall)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        {boardOpen && (
          <PracticeDraftBoardModal state={draftState} onClose={() => setBoardOpen(false)} />
        )}
      </div>
    );
  }

  // Active Draft Room
  const { round, pickInRound } = getRoundAndPickInRound(
    draftState.currentPickNumber,
    draftState.config.teamCount
  );
  const totalRounds = getTotalRounds(draftState.config.positionLimits);
  const canUndo = (userTeam?.picks.length ?? 0) > 0;

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-3 py-3 sm:px-5 lg:px-6">
        {/* Top clock, controls, and horizontal Snake Pick Train */}
        <header
          className={`flex flex-col gap-3 rounded-2xl border p-3.5 shadow-sm ${
            isUserTurn
              ? 'border-foreground bg-card ring-2 ring-foreground'
              : 'border-border bg-card'
          }`}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold tabular-nums">
                Round {round}/{totalRounds} · Pick #{draftState.currentPickNumber}/
                {draftState.totalPicks} (R{round}.{pickInRound})
              </span>
              <div className="text-sm font-semibold">
                {isUserTurn ? (
                  <span className="inline-flex items-center gap-1.5 text-foreground">
                    <Sparkles className="size-4" aria-hidden="true" />
                    You&apos;re on the clock!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Bot className="size-4" aria-hidden="true" />
                    {onClockTeam?.name ?? 'Bot'} picking…
                  </span>
                )}
              </div>
              {draftState.config.pickSeconds > 0 && isUserTurn && (
                <span
                  className={`rounded-lg border px-2.5 py-0.5 text-sm font-bold tabular-nums ${
                    secondsLeft <= 10
                      ? 'border-warning bg-warning-soft text-warning-text'
                      : 'border-border bg-muted'
                  }`}
                >
                  {secondsLeft}s
                </span>
              )}
              {!isUserTurn && picksUntilUser !== null && picksUntilUser > 0 && (
                <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  {picksUntilUser} {picksUntilUser === 1 ? 'pick' : 'picks'} until your turn
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => setBoardOpen(true)} className={buttonStyles()}>
                <LayoutGrid className="size-4" aria-hidden="true" />
                Draft Board
              </button>
              {isUserTurn ? (
                <button type="button" onClick={handleUserAutoPick} className={buttonStyles()}>
                  <Sparkles className="size-4" aria-hidden="true" />
                  Auto-pick
                </button>
              ) : (
                <button type="button" onClick={handleSimToUserTurn} className={buttonStyles()}>
                  <FastForward className="size-4" aria-hidden="true" />
                  Sim to my pick
                </button>
              )}
              <button
                type="button"
                disabled={!canUndo}
                onClick={handleUndoLastPick}
                title="Rewind to your previous pick"
                className={buttonStyles()}
              >
                <Undo2 className="size-4" aria-hidden="true" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                aria-label={soundEnabled ? 'Mute clock sound' : 'Enable clock sound'}
                title={soundEnabled ? 'Mute clock chime' : 'Enable clock chime'}
                className={buttonStyles()}
              >
                {soundEnabled ? (
                  <Volume2 className="size-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="size-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setPaused((prev) => !prev)}
                className={buttonStyles()}
              >
                {paused ? (
                  <>
                    <Play className="size-4" aria-hidden="true" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="size-4" aria-hidden="true" />
                    Pause
                  </>
                )}
              </button>
              <button type="button" onClick={handleResetDraft} className={buttonStyles()}>
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>

          {/* Horizontal Snake Pick Train */}
          <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Draft pick order">
            {pickTrainSlots.map((slot) => (
              <div
                key={slot.pickNumber}
                className={`min-w-[132px] shrink-0 rounded-xl border px-2.5 py-1.5 text-xs ${
                  slot.status === 'current'
                    ? 'border-foreground bg-foreground text-background'
                    : slot.team?.isUser && slot.status === 'upcoming'
                      ? 'border-warning bg-warning-soft text-foreground'
                      : slot.status === 'done'
                        ? 'border-border bg-muted text-muted-foreground'
                        : 'border-border bg-card text-foreground'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span>
                    R{slot.round}.{slot.pickInRound}
                  </span>
                  <span>#{slot.pickNumber}</span>
                </div>
                <div className="mt-0.5 truncate font-semibold">
                  {slot.team?.isUser ? 'YOUR PICK' : (slot.team?.name ?? 'Bot')}
                </div>
                <div className="truncate text-xs">
                  {slot.pick
                    ? `${slot.pick.player.name} (${slot.pick.player.position})`
                    : slot.status === 'current'
                      ? 'On the clock'
                      : 'Upcoming'}
                </div>
              </div>
            ))}
          </div>
        </header>

        {/* Interactive Punt-Category Bar + Positional Cliff Alerts */}
        <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-muted-foreground">
              Punt strategy (click to punt):
            </span>
            {PRACTICE_NINE_CATEGORIES.map((cat) => {
              const isPunted = puntedCategories.includes(cat.key);
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => togglePuntCategory(cat.key)}
                  className={buttonStyles({
                    variant: isPunted ? 'primary' : 'outline',
                    size: 'sm',
                    className: isPunted ? 'line-through' : '',
                  })}
                >
                  {cat.short}
                </button>
              );
            })}
            {puntedCategories.length > 0 && (
              <button
                type="button"
                onClick={() => setPuntedCategories([])}
                className={buttonStyles({ size: 'sm' })}
              >
                Clear punts
              </button>
            )}
          </div>

          {cliffAlerts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {cliffAlerts.map((cliff) => (
                <span
                  key={cliff.position}
                  className="inline-flex items-center gap-1 rounded-full border border-warning bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text"
                >
                  <AlertTriangle className="size-3.5" aria-hidden="true" />
                  {cliff.position} tier cliff: -{cliff.dropZ} Z after top {cliff.remainingInTier}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Smart Recommended Picks Strip */}
        {recommendations.length > 0 && (
          <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Sparkles className="size-3.5" aria-hidden="true" />
              Suggested picks
            </div>
            <div className="grid flex-1 gap-2 sm:grid-cols-3">
              {recommendations.map((rec) => {
                const fit = checkUserRosterFit(rec.player.position);
                const effZ = getEffectiveOverall(rec.player, puntedCategories);
                return (
                  <div
                    key={rec.player.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setInspectedPlayerId(rec.player.id)}
                      className={buttonStyles({
                        variant: 'outline',
                        size: 'sm',
                        className:
                          'h-auto min-w-0 flex-1 justify-start border-0 bg-transparent p-0 text-left',
                      })}
                    >
                      <ClubSquare club={rec.player.club} />
                      <span className="min-w-0 truncate">
                        <span className="block truncate font-semibold">
                          #{rec.player.rank} {rec.player.name} ({rec.player.position})
                        </span>
                        <span className="block truncate text-xs font-normal text-muted-foreground">
                          {rec.reason} · Z {formatOverall(effZ)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!isUserTurn || !fit.allowed}
                      onClick={() => handleUserDraft(rec.player)}
                      className={buttonStyles({ variant: 'primary', size: 'sm' })}
                    >
                      Draft
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Main 2-column draft room */}
        <div className="grid gap-3 lg:grid-cols-12">
          <section className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-3.5 lg:col-span-8 xl:col-span-9">
            {/* Click-to-inspect Player 9-Cat Breakdown */}
            {inspectedPlayer && (
              <div className="mb-3 rounded-xl border border-foreground bg-muted p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <ClubSquare club={inspectedPlayer.club} />
                    <span className="font-semibold">
                      #{inspectedPlayer.rank} {inspectedPlayer.name}
                    </span>
                    <span className="rounded bg-card px-2 py-0.5 text-xs font-semibold">
                      {inspectedPlayer.position}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {inspectedPlayer.games || 0}G ·{' '}
                      {puntedCategories.length > 0 ? 'Punt Z' : '9-Cat Z'}{' '}
                      <strong className="text-foreground">
                        {formatOverall(getEffectiveOverall(inspectedPlayer, puntedCategories))}
                      </strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={
                        !isUserTurn || !checkUserRosterFit(inspectedPlayer.position).allowed
                      }
                      onClick={() => handleUserDraft(inspectedPlayer)}
                      className={buttonStyles({ variant: 'primary', size: 'sm' })}
                    >
                      Draft {inspectedPlayer.name.split(' ')[0]}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectedPlayerId(null)}
                      aria-label="Close player breakdown"
                      className={buttonStyles({ size: 'sm' })}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:grid-cols-9">
                  {PRACTICE_NINE_CATEGORIES.map((cat) => {
                    const pg = inspectedPlayer.perGame?.[cat.key];
                    const z = inspectedPlayer.categoryZ?.[cat.key];
                    const isPunted = puntedCategories.includes(cat.key);
                    return (
                      <div
                        key={cat.key}
                        className="rounded-lg border border-border bg-card px-2 py-1.5 text-center text-xs"
                      >
                        <div
                          className={`font-semibold text-muted-foreground ${
                            isPunted ? 'line-through' : ''
                          }`}
                        >
                          {cat.short}
                        </div>
                        <div className="mt-0.5 font-bold tabular-nums">{formatStat(pg)}</div>
                        <div className={`text-xs tabular-nums ${zBadgeClass(z, isPunted)}`}>
                          {formatOverall(z ?? null)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Filters toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setVisibleLimit(80);
                  }}
                  placeholder="Search player or club…"
                  aria-label="Search available players"
                  className="w-full rounded-lg border border-border bg-muted py-1.5 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by position">
                {POSITION_FILTERS.map((pos) => {
                  const posUnavailable =
                    Boolean(userRosterAllocation?.benchFull) &&
                    pos !== 'ALL' &&
                    !checkUserRosterFit(pos).allowed;
                  return (
                    <button
                      key={pos}
                      type="button"
                      title={posUnavailable ? `${pos} and bench are full` : undefined}
                      onClick={() => {
                        setPositionFilter(pos);
                        setVisibleLimit(80);
                      }}
                      className={buttonStyles({
                        variant: positionFilter === pos ? 'primary' : 'outline',
                        size: 'sm',
                        className: posUnavailable ? 'opacity-50' : '',
                      })}
                    >
                      {pos}
                    </button>
                  );
                })}
              </div>

              <select
                aria-label="Filter by AFL club"
                value={clubFilter}
                onChange={(event) => {
                  setClubFilter(event.target.value);
                  setVisibleLimit(80);
                }}
                className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground"
              >
                <option value="ALL">All clubs</option>
                {allClubs.map((club) => (
                  <option key={club} value={club}>
                    {club}
                  </option>
                ))}
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={hideUnranked}
                  onChange={(event) => setHideUnranked(event.target.checked)}
                  className="rounded border-border"
                />
                Ranked only
              </label>

              <button
                type="button"
                onClick={() => setUseCheatSheetOrder((prev) => !prev)}
                disabled={cheatSheetIds.length === 0}
                title="Sort board and auto-pick by your saved custom Cheat Sheet"
                className={buttonStyles({
                  variant: useCheatSheetOrder ? 'primary' : 'outline',
                  size: 'sm',
                })}
              >
                <Star className="size-3.5" aria-hidden="true" />
                My Sheet ({cheatSheetIds.length})
              </button>
            </div>

            {/* Full 9-Category Sortable Player Table */}
            <div className="-mr-3 mt-3 max-h-[60vh] overflow-auto [scrollbar-gutter:stable]">
              <table className="w-full min-w-[840px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-card text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 pr-2">Player</th>
                    <th className="py-2 pr-2">Pos</th>
                    <th className="py-2 pr-2">Bye</th>
                    {(
                      [
                        {
                          key: 'rank',
                          label: puntedCategories.length > 0 ? 'Punt Z' : '9-Cat Z',
                          title: 'Effective Z-score total',
                        },
                        { key: 'games', label: 'G', title: 'Games played' },
                        { key: 'disposals', label: 'DISP', title: 'Disposals / game' },
                        { key: 'goals', label: 'GLS', title: 'Goals / game' },
                        { key: 'tackles', label: 'TCK', title: 'Tackles / game' },
                        { key: 'inside50s', label: 'I50', title: 'Inside 50s / game' },
                        { key: 'intercepts', label: 'INT', title: 'Intercepts / game' },
                        { key: 'contestedMarks', label: 'CM', title: 'Contested marks / game' },
                        { key: 'rebound50s', label: 'R50', title: 'Rebound 50s / game' },
                        {
                          key: 'contestedPossessions',
                          label: 'CP',
                          title: 'Contested poss. / game',
                        },
                        {
                          key: 'effectiveDisposals',
                          label: 'ED',
                          title: 'Effective disp. / game',
                        },
                        {
                          key: 'scoreInvolvements',
                          label: 'SI',
                          title: 'Score involvements / game',
                        },
                        { key: 'hitouts', label: 'HO', title: 'Hitouts / game' },
                      ] as const
                    ).map((col) => {
                      const isPuntedCol = puntedCategories.includes(col.key as PracticeCategoryKey);
                      return (
                        <th key={col.key} className="py-2 pr-1.5 text-right">
                          <button
                            type="button"
                            title={`Sort by ${col.title}`}
                            onClick={() => setSortKey(col.key)}
                            className={buttonStyles({
                              variant: 'outline',
                              size: 'sm',
                              className: `h-auto border-0 bg-transparent px-1 py-0.5 text-xs ${
                                sortKey === col.key
                                  ? 'font-bold text-foreground underline'
                                  : 'font-normal text-muted-foreground'
                              } ${isPuntedCol ? 'line-through' : ''}`,
                            })}
                          >
                            {col.label}
                          </button>
                        </th>
                      );
                    })}
                    <th className="sticky right-0 z-20 bg-card py-2 pl-2 pr-4 text-right shadow-[-1px_0_0_0_var(--border)]">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredPlayers.slice(0, visibleLimit).map((player) => {
                    const fitCheck = checkUserRosterFit(player.position);
                    const isQueued = queueIds.includes(player.id);
                    const isInspected = inspectedPlayerId === player.id;
                    const effZ = getEffectiveOverall(player, puntedCategories);
                    const overallColor =
                      effZ === null
                        ? 'text-muted-foreground'
                        : effZ >= 6
                          ? 'font-bold text-success'
                          : effZ >= 0
                            ? 'font-semibold text-foreground'
                            : 'text-muted-foreground';
                    return (
                      <tr
                        key={player.id}
                        className={`group ${isInspected ? 'bg-muted' : 'hover:bg-muted'} ${
                          !fitCheck.allowed ? 'opacity-50' : ''
                        }`}
                      >
                        <td className="py-2 pr-2 tabular-nums text-muted-foreground">
                          {player.rank}
                        </td>
                        <td className="py-2 pr-2">
                          <button
                            type="button"
                            onClick={() =>
                              setInspectedPlayerId((prev) =>
                                prev === player.id ? null : player.id
                              )
                            }
                            className={buttonStyles({
                              variant: 'outline',
                              size: 'sm',
                              className: 'h-auto border-0 bg-transparent p-0 text-left',
                            })}
                          >
                            <ClubSquare club={player.club} />
                            <span className="font-semibold text-foreground hover:underline">
                              {player.name}
                            </span>
                          </button>
                        </td>
                        <td className="py-2 pr-2">
                          <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                            {player.position}
                          </span>
                        </td>
                        <td className="py-2 pr-2 text-xs tabular-nums text-muted-foreground">
                          {formatByeRounds(player.byeRounds)}
                        </td>
                        <td className={`py-2 pr-1.5 text-right tabular-nums ${overallColor}`}>
                          {formatOverall(effZ)}
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums text-muted-foreground">
                          {player.games || '—'}
                        </td>
                        <td className="py-2 pr-1.5 text-right font-medium tabular-nums">
                          {formatStat(player.perGame?.disposals)}
                        </td>
                        {PRACTICE_NINE_CATEGORIES.map((cat) => {
                          const isPunted = puntedCategories.includes(cat.key);
                          return (
                            <td key={cat.key} className="py-2 pr-1.5 text-right tabular-nums">
                              <span className={zBadgeClass(player.categoryZ?.[cat.key], isPunted)}>
                                {formatStat(player.perGame?.[cat.key])}
                              </span>
                            </td>
                          );
                        })}
                        <td className="py-2 pr-1.5 text-right tabular-nums text-muted-foreground">
                          {formatStat(player.perGame?.hitouts)}
                        </td>
                        <td
                          className={`sticky right-0 z-[1] py-2 pl-2 pr-4 text-right shadow-[-1px_0_0_0_var(--border)] ${
                            isInspected ? 'bg-muted' : 'bg-card group-hover:bg-muted'
                          }`}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleCheatSheet(player.id)}
                              aria-label={
                                cheatSheetIds.includes(player.id)
                                  ? `Remove ${player.name} from cheat sheet`
                                  : `Save ${player.name} to cheat sheet`
                              }
                              title={
                                cheatSheetIds.includes(player.id)
                                  ? 'Saved on your Cheat Sheet'
                                  : 'Save to your Cheat Sheet'
                              }
                              className={buttonStyles({
                                variant: cheatSheetIds.includes(player.id) ? 'primary' : 'outline',
                                size: 'sm',
                              })}
                            >
                              <Star className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={!isQueued && !fitCheck.allowed}
                              onClick={() => toggleQueue(player.id)}
                              title={
                                isQueued
                                  ? 'Remove from queue'
                                  : !fitCheck.allowed
                                    ? fitCheck.reason
                                    : 'Add to queue'
                              }
                              className={buttonStyles({
                                variant: isQueued ? 'primary' : 'outline',
                                size: 'sm',
                              })}
                            >
                              {isQueued ? 'Queued' : '+Q'}
                            </button>
                            <button
                              type="button"
                              disabled={!isUserTurn || !fitCheck.allowed}
                              title={
                                !fitCheck.allowed
                                  ? fitCheck.reason
                                  : !isUserTurn
                                    ? 'Wait for your turn'
                                    : userRosterAllocation?.benchFull &&
                                        userRosterAllocation.unfilledPositions.length > 0 &&
                                        !userRosterAllocation.unfilledPositions.some((pos) =>
                                          positionSuitsSlot(player.position, pos)
                                        )
                                      ? `Draft ${player.name} (shifts a dual-position player to open a spot)`
                                      : `Draft ${player.name}`
                              }
                              onClick={() => handleUserDraft(player)}
                              className={buttonStyles({ variant: 'primary', size: 'sm' })}
                            >
                              {fitCheck.allowed ? 'Draft' : 'Full'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredPlayers.length > visibleLimit && (
                <div className="mt-3 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 80)}
                    className={buttonStyles()}
                  >
                    Show more ({filteredPlayers.length - visibleLimit} remaining)
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Right rail: My Squad + Live 9-Cat Strength Meter / Queue / Log / Teams */}
          <aside className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-3.5 lg:col-span-4 xl:col-span-3">
            <div className="flex flex-wrap gap-1 border-b border-border pb-2.5">
              {(
                [
                  { id: 'SQUAD', label: `Squad (${userTeam?.picks.length ?? 0})` },
                  { id: 'QUEUE', label: `Queue (${queuedPlayers.length})` },
                  { id: 'SHEET', label: `Sheet (${cheatSheetIds.length})` },
                  { id: 'LOG', label: `Log (${draftState.picks.length})` },
                  { id: 'TEAMS', label: 'Teams' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRailTab(tab.id)}
                  className={buttonStyles({
                    variant: railTab === tab.id ? 'primary' : 'outline',
                    size: 'sm',
                  })}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="-mr-2.5 mt-3 max-h-[60vh] overflow-auto pr-3 [scrollbar-gutter:stable]">
              {railTab === 'SQUAD' && (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-5 gap-1 text-center text-xs">
                    {(['DEF', 'MID', 'RUC', 'FWD', 'BENCH'] as const).map((slot) => {
                      const limit = draftState.config.positionLimits[slot];
                      const count = userRosterAllocation?.counts[slot] ?? 0;
                      const isFull = limit > 0 && count >= limit;
                      const isBenchWarning =
                        slot === 'BENCH' &&
                        isFull &&
                        (userRosterAllocation?.unfilledPositions.length ?? 0) > 0;
                      return (
                        <div
                          key={slot}
                          className={`rounded-lg border px-1 py-1.5 ${
                            isBenchWarning
                              ? 'border-warning bg-warning-soft text-warning-text'
                              : isFull
                                ? 'border-foreground/30 bg-muted'
                                : 'border-border bg-muted'
                          }`}
                        >
                          <div className="font-semibold">{slot}</div>
                          <div
                            className={`tabular-nums ${
                              isBenchWarning
                                ? 'font-semibold text-warning-text'
                                : isFull
                                  ? 'font-semibold text-foreground'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {count}/{limit}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {userRosterAllocation?.benchFull &&
                    userRosterAllocation.unfilledPositions.length > 0 && (
                      <div className="flex items-center gap-1.5 rounded-lg border border-warning bg-warning-soft px-2.5 py-1.5 text-xs font-semibold text-warning-text">
                        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Bench full — open{' '}
                          {userRosterAllocation.unfilledPositions.length === 1
                            ? 'position'
                            : 'positions'}
                          : {userRosterAllocation.unfilledPositions.join(', ')}
                        </span>
                      </div>
                    )}

                  {/* Bye-stacking warnings */}
                  {byeStackWarnings.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      {byeStackWarnings.map((warn) => (
                        <div
                          key={warn.round}
                          className="flex items-center gap-1.5 rounded-lg border border-warning bg-warning-soft px-2.5 py-1.5 text-xs font-semibold text-warning-text"
                        >
                          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            Bye stack: {warn.count} players out in R{warn.round}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Live 9-Category Team Strength Meter */}
                  <div className="rounded-xl border border-border bg-muted p-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>9-Cat Team Balance</span>
                      {inspectedPlayer && (
                        <span className="font-normal text-muted-foreground">
                          + {inspectedPlayer.name.split(' ')[0]}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-col gap-1.5">
                      {PRACTICE_NINE_CATEGORIES.map((cat) => {
                        const isPunted = puntedCategories.includes(cat.key);
                        const currentZ = userCategoryProfile[cat.key];
                        const previewDelta = inspectedPlayer?.categoryZ?.[cat.key] ?? 0;
                        const clamped = Math.max(-6, Math.min(6, currentZ));
                        const pct = ((clamped + 6) / 12) * 100;
                        return (
                          <div key={cat.key} className="flex items-center gap-2 text-xs">
                            <span
                              className={`w-8 font-semibold text-muted-foreground ${
                                isPunted ? 'line-through' : ''
                              }`}
                            >
                              {cat.short}
                            </span>
                            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-card">
                              <div className="absolute left-1/2 top-0 h-full w-px bg-border" />
                              <div
                                className={`h-full rounded-full transition-all ${
                                  isPunted
                                    ? 'bg-border'
                                    : currentZ >= 1.5
                                      ? 'bg-success'
                                      : currentZ <= -1
                                        ? 'bg-warning'
                                        : 'bg-foreground'
                                }`}
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                            <span className="w-10 text-right font-medium tabular-nums">
                              {formatOverall(currentZ)}
                            </span>
                            {inspectedPlayer &&
                              typeof previewDelta === 'number' &&
                              previewDelta !== 0 && (
                                <span
                                  className={`w-10 text-right text-xs tabular-nums ${
                                    previewDelta > 0 ? 'text-success' : 'text-muted-foreground'
                                  }`}
                                >
                                  {previewDelta > 0
                                    ? `+${previewDelta.toFixed(1)}`
                                    : previewDelta.toFixed(1)}
                                </span>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {(userTeam?.picks.length ?? 0) === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      Draft players to watch your 9-category balance update live.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-xs">
                      {userTeam?.picks.map((pick, index) => {
                        const assignedSpot = userRosterAllocation?.assignments[index];
                        return (
                          <li
                            key={pick.pickNumber}
                            className="flex items-center justify-between py-2"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="w-6 text-muted-foreground">R{pick.round}</span>
                              <ClubSquare club={pick.player.club} />
                              <span className="font-medium">{pick.player.name}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              {assignedSpot === 'BENCH' && (
                                <span className="rounded border border-border bg-card px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                                  BENCH
                                </span>
                              )}
                              <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                                {pick.player.position}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {railTab === 'QUEUE' && (
                <div>
                  {queuedPlayers.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Click <Plus className="inline size-3" aria-hidden="true" />Q on any player to
                      queue them for your next pick or auto-pick.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-xs">
                      {queuedPlayers.map((player, index) => (
                        <li key={player.id} className="flex items-center justify-between py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-muted-foreground">{index + 1}.</span>
                            <ClubSquare club={player.club} />
                            <div>
                              <div className="font-medium">{player.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {player.position} · Z{' '}
                                {formatOverall(getEffectiveOverall(player, puntedCategories))}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveQueueItem(player.id, -1)}
                              disabled={index === 0}
                              aria-label={`Move ${player.name} up`}
                              className={buttonStyles({ size: 'sm' })}
                            >
                              <ArrowUp className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveQueueItem(player.id, 1)}
                              disabled={index === queuedPlayers.length - 1}
                              aria-label={`Move ${player.name} down`}
                              className={buttonStyles({ size: 'sm' })}
                            >
                              <ArrowDown className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleQueue(player.id)}
                              aria-label={`Remove ${player.name} from queue`}
                              className={buttonStyles({ size: 'sm' })}
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {railTab === 'SHEET' && (
                <div>
                  {cheatSheetPlayers.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Click the <Star className="inline size-3.5" aria-hidden="true" /> star on any
                      player to build your personal saved Cheat Sheet across mock drafts.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Saved in this browser</span>
                        <button
                          type="button"
                          onClick={() => {
                            persistCheatSheet([]);
                            setUseCheatSheetOrder(false);
                          }}
                          className={buttonStyles({ size: 'sm' })}
                        >
                          Clear all
                        </button>
                      </div>
                      <ul className="divide-y divide-border text-xs">
                        {cheatSheetPlayers.map((player, index) => {
                          const isTaken = draftedIdSet.has(player.id);
                          return (
                            <li
                              key={player.id}
                              className={`flex items-center justify-between py-2 ${
                                isTaken ? 'text-muted-foreground line-through' : ''
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-muted-foreground">{index + 1}.</span>
                                <ClubSquare club={player.club} />
                                <div>
                                  <div className="font-medium">{player.name}</div>
                                  <div className="text-xs text-muted-foreground">
                                    {player.position} · {formatByeRounds(player.byeRounds)}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => moveCheatSheetItem(player.id, -1)}
                                  disabled={index === 0}
                                  aria-label={`Move ${player.name} up in cheat sheet`}
                                  className={buttonStyles({ size: 'sm' })}
                                >
                                  <ArrowUp className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveCheatSheetItem(player.id, 1)}
                                  disabled={index === cheatSheetPlayers.length - 1}
                                  aria-label={`Move ${player.name} down in cheat sheet`}
                                  className={buttonStyles({ size: 'sm' })}
                                >
                                  <ArrowDown className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleCheatSheet(player.id)}
                                  aria-label={`Remove ${player.name} from cheat sheet`}
                                  className={buttonStyles({ size: 'sm' })}
                                >
                                  <X className="size-3.5" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {railTab === 'LOG' && (
                <div>
                  {draftState.picks.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      No picks made yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-xs">
                      {[...draftState.picks].reverse().map((pick) => {
                        const team = draftState.teams.find((t) => t.id === pick.teamId);
                        const valueDelta = pick.pickNumber - pick.player.rank;
                        return (
                          <li
                            key={pick.pickNumber}
                            className={`flex items-center justify-between gap-2 py-2 ${
                              team?.isUser ? 'font-semibold' : ''
                            }`}
                          >
                            <div className="min-w-0 truncate">
                              <span className="mr-1 text-muted-foreground">#{pick.pickNumber}</span>
                              <span>{team?.name}</span>
                              <span className="mx-1 text-muted-foreground">→</span>
                              <span>{pick.player.name}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {valueDelta >= 5 && (
                                <span className="rounded bg-success-soft px-1.5 py-0.5 text-xs font-semibold text-success">
                                  Steal +{valueDelta}
                                </span>
                              )}
                              {valueDelta <= -8 && (
                                <span className="rounded bg-warning-soft px-1.5 py-0.5 text-xs font-semibold text-warning-text">
                                  Reach
                                </span>
                              )}
                              <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                                {pick.player.position}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {railTab === 'TEAMS' && (
                <div className="flex flex-col gap-2.5">
                  {draftState.teams.map((team) => (
                    <div
                      key={team.id}
                      className={`rounded-xl border p-2.5 text-xs ${
                        team.isUser ? 'border-foreground bg-muted' : 'border-border'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>
                          #{team.slot} {team.name}
                        </span>
                        <span className="font-normal text-muted-foreground">
                          {team.personality ? BOT_PERSONALITY_LABELS[team.personality] : 'You'}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {team.picks.length === 0 ? (
                          <span className="text-muted-foreground">No picks yet</span>
                        ) : (
                          team.picks.map((pick) => (
                            <span
                              key={pick.pickNumber}
                              className="rounded border border-border bg-card px-1.5 py-0.5 text-xs"
                            >
                              {pick.player.name} ({pick.player.position})
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      {boardOpen && (
        <PracticeDraftBoardModal state={draftState} onClose={() => setBoardOpen(false)} />
      )}
    </div>
  );
}
