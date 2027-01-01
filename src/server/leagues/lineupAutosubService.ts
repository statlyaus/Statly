import 'server-only';

import type { LeagueLineupAutosub } from '@prisma/client';

import { prisma } from '@/lib/prisma';

import {
  AUTOSUB_ACTIVE_SLOT_ORDER,
  resolveAutosubs,
  type AutosubActiveAssignment,
} from './autosubService';
import type { LeagueLineupSlot } from './scoringTypes';

interface LineupPlayerAssignment {
  id: string;
  playerId: string;
  slot: LeagueLineupSlot;
  slotIndex: number;
  /** The player's listing; autosubs only bring on a candidate listed for the vacated slot. */
  player?: { position: string | null } | null;
}

const ACTIVE_SLOTS = new Set<LeagueLineupSlot>(AUTOSUB_ACTIVE_SLOT_ORDER);

/**
 * The lineup changed between the caller reading it and this write, usually because an overlapping
 * scoring run made the same autosubs. The write is rolled back, so the caller can stand down.
 */
export class AutosubStaleStateError extends Error {
  constructor() {
    super('Autosub assignments changed before they could be persisted.');
    this.name = 'AutosubStaleStateError';
  }
}

function assertSingleAutosubWrite(count: number): void {
  if (count !== 1) {
    throw new AutosubStaleStateError();
  }
}

/**
 * A scored round's lineup as the coach left it, with its autosubs put back. An autosub covers one
 * round, so a later round carries this forward, not the scored lineup. The newest goes back first,
 * because a later scoring run can use an interchange spot an earlier autosub already used.
 */
export function lineupBeforeAutosubs<
  TPlayer extends Pick<LineupPlayerAssignment, 'playerId' | 'slotIndex'> & { slot: string },
>(
  lineup:
    | {
        players: readonly TPlayer[];
        autosubs: readonly Pick<
          LeagueLineupAutosub,
          | 'outgoingPlayerId'
          | 'replacementPlayerId'
          | 'outgoingSlot'
          | 'outgoingSlotIndex'
          | 'interchangeSlotIndex'
          | 'resolvedAt'
        >[];
      }
    | null
    | undefined
): TPlayer[] {
  let players = [...(lineup?.players ?? [])];
  const newestFirst = [...(lineup?.autosubs ?? [])].sort(
    (left, right) => right.resolvedAt.getTime() - left.resolvedAt.getTime()
  );
  for (const autosub of newestFirst) {
    players = players.map((player) => {
      if (player.playerId === autosub.outgoingPlayerId) {
        return { ...player, slot: autosub.outgoingSlot, slotIndex: autosub.outgoingSlotIndex };
      }
      if (player.playerId === autosub.replacementPlayerId) {
        return { ...player, slot: 'INTERCHANGE', slotIndex: autosub.interchangeSlotIndex };
      }
      return player;
    });
  }
  return players;
}

export async function resolveAndPersistLineupAutosubs({
  leagueId,
  lineupId,
  players,
  nonPlayingReasonByPlayerId,
}: {
  leagueId: string;
  lineupId: string;
  players: readonly LineupPlayerAssignment[];
  nonPlayingReasonByPlayerId: ReadonlyMap<string, 'DID_NOT_PLAY' | 'CLUB_BYE'>;
}): Promise<LineupPlayerAssignment[]> {
  const activeAssignments = players.flatMap((player) =>
    ACTIVE_SLOTS.has(player.slot)
      ? [
          {
            playerId: player.playerId,
            slot: player.slot,
            slotIndex: player.slotIndex,
          } as AutosubActiveAssignment,
        ]
      : []
  );
  const interchangeAssignments = players.flatMap((player) =>
    player.slot === 'INTERCHANGE'
      ? [{ playerId: player.playerId, slot: 'INTERCHANGE' as const, slotIndex: player.slotIndex }]
      : []
  );
  const resolution = resolveAutosubs({
    activeAssignments,
    interchangeAssignments,
    confirmedDidNotPlayPlayerIds: [...nonPlayingReasonByPlayerId.keys()],
    positionByPlayerId: new Map(
      players.map((player) => [player.playerId, player.player?.position ?? null])
    ),
  });
  if (!resolution.decisions.length) return [...players];

  const playersById = new Map(players.map((player) => [player.playerId, player]));
  const temporaryIndex =
    Math.max(0, ...players.map((player) => player.slotIndex)) + resolution.decisions.length + 1;

  await prisma.$transaction(async (tx) => {
    const lineup = await tx.leagueLineup.findFirst({
      where: { id: lineupId, leagueId },
      select: { id: true },
    });
    if (!lineup) {
      throw new AutosubStaleStateError();
    }

    const assignmentIds = [
      ...new Set(
        resolution.decisions.flatMap((decision) => [
          playersById.get(decision.outgoingPlayerId)?.id,
          playersById.get(decision.replacementPlayerId)?.id,
        ])
      ),
    ].filter((id): id is string => Boolean(id));
    const persistedAssignments = await tx.leagueLineupPlayer.findMany({
      where: { id: { in: assignmentIds }, lineupId },
      select: {
        id: true,
        playerId: true,
        slot: true,
        slotIndex: true,
      },
    });
    const persistedAssignmentById = new Map(
      persistedAssignments.map((assignment) => [assignment.id, assignment])
    );

    for (const [decisionIndex, decision] of resolution.decisions.entries()) {
      const outgoing = playersById.get(decision.outgoingPlayerId);
      const replacement = playersById.get(decision.replacementPlayerId);
      if (!outgoing || !replacement) {
        throw new AutosubStaleStateError();
      }

      const persistedOutgoing = persistedAssignmentById.get(outgoing.id);
      const persistedReplacement = persistedAssignmentById.get(replacement.id);
      if (
        !persistedOutgoing ||
        persistedOutgoing.playerId !== decision.outgoingPlayerId ||
        persistedOutgoing.slot !== decision.originalSlot ||
        persistedOutgoing.slotIndex !== decision.originalSlotIndex ||
        !persistedReplacement ||
        persistedReplacement.playerId !== decision.replacementPlayerId ||
        persistedReplacement.slot !== 'INTERCHANGE' ||
        persistedReplacement.slotIndex !== decision.interchangeIndex
      ) {
        throw new AutosubStaleStateError();
      }

      const outgoingTemporaryMove = await tx.leagueLineupPlayer.updateMany({
        where: {
          id: outgoing.id,
          lineupId,
          playerId: decision.outgoingPlayerId,
          slot: decision.originalSlot,
          slotIndex: decision.originalSlotIndex,
        },
        data: { slot: 'INTERCHANGE', slotIndex: temporaryIndex + decisionIndex },
      });
      assertSingleAutosubWrite(outgoingTemporaryMove.count);

      const replacementMove = await tx.leagueLineupPlayer.updateMany({
        where: {
          id: replacement.id,
          lineupId,
          playerId: decision.replacementPlayerId,
          slot: 'INTERCHANGE',
          slotIndex: decision.interchangeIndex,
        },
        data: { slot: decision.originalSlot, slotIndex: decision.originalSlotIndex },
      });
      assertSingleAutosubWrite(replacementMove.count);

      const outgoingInterchangeMove = await tx.leagueLineupPlayer.updateMany({
        where: {
          id: outgoing.id,
          lineupId,
          playerId: decision.outgoingPlayerId,
          slot: 'INTERCHANGE',
          slotIndex: temporaryIndex + decisionIndex,
        },
        data: { slot: 'INTERCHANGE', slotIndex: decision.interchangeIndex },
      });
      assertSingleAutosubWrite(outgoingInterchangeMove.count);

      await tx.leagueLineupAutosub.create({
        data: {
          lineupId,
          outgoingPlayerId: decision.outgoingPlayerId,
          replacementPlayerId: decision.replacementPlayerId,
          outgoingSlot: decision.originalSlot,
          outgoingSlotIndex: decision.originalSlotIndex,
          interchangeSlotIndex: decision.interchangeIndex,
          reason: nonPlayingReasonByPlayerId.get(decision.outgoingPlayerId) ?? 'DID_NOT_PLAY',
        },
      });
    }

    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId,
        eventType: 'AUTOSUB_RESOLVED',
        payloadJson: { lineupId, decisions: resolution.decisions },
      },
    });
  });

  const slotByPlayerId = new Map<string, Pick<LineupPlayerAssignment, 'slot' | 'slotIndex'>>();
  for (const assignment of resolution.activeAssignments) {
    slotByPlayerId.set(assignment.playerId, {
      slot: assignment.slot,
      slotIndex: assignment.slotIndex,
    });
  }
  for (const assignment of resolution.interchangeAssignments) {
    slotByPlayerId.set(assignment.playerId, {
      slot: assignment.slot,
      slotIndex: assignment.slotIndex,
    });
  }

  return players.map((player) => {
    const resolvedSlot = slotByPlayerId.get(player.playerId);
    return resolvedSlot ? { ...player, ...resolvedSlot } : player;
  });
}
