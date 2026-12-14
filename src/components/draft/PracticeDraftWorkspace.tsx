'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bot,
  FastForward,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';
import {
  applyPracticePick,
  BOT_PERSONALITY_LABELS,
  buildPracticeDraftSummary,
  canTeamDraftPlayer,
  chooseBotPick,
  chooseUserAutoPick,
  createPracticeDraftState,
  getOnClockTeam,
  getRoundAndPickInRound,
  getTotalRounds,
  PRACTICE_DRAFT_PRESETS,
  type PracticeBotSpeed,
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
type RailTab = 'SQUAD' | 'QUEUE' | 'LOG' | 'BOARD';
type SortKey =
  | 'rank'
  | 'games'
  | 'disposals'
  | 'goals'
  | 'tackles'
  | 'marks'
  | 'hitouts'
  | 'intercepts'
  | 'contestedPossessions'
  | 'scoreInvolvements';

function formatStat(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(1);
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
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [railTab, setRailTab] = useState<RailTab>('SQUAD');
  const [visibleLimit, setVisibleLimit] = useState(80);

  const onClockTeam = useMemo(
    () => (draftState ? getOnClockTeam(draftState) : null),
    [draftState]
  );
  const isUserTurn = Boolean(onClockTeam?.isUser && draftState && !draftState.completed);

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
    setRailTab('SQUAD');
    setVisibleLimit(80);
  }, [botSpeed, format, pickSeconds, players.length, presetId, teamCount, userSlotChoice]);

  const handleUserDraft = useCallback(
    (player: PracticeDraftPlayer) => {
      setDraftState((current) => {
        if (!current || current.completed) return current;
        const team = getOnClockTeam(current);
        if (!team?.isUser) return current;
        return applyPracticePick(current, player, false);
      });
      setQueueIds((prev) => prev.filter((id) => id !== player.id));
    },
    []
  );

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

  // User countdown timer (only runs when user is on the clock and timer > 0)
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

  const filteredPlayers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = players.filter((player) => {
      if (draftedIdSet.has(player.id)) return false;
      if (positionFilter !== 'ALL' && !positionSuitsSlot(player.position, positionFilter)) {
        return false;
      }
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
  }, [draftedIdSet, players, positionFilter, search, sortKey]);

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

  // Setup screen
  if (!draftState) {
    const activePreset = PRACTICE_DRAFT_PRESETS[presetId];
    return (
      <div className="min-h-screen bg-muted text-foreground">
        <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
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
                Rehearse your AFL Fantasy draft strategy against simulated managers using the live{' '}
                {players.length}-player pool
                {statsSeason ? ` and ${statsSeason} 9-category rankings` : ''}. Nothing affects your
                real leagues.
              </p>
            </div>
          </div>

          <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
            <div className="grid gap-6 md:grid-cols-2">
              {/* Roster preset */}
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

              {/* League size */}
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

              {/* Format */}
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

              {/* User draft slot */}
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

              {/* Pick timer */}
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

              {/* Bot speed */}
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

  // Post-draft summary screen
  if (draftState.completed) {
    const summaries = buildPracticeDraftSummary(draftState);
    const userSummary = summaries.find((item) => item.isUser);
    return (
      <div className="min-h-screen bg-muted text-foreground">
        <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold">
                <Trophy className="size-3.5" aria-hidden="true" />
                Practice draft complete
              </div>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">
                {userSummary
                  ? `Your squad ranked #${userSummary.rank} of ${summaries.length}`
                  : 'Draft complete'}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Ranked by projected {statsSeason ?? 'season'} 9-category Z-score total across all{' '}
                {draftState.picks.length} picks.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={startDraft}
                className={buttonStyles({ variant: 'primary' })}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Draft again
              </button>
              <button
                type="button"
                onClick={() => setDraftState(null)}
                className={buttonStyles()}
              >
                Change settings
              </button>
              <Link href="/drafts" className={buttonStyles()}>
                Draft Hub
              </Link>
            </div>
          </header>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Leaderboard */}
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">Projected draft grades</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Team</th>
                      <th className="py-2 pr-3">Total Z</th>
                      <th className="py-2">Best value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {summaries.map((item) => (
                      <tr key={item.teamId} className={item.isUser ? 'bg-muted/70 font-semibold' : ''}>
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

            {/* User's final roster */}
            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">Your drafted squad</h2>
              <ul className="mt-3 divide-y divide-border text-sm">
                {(userTeam?.picks ?? []).map((pick) => (
                  <li key={pick.pickNumber} className="flex items-center justify-between py-2">
                    <div>
                      <span className="mr-2 text-xs text-muted-foreground">
                        R{pick.round}.{pick.pickInRound}
                      </span>
                      <span className="font-medium">{pick.player.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{pick.player.club}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded bg-muted px-2 py-0.5 font-semibold">
                        {pick.player.position}
                      </span>
                      <span className="w-12 text-right tabular-nums text-muted-foreground">
                        {formatOverall(pick.player.overall)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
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
      <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 px-4 py-4 sm:px-6 lg:px-8">
        {/* Top clock & status banner */}
        <header
          className={`flex flex-col gap-3 rounded-2xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between ${
            isUserTurn
              ? 'border-foreground bg-card ring-2 ring-foreground'
              : 'border-border bg-card'
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold tabular-nums">
              Round {round}/{totalRounds} · Pick #{draftState.currentPickNumber}/
              {draftState.totalPicks} (R{round}.{pickInRound})
            </span>
            <div className="text-sm font-semibold">
              {isUserTurn ? (
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-4" aria-hidden="true" />
                  You&apos;re on the clock!
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Bot className="size-4" aria-hidden="true" />
                  {onClockTeam?.name ?? 'Bot'} is picking…
                </span>
              )}
            </div>
            {draftState.config.pickSeconds > 0 && isUserTurn && (
              <span className="rounded-lg border border-border bg-muted px-2.5 py-1 text-sm font-bold tabular-nums">
                {secondsLeft}s
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
        </header>

        {/* Main 2-column draft room */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Available players pool */}
          <section className="flex flex-col rounded-2xl border border-border bg-card p-4 lg:col-span-7 xl:col-span-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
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
                  className="w-full rounded-lg border border-border bg-muted/40 py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by position">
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
            </div>

            <div className="mt-3 max-h-[65vh] overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 pr-2">Player</th>
                    <th className="py-2 pr-2">Pos</th>
                    {(
                      [
                        { key: 'rank', label: '9-Cat Z', title: '9-category Z-score total', always: true },
                        { key: 'games', label: 'G', title: 'Games played', always: false },
                        { key: 'disposals', label: 'DISP', title: 'Disposals per game', always: true },
                        { key: 'goals', label: 'GLS', title: 'Goals per game', always: true },
                        { key: 'tackles', label: 'TCK', title: 'Tackles per game', always: false },
                        { key: 'marks', label: 'MRK', title: 'Marks per game', always: false },
                        { key: 'hitouts', label: 'HO', title: 'Hitouts per game', always: false },
                        { key: 'intercepts', label: 'INT', title: 'Intercepts per game', always: false },
                      ] as const
                    ).map((col) => (
                      <th
                        key={col.key}
                        className={`py-2 pr-2 text-right ${col.always ? '' : 'hidden xl:table-cell'}`}
                      >
                        <button
                          type="button"
                          title={`Sort by ${col.title}`}
                          onClick={() => setSortKey(col.key)}
                          className={`inline-flex items-center gap-0.5 hover:text-foreground ${
                            sortKey === col.key ? 'font-bold text-foreground underline' : ''
                          }`}
                        >
                          {col.label}
                        </button>
                      </th>
                    ))}
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredPlayers.slice(0, visibleLimit).map((player) => {
                    const fitCheck = userTeam
                      ? canTeamDraftPlayer(userTeam, draftState.config.positionLimits, player.position)
                      : { allowed: false };
                    const isQueued = queueIds.includes(player.id);
                    const overallColor =
                      player.overall === null
                        ? 'text-muted-foreground'
                        : player.overall >= 4
                          ? 'text-success font-bold'
                          : player.overall >= 0
                            ? 'text-foreground font-semibold'
                            : 'text-muted-foreground';
                    return (
                      <tr key={player.id} className="hover:bg-muted/50">
                        <td className="py-2 pr-2 text-xs tabular-nums text-muted-foreground">
                          {player.rank}
                        </td>
                        <td className="py-2 pr-2">
                          <div className="font-medium">{player.name}</div>
                          <div className="text-xs text-muted-foreground">{player.club}</div>
                        </td>
                        <td className="py-2 pr-2">
                          <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold">
                            {player.position}
                          </span>
                        </td>
                        <td className={`py-2 pr-2 text-right text-xs tabular-nums ${overallColor}`}>
                          {formatOverall(player.overall)}
                        </td>
                        <td className="hidden py-2 pr-2 text-right text-xs tabular-nums text-muted-foreground xl:table-cell">
                          {player.games || '—'}
                        </td>
                        <td className="py-2 pr-2 text-right text-xs tabular-nums">
                          {formatStat(player.perGame?.disposals)}
                        </td>
                        <td className="py-2 pr-2 text-right text-xs tabular-nums">
                          {formatStat(player.perGame?.goals)}
                        </td>
                        <td className="hidden py-2 pr-2 text-right text-xs tabular-nums text-muted-foreground xl:table-cell">
                          {formatStat(player.perGame?.tackles)}
                        </td>
                        <td className="hidden py-2 pr-2 text-right text-xs tabular-nums text-muted-foreground xl:table-cell">
                          {formatStat(player.perGame?.marks)}
                        </td>
                        <td className="hidden py-2 pr-2 text-right text-xs tabular-nums text-muted-foreground xl:table-cell">
                          {formatStat(player.perGame?.hitouts)}
                        </td>
                        <td className="hidden py-2 pr-2 text-right text-xs tabular-nums text-muted-foreground xl:table-cell">
                          {formatStat(player.perGame?.intercepts)}
                        </td>
                        <td className="py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleQueue(player.id)}
                              title={isQueued ? 'Remove from queue' : 'Add to queue'}
                              className={`rounded-lg border px-2 py-1 text-xs font-medium transition ${
                                isQueued
                                  ? 'border-foreground bg-muted text-foreground'
                                  : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                              }`}
                            >
                              {isQueued ? 'Queued' : '+ Queue'}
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
                              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                                isUserTurn && fitCheck.allowed
                                  ? 'bg-foreground text-background hover:opacity-90'
                                  : 'cursor-not-allowed bg-muted text-muted-foreground opacity-60'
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

          {/* Right rail: Squad / Queue / Draft Log / Board */}
          <aside className="flex flex-col rounded-2xl border border-border bg-card p-4 lg:col-span-5 xl:col-span-4">
            <div className="flex flex-wrap gap-1 border-b border-border pb-3">
              {(
                [
                  { id: 'SQUAD', label: `My Squad (${userTeam?.picks.length ?? 0})` },
                  { id: 'QUEUE', label: `Queue (${queuedPlayers.length})` },
                  { id: 'LOG', label: `Log (${draftState.picks.length})` },
                  { id: 'BOARD', label: 'Teams' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRailTab(tab.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    railTab === tab.id
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="mt-3 max-h-[60vh] overflow-auto">
              {railTab === 'SQUAD' && (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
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
                        <div key={slot} className="rounded-lg border border-border bg-muted/50 p-1.5">
                          <div className="font-semibold">{slot}</div>
                          <div className="tabular-nums text-muted-foreground">
                            {count}/{limit}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {(userTeam?.picks.length ?? 0) === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      Your drafted players will appear here.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {userTeam?.picks.map((pick) => (
                        <li key={pick.pickNumber} className="flex items-center justify-between py-2">
                          <div>
                            <span className="mr-1.5 text-xs text-muted-foreground">
                              R{pick.round}
                            </span>
                            <span className="font-medium">{pick.player.name}</span>
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              {pick.player.club}
                            </span>
                          </div>
                          <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold">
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
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      Click <Plus className="inline size-3.5" aria-hidden="true" /> Queue on any
                      player to line up your next pick or guide auto-pick.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {queuedPlayers.map((player, index) => (
                        <li key={player.id} className="flex items-center justify-between py-2">
                          <div>
                            <span className="mr-1.5 text-xs text-muted-foreground">
                              {index + 1}.
                            </span>
                            <span className="font-medium">{player.name}</span>
                            <span className="ml-1.5 text-xs text-muted-foreground">
                              {player.position}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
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
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      No picks made yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-xs">
                      {[...draftState.picks].reverse().map((pick) => {
                        const team = draftState.teams.find((t) => t.id === pick.teamId);
                        return (
                          <li
                            key={pick.pickNumber}
                            className={`flex items-center justify-between py-2 ${
                              team?.isUser ? 'font-semibold' : ''
                            }`}
                          >
                            <div>
                              <span className="mr-1.5 text-muted-foreground">
                                #{pick.pickNumber}
                              </span>
                              <span>{team?.name}</span>
                              <span className="mx-1 text-muted-foreground">→</span>
                              <span>{pick.player.name}</span>
                            </div>
                            <span className="rounded bg-muted px-1.5 py-0.5 font-semibold">
                              {pick.player.position}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {railTab === 'BOARD' && (
                <div className="flex flex-col gap-3">
                  {draftState.teams.map((team) => (
                    <div
                      key={team.id}
                      className={`rounded-xl border p-3 text-xs ${
                        team.isUser ? 'border-foreground bg-muted/50' : 'border-border'
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>
                          #{team.slot} {team.name}
                        </span>
                        <span className="text-muted-foreground">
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
                              className="rounded border border-border bg-card px-1.5 py-0.5"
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
    </div>
  );
}
