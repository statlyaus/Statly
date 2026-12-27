import type { Prisma, PrismaClient } from '@prisma/client';

import { assertPlayerIdentitySourceFingerprint } from './playerIdentityConsolidationCli';
import {
  planPlayerIdentityConsolidation,
  type PlayerAliasMapping,
  type PlayerIdentityConsolidationPlan,
} from './playerIdentityConsolidationPlanner';

export class PlayerIdentityConsolidationBlockedError extends Error {
  constructor(readonly plan: PlayerIdentityConsolidationPlan) {
    super(`Player identity consolidation is blocked by ${plan.blockers.length} conflict(s)`);
    this.name = 'PlayerIdentityConsolidationBlockedError';
  }
}

export type PlayerIdentityConsolidationOptions = {
  expectedSourceFingerprint?: string;
  maxWaitMs?: number;
  timeoutMs?: number;
};

async function mergeWatchlists(
  tx: Prisma.TransactionClient,
  aliasId: string,
  canonicalPlayerId: string
) {
  const rows = await tx.draftWatchlist.findMany({ where: { playerId: aliasId } });
  for (const row of rows) {
    const existing = await tx.draftWatchlist.findUnique({
      where: {
        draftId_memberId_playerId: {
          draftId: row.draftId,
          memberId: row.memberId,
          playerId: canonicalPlayerId,
        },
      },
    });
    if (existing) {
      await tx.draftWatchlist.update({
        where: { id: existing.id },
        data: {
          priority: Math.min(existing.priority, row.priority),
          notes: existing.notes ?? row.notes,
        },
      });
      await tx.draftWatchlist.delete({ where: { id: row.id } });
    } else {
      await tx.draftWatchlist.update({
        where: { id: row.id },
        data: { playerId: canonicalPlayerId },
      });
    }
  }
}

async function mergePreDraftQueues(
  tx: Prisma.TransactionClient,
  aliasId: string,
  canonicalPlayerId: string
) {
  const rows = await tx.preDraftQueue.findMany({ where: { playerId: aliasId } });
  for (const row of rows) {
    const existing = await tx.preDraftQueue.findUnique({
      where: {
        draftId_memberId_playerId: {
          draftId: row.draftId,
          memberId: row.memberId,
          playerId: canonicalPlayerId,
        },
      },
    });
    if (existing) {
      await tx.preDraftQueue.update({
        where: { id: existing.id },
        data: { rank: Math.min(existing.rank, row.rank), notes: existing.notes ?? row.notes },
      });
      await tx.preDraftQueue.delete({ where: { id: row.id } });
    } else {
      await tx.preDraftQueue.update({
        where: { id: row.id },
        data: { playerId: canonicalPlayerId },
      });
    }
  }
}

async function mergeLegacyQueues(
  tx: Prisma.TransactionClient,
  aliasId: string,
  canonicalPlayerId: string
) {
  const rows = await tx.queueItem.findMany({ where: { playerId: aliasId } });
  for (const row of rows) {
    const existing = await tx.queueItem.findUnique({
      where: { memberId_playerId: { memberId: row.memberId, playerId: canonicalPlayerId } },
    });
    if (existing) {
      await tx.queueItem.delete({ where: { id: row.id } });
      if (row.rank < existing.rank) {
        await tx.queueItem.update({ where: { id: existing.id }, data: { rank: row.rank } });
      }
    } else {
      await tx.queueItem.update({ where: { id: row.id }, data: { playerId: canonicalPlayerId } });
    }
  }
}

async function mergeRosterOwnership(
  tx: Prisma.TransactionClient,
  aliasId: string,
  canonicalPlayerId: string
) {
  const rows = await tx.leagueRosterPlayer.findMany({ where: { playerId: aliasId } });
  for (const row of rows) {
    const existing = await tx.leagueRosterPlayer.findUnique({
      where: { leagueId_playerId: { leagueId: row.leagueId, playerId: canonicalPlayerId } },
    });
    if (!existing) {
      await tx.leagueRosterPlayer.update({
        where: { id: row.id },
        data: { playerId: canonicalPlayerId },
      });
      continue;
    }

    if (existing.memberId !== row.memberId) {
      throw new Error(`Ownership changed after preflight for league ${row.leagueId}`);
    }

    if (row.acquiredAt < existing.acquiredAt) {
      await tx.leagueRosterPlayer.update({
        where: { id: existing.id },
        data: {
          draftId: row.draftId,
          pickId: row.pickId,
          slot: existing.slot ?? row.slot,
          acquiredBy: row.acquiredBy,
          acquiredAt: row.acquiredAt,
        },
      });
    }
    await tx.leagueRosterPlayer.delete({ where: { id: row.id } });
  }
}

/** Keepers and last season's squad. The preflight refused two teams holding one player in a season. */
async function mergeCarriedOverPlayers(
  tx: Prisma.TransactionClient,
  aliasId: string,
  canonicalPlayerId: string
) {
  const seasonKey = (row: { leagueId: string; seasonId: string }) => ({
    leagueId_seasonId_playerId: {
      leagueId: row.leagueId,
      seasonId: row.seasonId,
      playerId: canonicalPlayerId,
    },
  });
  const move = { playerId: canonicalPlayerId };
  for (const row of await tx.leagueKeeper.findMany({ where: { playerId: aliasId } })) {
    const existing = await tx.leagueKeeper.findUnique({ where: seasonKey(row) });
    if (existing && existing.memberId !== row.memberId) {
      throw new Error(`Keepers changed after preflight for league ${row.leagueId}`);
    }
    if (existing) await tx.leagueKeeper.delete({ where: { id: row.id } });
    else await tx.leagueKeeper.update({ where: { id: row.id }, data: move });
  }
  for (const row of await tx.leaguePriorRosterPlayer.findMany({ where: { playerId: aliasId } })) {
    const existing = await tx.leaguePriorRosterPlayer.findUnique({ where: seasonKey(row) });
    if (existing && existing.memberId !== row.memberId) {
      throw new Error(`Previous squads changed after preflight for league ${row.leagueId}`);
    }
    if (existing) await tx.leaguePriorRosterPlayer.delete({ where: { id: row.id } });
    else await tx.leaguePriorRosterPlayer.update({ where: { id: row.id }, data: move });
  }
}

async function mergeSeasonStats(
  tx: Prisma.TransactionClient,
  aliasId: string,
  canonicalPlayerId: string
) {
  const rows = await tx.playerSeasonStat.findMany({
    where: { playerId: aliasId },
    select: { id: true, season: true },
  });
  for (const row of rows) {
    const existing = await tx.playerSeasonStat.findUnique({
      where: { playerId_season: { playerId: canonicalPlayerId, season: row.season } },
      select: { id: true },
    });
    if (existing) {
      await tx.playerSeasonStat.delete({ where: { id: row.id } });
    } else {
      await tx.playerSeasonStat.update({
        where: { id: row.id },
        data: { playerId: canonicalPlayerId },
      });
    }
  }
}

async function mergeMatchupPlayerScores(
  tx: Prisma.TransactionClient,
  aliasId: string,
  canonicalPlayerId: string
) {
  const rows = await tx.leagueMatchupPlayerScore.findMany({
    where: { playerId: aliasId },
    select: { id: true, matchupId: true, memberId: true },
  });
  for (const row of rows) {
    const existing = await tx.leagueMatchupPlayerScore.findUnique({
      where: {
        matchupId_memberId_playerId: {
          matchupId: row.matchupId,
          memberId: row.memberId,
          playerId: canonicalPlayerId,
        },
      },
      select: { id: true },
    });
    if (existing) {
      await tx.leagueMatchupPlayerScore.delete({ where: { id: row.id } });
    } else {
      await tx.leagueMatchupPlayerScore.update({
        where: { id: row.id },
        data: { playerId: canonicalPlayerId },
      });
    }
  }
}

async function assertNoRelationalReferences(tx: Prisma.TransactionClient, aliasId: string) {
  const counts = await Promise.all([
    tx.pick.count({ where: { playerId: aliasId } }),
    tx.draftWatchlist.count({ where: { playerId: aliasId } }),
    tx.preDraftQueue.count({ where: { playerId: aliasId } }),
    tx.queueItem.count({ where: { playerId: aliasId } }),
    tx.leagueRosterPlayer.count({ where: { playerId: aliasId } }),
    tx.leagueKeeper.count({ where: { playerId: aliasId } }),
    tx.leaguePriorRosterPlayer.count({ where: { playerId: aliasId } }),
    tx.leagueLineupPlayer.count({ where: { playerId: aliasId } }),
    tx.leagueLineupAutosub.count({
      where: { OR: [{ outgoingPlayerId: aliasId }, { replacementPlayerId: aliasId }] },
    }),
    tx.leagueTradePlayer.count({ where: { playerId: aliasId } }),
    tx.playerSeasonStat.count({ where: { playerId: aliasId } }),
    tx.injuryListEntry.count({ where: { playerId: aliasId } }),
    tx.leagueMatchupPlayerScore.count({ where: { playerId: aliasId } }),
    tx.leagueBite.count({
      where: { OR: [{ takenPlayerId: aliasId }, { returnedPlayerId: aliasId }] },
    }),
  ]);
  if (counts.some((count) => count > 0)) {
    throw new Error(`Relational references remain for player alias ${aliasId}`);
  }
}

async function applyMapping(
  tx: Prisma.TransactionClient,
  mapping: PlayerAliasMapping
): Promise<void> {
  const { aliasId, canonicalPlayerId } = mapping;
  await tx.pick.updateMany({ where: { playerId: aliasId }, data: { playerId: canonicalPlayerId } });
  await mergeWatchlists(tx, aliasId, canonicalPlayerId);
  await mergePreDraftQueues(tx, aliasId, canonicalPlayerId);
  await mergeLegacyQueues(tx, aliasId, canonicalPlayerId);
  await mergeRosterOwnership(tx, aliasId, canonicalPlayerId);
  await mergeCarriedOverPlayers(tx, aliasId, canonicalPlayerId);
  await tx.leagueLineupPlayer.updateMany({
    where: { playerId: aliasId },
    data: { playerId: canonicalPlayerId },
  });
  await tx.leagueTradePlayer.updateMany({
    where: { playerId: aliasId },
    data: { playerId: canonicalPlayerId },
  });
  await tx.playerExternalIdentity.updateMany({
    where: { playerId: aliasId },
    data: { playerId: canonicalPlayerId },
  });
  await mergeSeasonStats(tx, aliasId, canonicalPlayerId);
  await tx.injuryListEntry.updateMany({
    where: { playerId: aliasId },
    data: { playerId: canonicalPlayerId },
  });
  await mergeMatchupPlayerScores(tx, aliasId, canonicalPlayerId);
  await tx.leagueBite.updateMany({
    where: { takenPlayerId: aliasId },
    data: { takenPlayerId: canonicalPlayerId },
  });
  await tx.leagueBite.updateMany({
    where: { returnedPlayerId: aliasId },
    data: { returnedPlayerId: canonicalPlayerId },
  });
}

export async function consolidatePlayerIdentities(
  client: PrismaClient,
  mappings: readonly PlayerAliasMapping[],
  options: PlayerIdentityConsolidationOptions = {}
): Promise<PlayerIdentityConsolidationPlan> {
  return client.$transaction(
    async (tx) => {
      if (options.expectedSourceFingerprint) {
        const players = await tx.player.findMany({
          orderBy: { id: 'asc' },
          select: { id: true, name: true, club: true, position: true },
        });
        assertPlayerIdentitySourceFingerprint(options.expectedSourceFingerprint, players);
      }

      const plan = await planPlayerIdentityConsolidation(tx, mappings);
      if (plan.status === 'blocked') {
        throw new PlayerIdentityConsolidationBlockedError(plan);
      }

      for (const mapping of plan.mappings) {
        await applyMapping(tx, mapping);
      }

      for (const mapping of plan.mappings) {
        await assertNoRelationalReferences(tx, mapping.aliasId);
        await tx.player.delete({ where: { id: mapping.aliasId } });
      }

      return plan;
    },
    {
      maxWait: options.maxWaitMs ?? 10_000,
      timeout: options.timeoutMs ?? 300_000,
    }
  );
}
