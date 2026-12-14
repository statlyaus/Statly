'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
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
  Trophy,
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
  canTeamDraftPlayer,
  chooseBotPick,
  chooseUserAutoPick,
  computeRecommendedPicks,
  computeTeamCategoryProfile,
  createPracticeDraftState,
  getOnClockTeam,
  getPicksUntilUserTurn,
  getRoundAndPickInRound,
  getTeamIndexForPick,
  getTotalRounds,
  PRACTICE_DRAFT_PRESETS,
  PRACTICE_NINE_CATEGORIES,
  type PracticeBotSpeed,
  type PracticeCategoryKey,
  type PracticeDraftConfig,
  type PracticeDraftFormat,
  type PracticeDraftPlayer,
  type PracticeDraftPresetId,
  type PracticeDraftState,
} from '@/lib/draft/practiceDraftEngine';
import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';

interface PracticeDraftWorkspaceProps {
  players: PracticeDraftPlayer[];
  statsSeason: number | null;
}

type PositionFilter = 'ALL' | 'DEF' | 'MID' | 'RUC' | 'FWD';
type RailTab = 'SQUAD' | 'QUEUE' | 'LOG' | 'TEAMS';
type SortKey =
  | 'rank'
  | 'games'
  | 'disposals'
  | 'hitouts'
  | PracticeCategoryKey;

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

function zBadgeClass(z: number | null | undefined): string {
  if (z === null || z === undefined || !Number.isFinite(z)) return 'text-muted-foreground';
  if (z >= 1.5) return 'rounded bg-success/20 px-1.5 py-0.5 font-semibold text-success';
  if (z >= 0.5) return 'font-medium text-foreground';
  if (z <= -0.8) return 'text-muted-foreground/70';
  return 'text-muted-foreground';
}

function getSortValue(player: PracticeDraftPlayer, key: SortKey): number {
  if (key === 'rank') {
    return player.overall !== null && Number.isFinite(player.overall)
      ? player.overall
      : -999 - player.rank;
  }
  if (key === 'games') return player.games ?? -1;
  const val = player.perGame?.[key];
  return val !== null && val !== undefined && Number.isFinite(val) ? val : -1;
}

function makeFreshSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export default function PracticeDraftWorkspace({
  players,
  statsSeason,
}: PracticeDraftWorkspaceProps) {
  // Setup state
  const [teamCount, setTeamCount] = useState<number>(8);
  const [userSlotChoice, setUserSlotChoice] = useState<number | 'RANDOM'>('RANDOM');
  const [format, setFormat] = useState<PracticeDraftFormat>('SNAKE');
  const [presetId, setPresetId] = useState<PracticeDraftPresetId>('QUICK_10');
  const [pickSeconds, setPickSeconds] = useState<number>(60);
  const [botSpeed, setBotSpeed] = useState<PracticeBotSpeed>('FAST');

  // Active draft state
  const [draftState, setDraftState] = useState<PracticeDraftState | null>(null);
  const [paused, setPaused] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [queueIds, setQueueIds] = useState<string[]>([]);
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

  const allClubs = useMemo(
    () => Array.from(new Set(players.map((p) => p.club).filter(Boolean))).sort(),
    [players]
  );

  const onClockTeam = useMemo(
    () => (draftState ? getOnClockTeam(draftState) : null),
    [draftState]
  );
  const isUserTurn = Boolean(onClockTeam?.isUser && draftState && !draftState.completed);
  const picksUntilUser = useMemo(
    () => (draftState ? getPicksUntilUserTurn(draftState) : null),
    [draftState]
  );

  const startDraft = useCallback(() => {
    const seed = makeFreshSeed();
    const resolvedSlot =
      userSlotChoice === 'RANDOM'
        ? (seed % teamCount) + 1
        : Math.min(teamCount, Math.max(1, userSlotChoice));
    const preset = PRACTICE_DRAFT_PRESETS[presetId];
    const config: PracticeDraftConfig = {
      teamCount,
      userSlot: resolvedSlot,
      format,
      presetId,
      positionLimits: { ...preset.positionLimits },
      pickSeconds,
      botSpeed,
      seed,
    };
    setDraftState(createPracticeDraftState(config, players.length));
    setPaused(false);
    setSecondsLeft(pickSeconds);
    setQueueIds([]);
    setSearch('');
    setPositionFilter('ALL');
    setClubFilter('ALL');
    setSortKey('rank');
    setRailTab('SQUAD');
    setVisibleLimit(80);
    setInspectedPlayerId(null);
    setBoardOpen(false);
    setCopiedRecap(false);
  }, [botSpeed, format, pickSeconds, players.length, presetId, teamCount, userSlotChoice]);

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
      const picked = chooseUserAutoPick(current, players, queueIds);
      if (!picked) return current;
      return applyPracticePick(current, picked, true);
    });
  }, [players, queueIds]);

  const handleSimToUserTurn = useCallback(() => {
    setDraftState((current) => {
      if (!current || current.completed) return current;
      let next = current;
      while (!next.completed) {
        const team = getOnClockTeam(next);
        if (!team || team.isUser) break;
        const picked = chooseBotPick(next, players, team);
        if (!picked) break;
        next = applyPracticePick(next, picked, true);
      }
      return next;
    });
  }, [players]);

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
        if (!picked) return current;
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

  // User countdown timer
  useEffect(() => {
    if (!draftState || draftState.completed || paused) return;
    if (draftState.config.pickSeconds <= 0) return;
    const team = getOnClockTeam(draftState);
    if (!team?.isUser) return;

    if (secondsLeft <= 0) {
      handleUserAutoPick();
      return;
    }

    const timer = window.setTimeout(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [draftState, handleUserAutoPick, paused, secondsLeft]);

  const draftedIdSet = useMemo(
    () => new Set(draftState?.draftedPlayerIds ?? []),
    [draftState?.draftedPlayerIds]
  );

  const userTeam = useMemo(
    () => draftState?.teams.find((team) => team.isUser) ?? null,
    [draftState?.teams]
  );

  const userCategoryProfile = useMemo(
    () => computeTeamCategoryProfile(userTeam),
    [userTeam]
  );

  const recommendations = useMemo(
    () => (draftState ? computeRecommendedPicks(draftState, players, userTeam, 3) : []),
    [draftState, players, userTeam]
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
    if (sortKey === 'rank') return list;
    return [...list].sort(
      (a, b) => getSortValue(b, sortKey) - getSortValue(a, sortKey) || a.rank - b.rank
    );
  }, [clubFilter, draftedIdSet, hideUnranked, players, positionFilter, search, sortKey]);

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

  // Build upcoming horizontal snake pick train (last 2 picks + current + next 8)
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
    const activePreset = PRACTICE_DRAFT_PRESETS[presetId];
    return (
      <div className="min-h-screen bg-muted text-foreground">
        <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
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
              -player pool{statsSeason ? ` and ${statsSeason} rankings` : ''}. Includes snake pick
              train, live 9-cat team balance, player inspector, and draft report card.
            </p>
          </div>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="grid gap-6 md:grid-cols-2">
              <fieldset className="md:col-span-2">
                <legend className="text-sm font-semibold">Draft length &amp; roster spots</legend>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {(Object.keys(PRACTICE_DRAFT_PRESETS) as PracticeDraftPresetId[]).map((id) => {
                    const preset = PRACTICE_DRAFT_PRESETS[id];
                    const selected = presetId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPresetId(id)}
                        className={`rounded-xl border p-4 text-left transition ${
                          selected
                            ? 'border-foreground bg-muted ring-1 ring-foreground'
                            : 'border-border bg-card hover:bg-muted/60'
                        }`}
                      >
                        <div className="font-semibold">{preset.label}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {preset.description}
                        </div>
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
                      className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                        teamCount === count
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-border bg-card text-foreground hover:bg-muted'
                      }`}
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
                      className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                        format === option
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-border bg-card text-foreground hover:bg-muted'
                      }`}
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
                      className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                        pickSeconds === option.value
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-border bg-card text-foreground hover:bg-muted'
                      }`}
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
                      className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                        botSpeed === option.id
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-border bg-card text-foreground hover:bg-muted'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <div className="text-xs text-muted-foreground">
                {teamCount} teams × {getTotalRounds(activePreset.positionLimits)} rounds ={' '}
                <span className="font-semibold text-foreground">
                  {teamCount * getTotalRounds(activePreset.positionLimits)} total picks
                </span>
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
        '',
        'My Squad:',
        ...(userTeam?.picks ?? []).map(
          (p) => `R${p.round}.${p.pickInRound} (#${p.pickNumber}) ${p.player.name} (${p.player.club} - ${p.player.position}) Z: ${formatOverall(p.player.overall)}`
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

          {/* 9-Category League Ranks */}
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
                          ? 'border-success/50 bg-success-soft'
                          : isBottom
                            ? 'border-warning/50 bg-warning-soft'
                            : 'border-border bg-muted/40'
                      }`}
                    >
                      <div className="text-[11px] font-semibold text-muted-foreground">
                        {cat.short}
                      </div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums">#{cat.rank}</div>
                      <div className="text-[11px] tabular-nums text-muted-foreground">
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
                      <tr
                        key={item.teamId}
                        className={item.isUser ? 'bg-muted/70 font-semibold' : ''}
                      >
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
                      <ClubSquare club={pick.player.club} size="sm" />
                      <div>
                        <span className="font-medium">{pick.player.name}</span>
                        <span className="ml-2 text-xs text-muted-foreground">
                          {pick.player.club}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded bg-muted px-2 py-0.5 font-semibold">
                        {pick.player.position}
                      </span>
                      <span className="w-12 text-right tabular-nums font-semibold">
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
                <span className="rounded-full border border-border bg-muted/70 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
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
              <button
                type="button"
                onClick={() => setDraftState(null)}
                className={buttonStyles()}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>

          {/* Horizontal Snake Pick Train */}
          <div
            className="flex gap-2 overflow-x-auto pb-1"
            aria-label="Draft pick order"
          >
            {pickTrainSlots.map((slot) => (
              <div
                key={slot.pickNumber}
                className={`min-w-[126px] shrink-0 rounded-xl border px-2.5 py-1.5 text-xs ${
                  slot.status === 'current'
                    ? 'border-foreground bg-foreground text-background'
                    : slot.team?.isUser && slot.status === 'upcoming'
                      ? 'border-warning bg-warning-soft text-foreground'
                      : slot.status === 'done'
                        ? 'border-border bg-muted/50 text-muted-foreground'
                        : 'border-border bg-card text-foreground'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] opacity-80">
                  <span>
                    R{slot.round}.{slot.pickInRound}
                  </span>
                  <span>#{slot.pickNumber}</span>
                </div>
                <div className="mt-0.5 truncate font-semibold">
                  {slot.team?.isUser ? 'YOUR PICK' : (slot.team?.name ?? 'Bot')}
                </div>
                <div className="truncate text-[10px] opacity-80">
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

        {/* Smart Recommended Picks Strip */}
        {recommendations.length > 0 && (
          <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Sparkles className="size-3.5" aria-hidden="true" />
              Suggested for your squad
            </div>
            <div className="grid flex-1 gap-2 sm:grid-cols-3">
              {recommendations.map((rec) => {
                const fit = userTeam
                  ? canTeamDraftPlayer(userTeam, draftState.config.positionLimits, rec.player.position)
                  : { allowed: false };
                return (
                  <div
                    key={rec.player.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setInspectedPlayerId(rec.player.id)}
                      className="flex min-w-0 items-center gap-2 text-left"
                    >
                      <ClubSquare club={rec.player.club} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate font-semibold">
                          #{rec.player.rank} {rec.player.name}{' '}
                          <span className="text-muted-foreground">({rec.player.position})</span>
                        </div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {rec.reason} · Z {formatOverall(rec.player.overall)}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={!isUserTurn || !fit.allowed}
                      onClick={() => handleUserDraft(rec.player)}
                      className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold ${
                        isUserTurn && fit.allowed
                          ? 'bg-foreground text-background hover:opacity-90'
                          : 'cursor-not-allowed bg-muted text-muted-foreground opacity-50'
                      }`}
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
          {/* Left: Available players pool + inline Quick-Inspect Drawer */}
          <section className="flex flex-col rounded-2xl border border-border bg-card p-3.5 lg:col-span-8 xl:col-span-9">
            {/* Click-to-inspect Player 9-Cat Breakdown */}
            {inspectedPlayer && (
              <div className="mb-3 rounded-xl border border-foreground/30 bg-muted/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <ClubSquare club={inspectedPlayer.club} size="md" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          #{inspectedPlayer.rank} {inspectedPlayer.name}
                        </span>
                        <span className="rounded bg-card px-2 py-0.5 text-xs font-semibold">
                          {inspectedPlayer.position}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {inspectedPlayer.club} · {inspectedPlayer.games || 0}G · Overall Z{' '}
                          <strong className="text-foreground">
                            {formatOverall(inspectedPlayer.overall)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={
                        !isUserTurn ||
                        !userTeam ||
                        !canTeamDraftPlayer(
                          userTeam,
                          draftState.config.positionLimits,
                          inspectedPlayer.position
                        ).allowed
                      }
                      onClick={() => handleUserDraft(inspectedPlayer)}
                      className="rounded-lg bg-foreground px-3 py-1 text-xs font-semibold text-background disabled:opacity-40"
                    >
                      Draft {inspectedPlayer.name.split(' ')[0]}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectedPlayerId(null)}
                      aria-label="Close player breakdown"
                      className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:grid-cols-9">
                  {PRACTICE_NINE_CATEGORIES.map((cat) => {
                    const pg = inspectedPlayer.perGame?.[cat.key];
                    const z = inspectedPlayer.categoryZ?.[cat.key];
                    return (
                      <div
                        key={cat.key}
                        className="rounded-lg border border-border bg-card px-2 py-1.5 text-center text-[11px]"
                      >
                        <div className="font-semibold text-muted-foreground">{cat.short}</div>
                        <div className="mt-0.5 font-bold tabular-nums">{formatStat(pg)}</div>
                        <div className={`text-[10px] tabular-nums ${zBadgeClass(z)}`}>
                          Z {formatOverall(z ?? null)}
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
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setVisibleLimit(80);
                  }}
                  placeholder="Search player or club…"
                  aria-label="Search available players"
                  className="w-full rounded-lg border border-border bg-muted/40 py-1.5 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by position">
                {POSITION_FILTERS.map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => {
                      setPositionFilter(pos);
                      setVisibleLimit(80);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      positionFilter === pos
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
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
            </div>

            {/* Full 9-Category Sortable Player Table */}
            <div className="mt-3 max-h-[62vh] overflow-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-border bg-card text-[11px] text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 pr-2">Player (click for 9-cat)</th>
                    <th className="py-2 pr-2">Pos</th>
                    {(
                      [
                        { key: 'rank', label: '9-Cat Z', title: '9-category Z-score total' },
                        { key: 'games', label: 'G', title: 'Games played' },
                        { key: 'disposals', label: 'DISP', title: 'Disposals / game' },
                        { key: 'goals', label: 'GLS', title: 'Goals / game' },
                        { key: 'tackles', label: 'TCK', title: 'Tackles / game' },
                        { key: 'inside50s', label: 'I50', title: 'Inside 50s / game' },
                        { key: 'intercepts', label: 'INT', title: 'Intercepts / game' },
                        { key: 'contestedMarks', label: 'CM', title: 'Contested marks / game' },
                        { key: 'rebound50s', label: 'R50', title: 'Rebound 50s / game' },
                        { key: 'contestedPossessions', label: 'CP', title: 'Contested poss. / game' },
                        { key: 'effectiveDisposals', label: 'ED', title: 'Effective disp. / game' },
                        { key: 'scoreInvolvements', label: 'SI', title: 'Score involvements / game' },
                        { key: 'hitouts', label: 'HO', title: 'Hitouts / game' },
                      ] as const
                    ).map((col) => (
                      <th key={col.key} className="py-2 pr-1.5 text-right">
                        <button
                          type="button"
                          title={`Sort by ${col.title}`}
                          onClick={() => setSortKey(col.key)}
                          className={`hover:text-foreground ${
                            sortKey === col.key ? 'font-bold text-foreground underline' : ''
                          }`}
                        >
                          {col.label}
                        </button>
                      </th>
                    ))}
                    <th className="sticky right-0 bg-card py-2 pl-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredPlayers.slice(0, visibleLimit).map((player) => {
                    const fitCheck = userTeam
                      ? canTeamDraftPlayer(
                          userTeam,
                          draftState.config.positionLimits,
                          player.position
                        )
                      : { allowed: false };
                    const isQueued = queueIds.includes(player.id);
                    const isInspected = inspectedPlayerId === player.id;
                    const overallColor =
                      player.overall === null
                        ? 'text-muted-foreground'
                        : player.overall >= 6
                          ? 'font-bold text-success'
                          : player.overall >= 0
                            ? 'font-semibold text-foreground'
                            : 'text-muted-foreground';
                    return (
                      <tr
                        key={player.id}
                        className={isInspected ? 'bg-muted/80' : 'hover:bg-muted/50'}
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
                            className="flex items-center gap-2 text-left"
                          >
                            <ClubSquare club={player.club} size="sm" />
                            <div>
                              <div className="font-semibold text-foreground hover:underline">
                                {player.name}
                              </div>
                              <div className="text-[11px] text-muted-foreground">{player.club}</div>
                            </div>
                          </button>
                        </td>
                        <td className="py-2 pr-2">
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold">
                            {player.position}
                          </span>
                        </td>
                        <td className={`py-2 pr-1.5 text-right tabular-nums ${overallColor}`}>
                          {formatOverall(player.overall)}
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums text-muted-foreground">
                          {player.games || '—'}
                        </td>
                        <td className="py-2 pr-1.5 text-right font-medium tabular-nums">
                          {formatStat(player.perGame?.disposals)}
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.goals)}>
                            {formatStat(player.perGame?.goals)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.tackles)}>
                            {formatStat(player.perGame?.tackles)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.inside50s)}>
                            {formatStat(player.perGame?.inside50s)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.intercepts)}>
                            {formatStat(player.perGame?.intercepts)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.contestedMarks)}>
                            {formatStat(player.perGame?.contestedMarks)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.rebound50s)}>
                            {formatStat(player.perGame?.rebound50s)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.contestedPossessions)}>
                            {formatStat(player.perGame?.contestedPossessions)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.effectiveDisposals)}>
                            {formatStat(player.perGame?.effectiveDisposals)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums">
                          <span className={zBadgeClass(player.categoryZ?.scoreInvolvements)}>
                            {formatStat(player.perGame?.scoreInvolvements)}
                          </span>
                        </td>
                        <td className="py-2 pr-1.5 text-right tabular-nums text-muted-foreground">
                          {formatStat(player.perGame?.hitouts)}
                        </td>
                        <td className="sticky right-0 bg-card py-2 pl-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleQueue(player.id)}
                              title={isQueued ? 'Remove from queue' : 'Add to queue'}
                              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                                isQueued
                                  ? 'border-foreground bg-muted text-foreground'
                                  : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                              }`}
                            >
                              {isQueued ? 'Queued' : '+Q'}
                            </button>
                            <button
                              type="button"
                              disabled={!isUserTurn || !fitCheck.allowed}
                              title={
                                !isUserTurn
                                  ? 'Wait for your turn'
                                  : !fitCheck.allowed
                                    ? fitCheck.reason
                                    : `Draft ${player.name}`
                              }
                              onClick={() => handleUserDraft(player)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                                isUserTurn && fitCheck.allowed
                                  ? 'bg-foreground text-background hover:opacity-90'
                                  : 'cursor-not-allowed bg-muted text-muted-foreground opacity-50'
                              }`}
                            >
                              Draft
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
          <aside className="flex flex-col rounded-2xl border border-border bg-card p-3.5 lg:col-span-4 xl:col-span-3">
            <div className="flex flex-wrap gap-1 border-b border-border pb-2.5">
              {(
                [
                  { id: 'SQUAD', label: `Squad (${userTeam?.picks.length ?? 0})` },
                  { id: 'QUEUE', label: `Queue (${queuedPlayers.length})` },
                  { id: 'LOG', label: `Log (${draftState.picks.length})` },
                  { id: 'TEAMS', label: 'Teams' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRailTab(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    railTab === tab.id
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="mt-3 max-h-[62vh] overflow-auto">
              {railTab === 'SQUAD' && (
                <div className="flex flex-col gap-3">
                  {/* Position slots */}
                  <div className="grid grid-cols-5 gap-1 text-center text-[11px]">
                    {(['DEF', 'MID', 'RUC', 'FWD', 'BENCH'] as const).map((slot) => {
                      const limit = draftState.config.positionLimits[slot];
                      const count =
                        slot === 'BENCH'
                          ? Math.max(
                              0,
                              (userTeam?.picks.length ?? 0) -
                                (draftState.config.positionLimits.DEF +
                                  draftState.config.positionLimits.MID +
                                  draftState.config.positionLimits.RUC +
                                  draftState.config.positionLimits.FWD)
                            )
                          : (userTeam?.picks.filter((pick) =>
                              positionSuitsSlot(pick.player.position, slot)
                            ).length ?? 0);
                      return (
                        <div
                          key={slot}
                          className="rounded-lg border border-border bg-muted/50 px-1 py-1.5"
                        >
                          <div className="font-semibold">{slot}</div>
                          <div className="tabular-nums text-muted-foreground">
                            {count}/{limit}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Live 9-Category Team Strength Meter */}
                  <div className="rounded-xl border border-border bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span>9-Cat Team Balance</span>
                      {inspectedPlayer && (
                        <span className="text-[10px] font-normal text-muted-foreground">
                          + {inspectedPlayer.name.split(' ')[0]} preview
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-col gap-1.5">
                      {PRACTICE_NINE_CATEGORIES.map((cat) => {
                        const currentZ = userCategoryProfile[cat.key];
                        const previewDelta = inspectedPlayer?.categoryZ?.[cat.key] ?? 0;
                        const clamped = Math.max(-6, Math.min(6, currentZ));
                        const pct = ((clamped + 6) / 12) * 100;
                        return (
                          <div key={cat.key} className="flex items-center gap-2 text-[11px]">
                            <span className="w-8 font-semibold text-muted-foreground">
                              {cat.short}
                            </span>
                            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <div className="absolute left-1/2 top-0 h-full w-px bg-border" />
                              <div
                                className={`h-full rounded-full transition-all ${
                                  currentZ >= 1.5
                                    ? 'bg-success'
                                    : currentZ <= -1
                                      ? 'bg-warning'
                                      : 'bg-foreground/70'
                                }`}
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                            <span className="w-10 text-right tabular-nums font-medium">
                              {formatOverall(currentZ)}
                            </span>
                            {inspectedPlayer && typeof previewDelta === 'number' && previewDelta !== 0 && (
                              <span
                                className={`w-9 text-right text-[10px] tabular-nums ${
                                  previewDelta > 0 ? 'text-success' : 'text-muted-foreground'
                                }`}
                              >
                                {previewDelta > 0 ? `+${previewDelta.toFixed(1)}` : previewDelta.toFixed(1)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Drafted players */}
                  {(userTeam?.picks.length ?? 0) === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      Draft players to watch your 9-category balance update live.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-xs">
                      {userTeam?.picks.map((pick) => (
                        <li
                          key={pick.pickNumber}
                          className="flex items-center justify-between py-2"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="w-6 text-muted-foreground">R{pick.round}</span>
                            <ClubSquare club={pick.player.club} size="sm" />
                            <span className="font-medium">{pick.player.name}</span>
                          </div>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
                            {pick.player.position}
                          </span>
                        </li>
                      ))}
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
                            <ClubSquare club={player.club} size="sm" />
                            <div>
                              <div className="font-medium">{player.name}</div>
                              <div className="text-[10px] text-muted-foreground">
                                {player.position} · Z {formatOverall(player.overall)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => moveQueueItem(player.id, -1)}
                              disabled={index === 0}
                              aria-label={`Move ${player.name} up`}
                              className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                            >
                              <ArrowUp className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveQueueItem(player.id, 1)}
                              disabled={index === queuedPlayers.length - 1}
                              aria-label={`Move ${player.name} down`}
                              className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                            >
                              <ArrowDown className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleQueue(player.id)}
                              aria-label={`Remove ${player.name} from queue`}
                              className="rounded p-1 text-muted-foreground hover:bg-muted"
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
                              <span className="mr-1 text-muted-foreground">
                                #{pick.pickNumber}
                              </span>
                              <span>{team?.name}</span>
                              <span className="mx-1 text-muted-foreground">→</span>
                              <span>{pick.player.name}</span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {valueDelta >= 5 && (
                                <span className="rounded bg-success/20 px-1 py-0.5 text-[10px] font-semibold text-success">
                                  Steal +{valueDelta}
                                </span>
                              )}
                              {valueDelta <= -8 && (
                                <span className="rounded bg-warning-soft px-1 py-0.5 text-[10px] font-semibold text-warning-text">
                                  Reach
                                </span>
                              )}
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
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
                        team.isUser ? 'border-foreground bg-muted/50' : 'border-border'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>
                          #{team.slot} {team.name}
                        </span>
                        <span className="text-[11px] font-normal text-muted-foreground">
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
                              className="rounded border border-border bg-card px-1.5 py-0.5 text-[11px]"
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
