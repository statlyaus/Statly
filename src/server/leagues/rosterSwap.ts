import 'server-only';

import type { Prisma } from '@prisma/client';

import {
  describeLockedPlayers,
  findPlayersLockedForMove,
  removePlayersFromOpenLineups,
  type EarlierRoundGames,
  type MoveTiming,
} from '@/server/leagues/playerMoveLock';
import { invalidatePendingTradesForPlayers } from '@/server/leagues/pendingTradeInvalidation';

export { invalidatePendingTradesForPlayers };

/**
 * One atomic exchange of players between two members of a league: a completed trade, or a
 * Bloodsucker bite. The caller owns the transaction and decides what the swap means; this module
 * owns the roster rows, the lineup cleanup and the pending trades the swap breaks.
 */

type Transaction = Prisma.TransactionClient;

export type RosterSwapErrorCode = 'ROSTER_CHANGED' | 'PLAYER_LOCKED' | 'TIMING_UNAVAILABLE';

export class RosterSwapError extends Error {
  constructor(
    public readonly code: RosterSwapErrorCode,
    message: string,
    public readonly status: 409 | 503
  ) {
    super(message);
    this.name = 'RosterSwapError';
  }
}

/**
 * Refuses a swap that includes a player whose AFL game has started this round. Run it before the
 * swap transaction: match timing is read outside the database, so the transaction never waits on it.
 * Returns the `earlierRounds` the swap needs, and the `validUntil` to check once it holds the lock.
 */
export async function assertRosterPlayersMovable(input: {
  leagueId: string;
  playerIds: readonly string[];
  now: Date;
  nowTakenAt?: number;
}): Promise<MoveTiming> {
  const lock = await findPlayersLockedForMove(input);
  if (!lock.ok) throw new RosterSwapError('TIMING_UNAVAILABLE', lock.error, 503);
  if (lock.lockedPlayers.length > 0) {
    throw new RosterSwapError('PLAYER_LOCKED', describeLockedPlayers(lock.lockedPlayers), 409);
  }
  return { earlierRounds: lock.earlierRounds, validUntil: lock.validUntil };
}

export interface RosterSwapInput {
  leagueId: string;
  seasonId: string;
  fromMemberId: string;
  toMemberId: string;
  /** Players leaving `fromMemberId` for `toMemberId`. */
  fromPlayerIds: readonly string[];
  /** Players leaving `toMemberId` for `fromMemberId`. */
  toPlayerIds: readonly string[];
  /** Stored on each moved roster row, e.g. `TRADE`. */
  acquiredBy: string;
  /** Reason code recorded on every pending trade the swap invalidates. */
  invalidationReason: string;
  /** A trade thread that is itself completing, so it is not invalidated. */
  excludeThreadId?: string;
  /** Read before the transaction, with the same `now`: `assertRosterPlayersMovable` returns it. */
  earlierRounds: readonly EarlierRoundGames[];
  now: Date;
}

/**
 * Moves the players inside the caller's transaction. Each move is filtered by the current owner, so
 * a player who changed teams since the caller read the rosters fails the whole swap with
 * `ROSTER_CHANGED` and the caller's transaction rolls back.
 */
export async function swapRosterPlayers(tx: Transaction, input: RosterSwapInput): Promise<void> {
  const { leagueId, fromMemberId, toMemberId, earlierRounds, now } = input;
  const fromMoved = await tx.leagueRosterPlayer.updateMany({
    where: { leagueId, memberId: fromMemberId, playerId: { in: [...input.fromPlayerIds] } },
    data: { memberId: toMemberId, acquiredBy: input.acquiredBy, acquiredAt: now },
  });
  const toMoved = await tx.leagueRosterPlayer.updateMany({
    where: { leagueId, memberId: toMemberId, playerId: { in: [...input.toPlayerIds] } },
    data: { memberId: fromMemberId, acquiredBy: input.acquiredBy, acquiredAt: now },
  });
  if (
    fromMoved.count !== input.fromPlayerIds.length ||
    toMoved.count !== input.toPlayerIds.length
  ) {
    throw new RosterSwapError('ROSTER_CHANGED', 'A swapped player changed teams.', 409);
  }

  await removePlayersFromOpenLineups(tx, {
    leagueId,
    memberId: fromMemberId,
    playerIds: input.fromPlayerIds,
    earlierRounds,
    now,
  });
  await removePlayersFromOpenLineups(tx, {
    leagueId,
    memberId: toMemberId,
    playerIds: input.toPlayerIds,
    earlierRounds,
    now,
  });
  await invalidatePendingTradesForPlayers(tx, {
    leagueId,
    seasonId: input.seasonId,
    playerIds: [...input.fromPlayerIds, ...input.toPlayerIds],
    reasonCode: input.invalidationReason,
    excludeThreadId: input.excludeThreadId,
    now,
  });
}
