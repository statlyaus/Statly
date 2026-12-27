import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { requireActiveSeasonId } from '@/server/leagues/activeSeason';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { findBiteFreeze } from '@/server/leagues/bitePending';
import { INTERACTIVE_LEAGUE_LOCK, lockLeagueRowOrBusy } from '@/server/leagues/leagueRowLock';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import {
  hasMoveTimingExpired,
  MOVE_TIMING_EXPIRED_MESSAGE,
} from '@/server/leagues/moveTimingGuard';
import { assertRosterPlayersMovable, swapRosterPlayers } from '@/server/leagues/rosterSwap';
import { writeLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';
import { getTransactionWindow } from '@/server/leagues/transactionWindow';
import { containsObjectionableWord } from '@/server/moderation/objectionableWords';
import {
  evaluateRosterExchangeCapacity,
  getLeagueRosterCapacity,
} from '@/server/rosters/rosterCapacity';
import { dropRosterPlayerInTransaction } from '@/server/rosters/rosterDrop';

/** `acquiredBy` of a player a commissioner put on a team. */
const CORRECTION_ACQUIRED_BY = 'COMMISSIONER';

export type RosterCorrectionErrorCode =
  | 'FORBIDDEN'
  | 'OWN_TEAM'
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'CLOSED'
  | 'ROSTER_CHANGED'
  | 'ROSTER_FULL'
  | 'BITE_HELD'
  | 'PLAYER_LOCKED';

export class RosterCorrectionError extends Error {
  constructor(
    readonly code: RosterCorrectionErrorCode,
    message: string,
    readonly status: 400 | 403 | 404 | 409
  ) {
    super(message);
    this.name = 'RosterCorrectionError';
  }
}

async function requireCommissioner(leagueId: string, userId: string): Promise<string> {
  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.canManage || !access.memberId) {
    throw new RosterCorrectionError('FORBIDDEN', 'Only a commissioner can fix a roster.', 403);
  }
  return access.memberId;
}

export interface RosterCorrectionOptions {
  /** Every team but the commissioner's own, which another commissioner has to fix. */
  teams: Array<{ memberId: string; teamName: string; count: number }>;
  capacity: number;
  /** Set while rosters cannot be fixed: the draft is not done, or the season is over. */
  closedReason?: string;
}

/** What a commissioner chooses from: the teams a player can go to and the room each has. */
export async function loadRosterCorrectionOptions(
  leagueId: string,
  userId: string
): Promise<RosterCorrectionOptions> {
  const actorMemberId = await requireCommissioner(leagueId, userId);
  const [league, window] = await Promise.all([
    prisma.league.findUniqueOrThrow({
      where: { id: leagueId },
      select: {
        settings: { select: { rosterSize: true, benchSize: true } },
        members: {
          orderBy: { teamName: 'asc' },
          select: {
            id: true,
            teamName: true,
            isActive: true,
            status: true,
            _count: { select: { rosterPlayers: true } },
          },
        },
      },
    }),
    getTransactionWindow(leagueId),
  ]);
  return {
    teams: league.members
      .filter((member) => isActivePrismaMembership(member) && member.id !== actorMemberId)
      .map((member) => ({
        memberId: member.id,
        teamName: member.teamName,
        count: member._count.rosterPlayers,
      })),
    capacity: getLeagueRosterCapacity(league.settings),
    ...(window.open ? {} : { closedReason: window.reason }),
  };
}

export interface RosterCorrectionInput {
  leagueId: string;
  userId: string;
  playerId: string;
  /** Every id a roster row may hold this player under. */
  playerAliasIds: readonly string[];
  /** The team the commissioner saw the player on, or null for the player pool. */
  fromMemberId: string | null;
  /** The team he goes to, or null for the player pool. */
  toMemberId: string | null;
  reason: string;
  now?: Date;
}

/**
 * A commissioner puts right a mistake in the rosters: one player goes to a team, off a team or from
 * one team to another, with a reason the league sees. It follows the rules of any other move (game
 * locks, roster size, the season window, bites waiting), except that a waiver hold or claim does not
 * stop it, so a player dropped by mistake can go straight back. A commissioner cannot fix a roster
 * when their own team gains or loses the player.
 */
export async function correctRoster(input: RosterCorrectionInput): Promise<void> {
  const { leagueId, playerId, fromMemberId, toMemberId } = input;
  const reason = input.reason.trim();
  if (!reason || reason.length > 500) {
    throw new RosterCorrectionError('INVALID_INPUT', 'Give a reason, up to 500 characters.', 400);
  }
  if (containsObjectionableWord(reason)) {
    throw new RosterCorrectionError(
      'INVALID_INPUT',
      'The reason has a word Statly does not allow.',
      400
    );
  }
  if (fromMemberId === toMemberId) {
    throw new RosterCorrectionError('INVALID_INPUT', 'Choose where the player goes.', 400);
  }

  await requireCommissioner(leagueId, input.userId);
  const now = input.now ?? new Date();
  // The id the commissioner picked comes first: two players in one identity group are still two.
  const rowIds = [...new Set([...input.playerAliasIds, playerId])];
  const timing = await assertRosterPlayersMovable({ leagueId, playerIds: rowIds, now });

  await prisma.$transaction(async (tx) => {
    await lockLeagueRowOrBusy(tx, leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
    const { league, actor, from, to } = await readTeams(tx, input);

    const window = await getTransactionWindow(leagueId, tx, { now });
    if (!window.open) throw new RosterCorrectionError('CLOSED', window.reason, 409);
    for (const team of [from, to]) {
      if (team && (await findBiteFreeze(tx, leagueId, team.id, now))) {
        throw new RosterCorrectionError(
          'BITE_HELD',
          `${team.teamName} has a Bloodsucker bite or result waiting. Fix the roster once it is done.`,
          409
        );
      }
    }

    const player = await tx.player.findUnique({ where: { id: playerId }, select: { name: true } });
    if (!player) throw new RosterCorrectionError('NOT_FOUND', 'Player not found.', 404);
    const rows = await tx.leagueRosterPlayer.findMany({
      where: { leagueId, playerId: { in: rowIds } },
      select: { memberId: true, playerId: true },
    });
    const rowPlayerId = from
      ? rowIds.find((id) => rows.some((row) => row.memberId === from.id && row.playerId === id))
      : undefined;
    if (from ? !rowPlayerId : rows.length > 0) {
      throw new RosterCorrectionError(
        'ROSTER_CHANGED',
        `${player.name} has changed teams since you looked. Search for the player again.`,
        409
      );
    }

    if (to) {
      const capacity = evaluateRosterExchangeCapacity({
        currentCount: await tx.leagueRosterPlayer.count({ where: { leagueId, memberId: to.id } }),
        outgoingCount: 0,
        incomingCount: 1,
        capacity: getLeagueRosterCapacity(league.settings),
      });
      if (!capacity.isAllowed) {
        throw new RosterCorrectionError(
          'ROSTER_FULL',
          `${to.teamName} is full (${capacity.currentCount} of ${capacity.capacity}). Take a player off that team first.`,
          409
        );
      }
    }

    const seasonId = await requireActiveSeasonId(tx, leagueId);
    if (from && rowPlayerId && to) {
      await swapRosterPlayers(tx, {
        leagueId,
        seasonId,
        fromMemberId: from.id,
        toMemberId: to.id,
        fromPlayerIds: [rowPlayerId],
        toPlayerIds: [],
        acquiredBy: CORRECTION_ACQUIRED_BY,
        invalidationReason: 'ROSTER_CHANGED',
        earlierRounds: timing.earlierRounds,
        now,
      });
    } else if (from && rowPlayerId) {
      await dropRosterPlayerInTransaction(tx, {
        leagueId,
        memberId: from.id,
        playerId,
        rowPlayerId,
        details: { commissionerCorrection: true },
        earlierRounds: timing.earlierRounds,
        now,
      });
    } else if (to) {
      await tx.leagueRosterPlayer.create({
        data: {
          leagueId,
          memberId: to.id,
          playerId,
          acquiredBy: CORRECTION_ACQUIRED_BY,
          acquiredAt: now,
        },
      });
    }
    if (hasMoveTimingExpired(timing)) {
      throw new RosterCorrectionError('PLAYER_LOCKED', MOVE_TIMING_EXPIRED_MESSAGE, 409);
    }

    const audit = await tx.leagueCompetitionAudit.create({
      data: {
        leagueId,
        actorMemberId: actor.id,
        eventType: 'ROSTER_CORRECTED',
        payloadJson: {
          seasonId,
          playerId,
          fromMemberId,
          toMemberId,
          reason,
          at: now.toISOString(),
        },
      },
      select: { id: true },
    });
    const move = to
      ? `${player.name} from ${from?.teamName ?? 'the player pool'} to ${to.teamName}`
      : `${player.name} from ${from?.teamName} to waivers`;
    await writeLeagueSystemMessage(tx, {
      leagueId,
      seasonId,
      eventType: 'ROSTER_CORRECTED',
      relatedEntityId: audit.id,
      content: `Commissioner ${actor.teamName} moved ${move}. Reason: ${reason}`,
    });
  }, INTERACTIVE_LEAGUE_LOCK.transaction);
}

/** The league, the commissioner and both teams, read again under the League row lock. */
async function readTeams(tx: Prisma.TransactionClient, input: RosterCorrectionInput) {
  const league = await tx.league.findUniqueOrThrow({
    where: { id: input.leagueId },
    select: {
      ownerId: true,
      settings: { select: { rosterSize: true, benchSize: true } },
      members: {
        select: {
          id: true,
          userId: true,
          teamName: true,
          isActive: true,
          status: true,
          isCoCommissioner: true,
        },
      },
    },
  });
  const active = league.members.filter(isActivePrismaMembership);
  const actor = active.find(({ userId }) => userId === input.userId);
  if (!actor || !(league.ownerId === input.userId || actor.isCoCommissioner)) {
    throw new RosterCorrectionError('FORBIDDEN', 'Only a commissioner can fix a roster.', 403);
  }
  const team = (memberId: string | null) => {
    if (!memberId) return null;
    const found = active.find(({ id }) => id === memberId);
    if (!found) {
      throw new RosterCorrectionError('NOT_FOUND', 'That team is not in this league.', 404);
    }
    if (found.id === actor.id) {
      throw new RosterCorrectionError(
        'OWN_TEAM',
        'You cannot change your own team this way. Another commissioner has to fix it.',
        403
      );
    }
    return found;
  };
  return { league, actor, from: team(input.fromMemberId), to: team(input.toMemberId) };
}
