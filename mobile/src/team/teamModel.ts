import {
  buildMyTeamSpots,
  canPlacePlayer,
  countLineupChanges,
  findAssignment,
  hasGameStarted,
  placePlayer,
  removeFromSpot,
  SLOT_GROUP_NAMES,
} from '@/components/league/myteam/myTeamLineup';
import {
  autoFillLineup,
  isPositionSlot,
  positionSuitsSlot,
  scorePlayersByStats,
  type AutoFillAssignment,
} from '@/lib/leagues/lineupAutoFill';
import { formatLeagueTime } from '@/lib/leagueTime';

import { ApiError } from '~/api/client';
import { errorMessage } from '~/ui/States';

import type {
  LineupAnswer,
  LineupPlayer,
  LineupRound,
  LineupSlot,
  PlayerStats,
  SquadPlayer,
} from './teamTypes';

export { countLineupChanges, findAssignment, placePlayer, removeFromSpot };

export type Assignment = AutoFillAssignment;

export interface Spot {
  id: string;
  slot: LineupSlot;
  slotIndex: number;
}

export const slotName = (slot: LineupSlot): string => SLOT_GROUP_NAMES[slot];
export const slotCode = (slot: LineupSlot): string => (slot === 'INTERCHANGE' ? 'INT' : slot);

export const spotsOf = (data: LineupAnswer): Spot[] =>
  buildMyTeamSpots(data.lineupSlots, data.interchangeSlots);

export function groupSpots(spots: readonly Spot[]): { slot: LineupSlot; spots: Spot[] }[] {
  const groups: { slot: LineupSlot; spots: Spot[] }[] = [];
  for (const spot of spots) {
    const group = groups.at(-1);
    if (group?.slot === spot.slot) group.spots.push(spot);
    else groups.push({ slot: spot.slot, spots: [spot] });
  }
  return groups;
}

export const isEditable = (data: LineupAnswer): boolean =>
  data.context?.lockState === 'OPEN' || data.context?.lockState === 'PUBLISHED_PENDING';

/** When this player's own game locked them, or null while they can still move. */
export function playerLockedAt(data: LineupAnswer, playerId: string, now: Date): string | null {
  const saved = data.players.find((player) => player.playerId === playerId);
  if (saved?.lockedAt) return saved.lockedAt;
  if (data.lockPolicy !== 'INDIVIDUAL_GAME_START') return null;
  const player = data.rosterPlayers.find((entry) => entry.playerId === playerId);
  return player && hasGameStarted(player, now) ? player.gameStartsAt : null;
}

/** The squad, and anyone who has left it but still holds a spot this round. */
export const playersById = (data: LineupAnswer): Map<string, SquadPlayer> =>
  new Map(
    [...data.departedPlayers, ...data.rosterPlayers].map((player) => [player.playerId, player])
  );

const sameSpot = (left: Pick<Spot, 'slot' | 'slotIndex'>, right: typeof left) =>
  left.slot === right.slot && left.slotIndex === right.slotIndex;

/**
 * Unsaved changes laid over what the server now holds. A player who has left the squad drops out, and
 * one who has locked since goes back to where the saved lineup has them, because the server refuses
 * anything else.
 */
export function settleDraft(
  draft: readonly Assignment[],
  data: LineupAnswer,
  now: Date
): Assignment[] {
  const squad = new Set(data.rosterPlayers.map((player) => player.playerId));
  const saved = data.players as readonly LineupPlayer[];
  const locked = (playerId: string) => playerLockedAt(data, playerId, now) !== null;
  const held = saved.filter((player) => locked(player.playerId));
  return [
    ...draft.filter(
      (entry) =>
        squad.has(entry.playerId) &&
        !locked(entry.playerId) &&
        !held.some((player) => sameSpot(player, entry))
    ),
    ...held.map(({ playerId, slot, slotIndex }) => ({ playerId, slot, slotIndex })),
  ];
}

function scoresOf(data: LineupAnswer): Map<string, number> {
  return data.playerStats
    ? scorePlayersByStats(data.playerStats.columns, data.playerStats.playersById)
    : new Map();
}

const unavailable = (player: SquadPlayer) => player.bye || player.injury?.blocksSelection === true;

/** The lineup with its empty spots filled from the fit players who are left. */
export function fillEmptySpots(
  assignments: readonly Assignment[],
  data: LineupAnswer,
  now: Date
): Assignment[] {
  const scores = scoresOf(data);
  return autoFillLineup({
    assignments,
    spots: spotsOf(data),
    players: data.rosterPlayers.map((player) => ({
      playerId: player.playerId,
      position: player.position,
      available: !unavailable(player) && !hasGameStarted(player, now),
      score: scores.get(player.playerId) ?? 0,
    })),
  });
}

/** Position spots that stay empty because nobody fit can play them. */
export function unfillableSlots(filled: readonly Assignment[], spots: readonly Spot[]): string[] {
  const empty = spots.filter((spot) => isPositionSlot(spot.slot) && !findAssignment(filled, spot));
  return [...new Set(empty.map((spot) => slotName(spot.slot)))];
}

export interface Candidate {
  player: SquadPlayer;
  /** Where the player is now, or null on the bench. */
  from: Spot | null;
}

/** Everyone who can be put in this spot now: the bench first, best season first, the unfit last. */
export function candidatesFor(
  spot: Spot,
  assignments: readonly Assignment[],
  data: LineupAnswer,
  now: Date
): Candidate[] {
  const byId = playersById(data);
  const positionOf = (playerId: string) => byId.get(playerId)?.position;
  const spots = spotsOf(data);
  const scores = scoresOf(data);
  const score = (player: SquadPlayer) => scores.get(player.playerId) ?? 0;
  return (
    data.rosterPlayers
      .filter(
        (player) =>
          findAssignment(assignments, spot)?.playerId !== player.playerId &&
          playerLockedAt(data, player.playerId, now) === null &&
          canPlacePlayer(assignments, player.playerId, spot, positionOf)
      )
      .map((player) => {
        const at = assignments.find((entry) => entry.playerId === player.playerId);
        return { player, from: spots.find((entry) => at && sameSpot(entry, at)) ?? null };
      })
      // One defender for another already in defence changes nothing.
      .filter(({ from }) => from?.slot !== spot.slot)
      .sort(
        (left, right) =>
          Number(left.from !== null) - Number(right.from !== null) ||
          Number(unavailable(left.player)) - Number(unavailable(right.player)) ||
          score(right.player) - score(left.player)
      )
  );
}

/** The spots a bench player can take now, empty ones first. */
export function spotsFor(
  player: SquadPlayer,
  assignments: readonly Assignment[],
  data: LineupAnswer,
  now: Date
): Spot[] {
  return spotsOf(data)
    .filter((spot) => {
      const occupant = findAssignment(assignments, spot);
      return (
        positionSuitsSlot(player.position, spot.slot) &&
        (!occupant || playerLockedAt(data, occupant.playerId, now) === null)
      );
    })
    .sort(
      (left, right) =>
        Number(Boolean(findAssignment(assignments, left))) -
        Number(Boolean(findAssignment(assignments, right)))
    );
}

export function gameLine(player: SquadPlayer, timeZone: string): string | null {
  if (player.bye) return 'Bye this round';
  const opponent = player.opponent
    ? `${player.isHome === false ? 'away to' : 'v'} ${player.opponent}`
    : null;
  const time = player.gameStartsAt ? formatLeagueTime(player.gameStartsAt, timeZone, 'day') : null;
  return [opponent, time].filter(Boolean).join(', ') || null;
}

const average = (value: number) => value.toFixed(1);

/** Season averages: abbreviated to read, spelled out to hear. */
export function averages(
  stats: PlayerStats | null,
  playerId: string
): { shown: string; spoken: string } | null {
  const line = stats?.playersById[playerId];
  if (!stats || !line?.gamesPlayed) return null;
  const known = stats.columns.flatMap((column) => {
    const value = line.values[column.key];
    return typeof value === 'number' ? [{ column, value: average(value) }] : [];
  });
  if (known.length === 0) return null;
  return {
    shown: known.map(({ column, value }) => `${column.shortLabel}\u00a0${value}`).join('  '),
    spoken: `Averages: ${known.map(({ column, value }) => `${column.label} ${value}`).join(', ')}`,
  };
}

export function roundStateWord(round: LineupRound, now: Date): string {
  if (round.lockState === 'NO_MATCHUP') return 'No matchup';
  if (round.status === 'FINAL') return 'Final';
  if (round.lockState === 'LOCKED') return 'Locked';
  if (round.lockState === 'PUBLISHED_PENDING') return 'Dates to come';
  return round.startsAt && new Date(round.startsAt) <= now ? 'Under way' : 'Open';
}

export interface LockLine {
  tone: 'deadline' | 'outage';
  message: string;
}

export function lockLine(data: LineupAnswer, timeZone: string, now: Date): LockLine {
  const { context } = data;
  const round = `Round ${data.requestedRound}`;
  const at = context?.lockAt ? formatLeagueTime(context.lockAt, timeZone) : null;
  if (data.setupRequired) {
    return {
      tone: 'outage',
      message:
        'Opponents, dates and lock times show once your commissioner publishes the competition. You can still set a lineup.',
    };
  }
  switch (context?.lockState) {
    case 'LOCKED':
      return { tone: 'outage', message: at ? `${round} locked ${at}.` : `${round} is locked.` };
    case 'NO_MATCHUP':
      return { tone: 'outage', message: `There is no matchup in ${round}, so nothing to set.` };
    case 'TIMING_UNAVAILABLE':
      return {
        tone: 'outage',
        message:
          'AFL match times are down, so Statly cannot tell who has started. Your lineup is safe, and you can change it once they are back.',
      };
    default:
      if (at) return { tone: 'deadline', message: `${round} locks ${at}.` };
      if (data.lockPolicy !== 'INDIVIDUAL_GAME_START') {
        return { tone: 'deadline', message: `The lock time for ${round} is not set yet.` };
      }
      return {
        tone: 'deadline',
        message: [
          context?.startsAt && new Date(context.startsAt) > now
            ? `${round} starts ${formatLeagueTime(context.startsAt, timeZone)}.`
            : null,
          'Each player locks when their own game starts.',
        ]
          .filter(Boolean)
          .join(' '),
      };
  }
}

/** What the team is when nothing is saved for the round. */
export function defaultLine(data: LineupAnswer): string | null {
  if (data.savedRound !== null || data.players.length === 0) return null;
  const source =
    data.defaultSource === 'CARRIED' && data.carriedFromRound !== null
      ? `This is your Round ${data.carriedFromRound} lineup with any gaps filled.`
      : 'This lineup was picked by position from your fit players.';
  return `${source} It plays if you change nothing.`;
}

/** The server's refusal, every line of it, with names where it wrote player ids. */
export function saveRefusal(error: unknown, squad: readonly SquadPlayer[]): string {
  const lines =
    error instanceof ApiError && error.details?.length ? error.details : [errorMessage(error)];
  return squad.reduce(
    (text, player) => text.replaceAll(`Player ${player.playerId} `, `${player.name} `),
    lines.join(' ')
  );
}
