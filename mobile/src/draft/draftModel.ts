import { getDraftPickCoordinate, type DraftOrderType } from '@/lib/draftOrder';
import {
  formatHourLabel,
  isTimeInQuietHours,
  type OvernightPauseWindow,
} from '@/lib/draftQuietHours';
import { resolvePickOwnerMemberId, type DraftPickOwnershipEntry } from '@/lib/draftPickOwnership';
import { POSITION_LIMIT_KEYS, type DraftPositionLimits } from '@/lib/draftSettings';
import { autoFillLineup, positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';
import type { DraftReadinessBlocker } from '@/types/draftReadiness';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import { ApiError } from '~/api/client';
import { plural } from '~/lib/words';

import type {
  DraftBoardPick,
  DraftClock,
  DraftedPlayer,
  DraftEvent,
  DraftPlayersAnswer,
  DraftPoolPlayer,
  DraftStatus,
} from './draftTypes';

export interface DraftTeam {
  slot: number;
  memberId: string;
  userId: string;
  name: string;
}

/** What changes rarely: who drafts, in what order, under which rules. */
export interface DraftRoom {
  id: string;
  leagueId: string;
  leagueName: string;
  draftType: DraftOrderType;
  pickSeconds: number;
  status: DraftStatus;
  totalPicks: number;
  teams: DraftTeam[];
  pickOwnerships: DraftPickOwnershipEntry[];
  managerUserIds: string[];
  blockers: DraftReadinessBlocker[];
  startAt: string | null;
  timeZone: string;
  /** The hours a slow draft's clock stands still, in the league's time zone. */
  overnightPause: OvernightPauseWindow | null;
  limits: DraftPositionLimits;
  memberCount: number;
  maxTeams: number;
}

/** What changes with every pick, as saved at `sequence`. */
export interface DraftBoard {
  sequence: number;
  status: DraftStatus;
  currentPick: number;
  clock: DraftClock;
  /** How far this phone's clock is ahead of the server's, in ms. */
  clockOffset: number;
  picks: DraftBoardPick[];
}

/**
 * Applies one numbered event to the board. A repeat changes nothing. `null` means the board cannot
 * be brought up to date from this event and has to be loaded again.
 */
export function applyDraftEvent(
  board: DraftBoard,
  event: DraftEvent,
  receivedAt: number
): DraftBoard | null {
  if (event.sequence <= board.sequence) return board;
  if (event.sequence > board.sequence + 1) return null;

  switch (event.event) {
    case 'draft:pick-made':
    case 'draft:auto-pick': {
      const { id, overall, round, slot, auto, player, member, ...turn } = event.data.event;
      const clock = toClock(turn);
      if (!clock) return null;
      return {
        sequence: event.sequence,
        status: turn.status,
        currentPick: turn.currentPick,
        clock,
        clockOffset: bestOffset(board, turn.serverNow, receivedAt),
        picks: [
          ...board.picks.filter((pick) => pick.overall !== overall),
          { id, overall, round, slot, auto, player, member },
        ],
      };
    }
    case 'draft:started':
    case 'draft:paused':
    case 'draft:resumed':
    case 'draft:clock-repaired': {
      const change = event.data.event;
      // The event says how many kept players filled picks, not which, so the board is loaded again.
      if (change.keeperPicksCount) return null;
      const clock = toClock(change);
      if (!clock) return null;
      return {
        ...board,
        sequence: event.sequence,
        status: change.status,
        clock,
        clockOffset: bestOffset(board, change.serverNow, receivedAt),
      };
    }
    default:
      return null;
  }
}

function toClock(change: {
  status: DraftStatus;
  schedulingVersion: number;
  durationSeconds: number;
  serverNow: string;
  pickStartedAt: string | null;
  pickDeadlineAt: string | null;
  pausedRemainingSeconds?: number | null;
}): DraftClock | null {
  const base = {
    revision: change.schedulingVersion,
    durationSeconds: change.durationSeconds,
    serverNow: change.serverNow,
  };
  if (change.status === 'LIVE') {
    if (!change.pickStartedAt || !change.pickDeadlineAt) return null;
    return {
      ...base,
      status: 'LIVE',
      startedAt: change.pickStartedAt,
      deadlineAt: change.pickDeadlineAt,
    };
  }
  if (change.status === 'PAUSED') {
    const remainingSeconds = change.pausedRemainingSeconds;
    return remainingSeconds == null ? null : { ...base, status: 'PAUSED', remainingSeconds };
  }
  return { ...base, status: change.status };
}

/** An event can arrive late, which only ever makes the offset look larger than it is. */
function bestOffset(board: DraftBoard, serverNow: string, receivedAt: number): number {
  return Math.min(board.clockOffset, receivedAt - Date.parse(serverNow));
}

/** As on the site: how long the server gets to make an expired pick before the room calls it late. */
const OVERDUE_GRACE_SECONDS = 15;

export type ClockPhase = 'running' | 'paused' | 'finalising' | 'overdue' | 'stopped';

/** Whole seconds on the clock, below zero once it has run out. */
export function secondsLeft(clock: DraftClock, clockOffset: number, now: number): number {
  if (clock.status === 'PAUSED') return clock.remainingSeconds;
  if (clock.status !== 'LIVE') return 0;
  const left = Math.ceil((Date.parse(clock.deadlineAt) - (now - clockOffset)) / 1000);
  return Math.min(clock.durationSeconds, left);
}

export function clockPhase(clock: DraftClock, left: number): ClockPhase {
  if (clock.status === 'PAUSED') return 'paused';
  if (clock.status !== 'LIVE') return 'stopped';
  if (left > 0) return 'running';
  return left <= -OVERDUE_GRACE_SECONDS ? 'overdue' : 'finalising';
}

/** Counts down in minutes and seconds, or in hours and minutes for a slow draft, as on the site. */
export function clockText(seconds: number): string {
  if (seconds >= 3_600) {
    return `${Math.floor(seconds / 3_600)}h ${Math.floor((seconds % 3_600) / 60)}m`;
  }
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function spokenClock(seconds: number): string {
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  // Seconds are noise beside hours.
  const rest = hours ? 0 : seconds % 60;
  return [
    hours ? plural(hours, 'hour', 'hours') : null,
    minutes ? plural(minutes, 'minute', 'minutes') : null,
    rest || (!hours && !minutes) ? plural(rest, 'second', 'seconds') : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Why a slow draft's clock allows more time than usual tonight, or null outside those hours. */
export function overnightLine(room: DraftRoom, now: number): string | null {
  const pause = room.overnightPause;
  if (!pause || !isTimeInQuietHours(new Date(now), room.timeZone, pause)) return null;
  return `Overnight pause. The pick clock starts again at ${formatHourLabel(pause.endHour)}`;
}

/** What to say as the clock passes 30, 10 and 0 seconds, or null between them. */
export function clockMilestone(previous: number, current: number): string | null {
  const passed = [0, 10, 30].find((at) => previous > at && current <= at);
  if (passed === undefined) return null;
  return passed === 0 ? 'Time is up.' : `${passed} seconds left.`;
}

export function teamForPick(room: DraftRoom, overall: number): DraftTeam | null {
  if (!room.teams.length || overall < 1 || overall > room.totalPicks) return null;
  const { round, slot } = getDraftPickCoordinate(room.draftType, overall, room.teams.length);
  const owner = resolvePickOwnerMemberId(
    round,
    slot,
    new Map(room.teams.map((team) => [team.slot, team.memberId])),
    room.pickOwnerships
  );
  return room.teams.find((team) => team.memberId === owner) ?? null;
}

export function myTeam(room: DraftRoom, userId: string): DraftTeam | null {
  return room.teams.find((team) => team.userId === userId) ?? null;
}

/** The picks still to be made, from the current one on. Kept players fill later picks at the start. */
export function openPicks(
  room: DraftRoom,
  { currentPick, picks }: Pick<DraftBoard, 'currentPick' | 'picks'>
): number[] {
  const filled = new Set(picks.map((pick) => pick.overall));
  return Array.from(
    { length: Math.max(0, room.totalPicks - currentPick + 1) },
    (_, index) => currentPick + index
  ).filter((overall) => !filled.has(overall));
}

/** Your next pick from the current one on, or null when you have none left. */
export function nextPickFor(
  room: DraftRoom,
  team: DraftTeam,
  board: Pick<DraftBoard, 'currentPick' | 'picks'>
): number | null {
  return (
    openPicks(room, board).find(
      (overall) => teamForPick(room, overall)?.memberId === team.memberId
    ) ?? null
  );
}

export function waitLine(currentPick: number, nextPick: number | null): string {
  if (nextPick === null) return 'Your team is full';
  if (nextPick === currentPick) return 'Your pick';
  if (nextPick === currentPick + 1) return `You are next, at pick ${nextPick}`;
  return `${nextPick - currentPick} picks until yours, at pick ${nextPick}`;
}

export type PlayerSort = 'rating' | 'name' | FantasyCategoryKey;

export function visiblePlayers(
  pool: DraftPlayersAnswer,
  view: { taken: ReadonlySet<string>; search: string; position: string | null; sort: PlayerSort }
): DraftPoolPlayer[] {
  const words = view.search.trim().toLowerCase();
  const { sort } = view;
  const low =
    sort in pool.categoryDirections
      ? pool.categoryDirections[sort as FantasyCategoryKey] === 'LOW_WINS'
      : false;
  return pool.players
    .filter(
      (player) =>
        !view.taken.has(player.id) &&
        (!view.position || positionSuitsSlot(player.position, view.position as 'DEF')) &&
        (!words || `${player.name} ${player.club}`.toLowerCase().includes(words))
    )
    .sort((a, b) => {
      const [left, right] = [sortValue(a, sort), sortValue(b, sort)];
      // A player with no value for the stat goes last whichever way it is scored.
      if (left === null || right === null) {
        if (left !== right) return left === null ? 1 : -1;
      } else if (left !== right) {
        return low ? left - right : right - left;
      }
      return a.name.localeCompare(b.name);
    });
}

/** The number a player is sorted by, or null for none. */
export function sortValue(player: DraftPoolPlayer, sort: PlayerSort): number | null {
  if (sort === 'name') return null;
  // Without a game that season there is no rating, only a zero.
  if (sort === 'rating') return player.gamesPlayed ? player.statlyZScore : null;
  return player.stats?.[sort] ?? null;
}

export interface PositionGroup {
  position: (typeof POSITION_LIMIT_KEYS)[number];
  limit: number;
  players: DraftedPlayer[];
}

/** Your drafted players in the spots they fill, positions first and the bench after. */
export function rosterGroups(
  players: readonly DraftedPlayer[],
  limits: DraftPositionLimits
): PositionGroup[] {
  const spots = POSITION_LIMIT_KEYS.flatMap((key) =>
    Array.from({ length: limits[key] }, (_, slotIndex) => ({
      // The shared fill treats UTIL as open to anyone, which is what a draft bench is.
      slot: key === 'BENCH' ? ('UTIL' as const) : key,
      slotIndex,
    }))
  );
  const placed = autoFillLineup({
    assignments: [],
    spots,
    players: players.map((player, index) => ({
      playerId: player.id,
      position: player.position,
      available: true,
      score: -index,
    })),
  });
  const slotOf = new Map(placed.map((entry) => [entry.playerId, entry.slot]));
  return POSITION_LIMIT_KEYS.map((position) => ({
    position,
    limit: limits[position],
    players: players.filter((player) => {
      const slot = slotOf.get(player.id) ?? 'UTIL';
      return position === 'BENCH' ? slot === 'UTIL' : slot === position;
    }),
  }));
}

export const POSITION_NAMES: Record<PositionGroup['position'], string> = {
  DEF: 'Defenders',
  MID: 'Midfielders',
  RUC: 'Rucks',
  FWD: 'Forwards',
  BENCH: 'Bench',
};

export function neededLine(groups: readonly PositionGroup[]): string {
  const needed = groups
    .filter((group) => group.players.length < group.limit)
    .map(
      (group) =>
        `${group.limit - group.players.length} ${group.position === 'BENCH' ? 'bench' : group.position}`
    );
  return needed.length ? `Still to fill: ${needed.join(', ')}` : 'Every spot is filled';
}

export function picksByRound(
  picks: readonly DraftBoardPick[],
  newestFirst: boolean
): { title: string; data: DraftBoardPick[] }[] {
  const rounds = new Map<number, DraftBoardPick[]>();
  const ordered = [...picks].sort((a, b) =>
    newestFirst ? b.overall - a.overall : a.overall - b.overall
  );
  for (const pick of ordered) {
    const round = rounds.get(pick.round);
    if (round) round.push(pick);
    else rounds.set(pick.round, [pick]);
  }
  return [...rounds].map(([round, data]) => ({ title: `Round ${round}`, data }));
}

export function moveInQueue<T>(queue: readonly T[], from: number, by: -1 | 1): T[] {
  const next = [...queue];
  const to = from + by;
  if (to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** What to tell a coach whose pick was refused or never answered. */
export function pickFailure(playerName: string, error: unknown): string {
  if (!(error instanceof ApiError) || error.offline || error.status >= 500) {
    return `Statly did not confirm ${playerName}. The board shows every saved pick. If it is still your turn, draft again.`;
  }
  const reason = /[.!?]$/.test(error.message) ? error.message : `${error.message}.`;
  return `${playerName} was not drafted. ${reason}`;
}
