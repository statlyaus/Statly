import type { Prisma } from '@prisma/client';

import { writeLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';

/** Social message event types for roster moves, in the league's Activity channel. */
export const ROSTER_MOVE_EVENT_TYPES = {
  added: 'FREE_AGENT_ADDED',
  dropped: 'PLAYER_DROPPED',
  traded: 'TRADE_COMPLETED',
} as const;

/**
 * These posts are written in the transaction that moves the players, so a move and its post commit
 * together or not at all, and a retried request that moves nobody posts nothing. They say only what
 * every roster already shows: who moved where. Offers, vetoes, notes and bids stay private.
 */
interface MovePost {
  leagueId: string;
  seasonId: string;
}

/** A free-agent add, naming the player dropped in the same move when there is one. */
export async function writeFreeAgentAdd(
  tx: Prisma.TransactionClient,
  input: MovePost & {
    memberId: string;
    rosterPlayerId: string;
    playerId: string;
    dropPlayerId?: string;
  }
): Promise<void> {
  const { leagueId, seasonId, memberId, playerId, dropPlayerId } = input;
  const names = await loadNames(tx, [memberId], [playerId, dropPlayerId]);
  await writeLeagueSystemMessage(tx, {
    leagueId,
    seasonId,
    eventType: ROSTER_MOVE_EVENT_TYPES.added,
    relatedEntityId: input.rosterPlayerId,
    content: `${names.team(memberId)} added ${names.player(playerId)} from free agency${
      dropPlayerId ? `, dropping ${names.player(dropPlayerId)}` : ''
    }.`,
    context: { memberId, playerId, ...(dropPlayerId ? { dropPlayerId } : {}) },
  });
}

/** A plain drop. An add that drops a player posts once, through `writeFreeAgentAdd`. */
export async function writeRosterDrop(
  tx: Prisma.TransactionClient,
  input: MovePost & { memberId: string; playerId: string; actionId: string }
): Promise<void> {
  const { leagueId, seasonId, memberId, playerId } = input;
  const names = await loadNames(tx, [memberId], [playerId]);
  await writeLeagueSystemMessage(tx, {
    leagueId,
    seasonId,
    eventType: ROSTER_MOVE_EVENT_TYPES.dropped,
    relatedEntityId: input.actionId,
    content: `${names.team(memberId)} dropped ${names.player(playerId)}.`,
    context: { memberId, playerId },
  });
}

/** A trade that has moved its players. An offer, or a trade still in review, is never posted. */
export async function writeCompletedTrade(
  tx: Prisma.TransactionClient,
  input: MovePost & {
    threadId: string;
    memberOneId: string;
    memberTwoId: string;
    /** The players leaving each team. */
    fromMemberOne: readonly string[];
    fromMemberTwo: readonly string[];
  }
): Promise<void> {
  const { leagueId, seasonId, threadId, memberOneId, memberTwoId } = input;
  const names = await loadNames(
    tx,
    [memberOneId, memberTwoId],
    [...input.fromMemberOne, ...input.fromMemberTwo]
  );
  const list = (playerIds: readonly string[]) =>
    new Intl.ListFormat('en-AU').format(playerIds.map(names.player));
  await writeLeagueSystemMessage(tx, {
    leagueId,
    seasonId,
    eventType: ROSTER_MOVE_EVENT_TYPES.traded,
    relatedEntityId: threadId,
    content: `${names.team(memberOneId)} traded ${list(input.fromMemberOne)} to ${names.team(
      memberTwoId
    )} for ${list(input.fromMemberTwo)}.`,
    context: { tradeId: threadId, memberOneId, memberTwoId },
  });
}

async function loadNames(
  tx: Prisma.TransactionClient,
  memberIds: string[],
  playerIds: Array<string | undefined>
) {
  const ids = playerIds.filter((id): id is string => Boolean(id));
  // One at a time: the queries share the transaction's connection.
  const members = await tx.leagueMember.findMany({
    where: { id: { in: memberIds } },
    select: { id: true, teamName: true },
  });
  const players = await tx.player.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  const teamNames = new Map(members.map((member) => [member.id, member.teamName]));
  const playerNames = new Map(players.map((player) => [player.id, player.name]));
  return {
    team: (id: string) => teamNames.get(id) ?? 'A team',
    player: (id: string) => playerNames.get(id) ?? 'a player',
  };
}
