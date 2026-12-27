import type { Prisma } from '@prisma/client';

import { isKeeperDeadlinePassed } from '@/lib/keeperRules';

import { writeLeagueSystemMessage } from './social/socialSystemEvents';

interface DepartedMember {
  id: string;
  leftAt: Date | null;
}

/**
 * Hands a coach who joins before the draft the squad of a team that left (owner decision
 * 2026-12-27), so they choose keepers like everyone else. The squad is the departed team's
 * `LeaguePriorRosterPlayer` rows for the active season, and the keepers it had already saved come
 * with it, which matters once the keeper deadline has passed.
 *
 * - A coach who comes back to their own squad keeps it.
 * - A joiner claiming an imported team gets the squad of that team's last coach, and nobody else can
 *   take it while the team is unclaimed.
 * - Otherwise the squad that has waited longest goes first.
 *
 * The caller holds the League row lock, has checked the draft has not started, and passes the
 * league's inactive members as they were before the join.
 */
export async function inheritDepartedSquad(
  tx: Prisma.TransactionClient,
  input: {
    leagueId: string;
    seasonId: string | null | undefined;
    joiner: { id: string; teamName: string };
    departed: readonly DepartedMember[];
    /** The imported team the joiner is claiming, if any. */
    claimedSlotId: string | null;
    /** Imported teams nobody held when the joiner arrived, the claimed one included. */
    unclaimedSlotIds: readonly string[];
    keeperCount: number;
    keeperLockAt: Date | null;
    now: Date;
  }
): Promise<void> {
  const { leagueId, seasonId, joiner, departed } = input;
  if (!seasonId || departed.length === 0) return;

  const waiting = await tx.leaguePriorRosterPlayer.findMany({
    where: { leagueId, seasonId, memberId: { in: departed.map((member) => member.id) } },
    distinct: ['memberId'],
    select: { memberId: true },
  });
  const waitingIds = new Set(waiting.map((row) => row.memberId));
  if (waitingIds.size === 0 || waitingIds.has(joiner.id)) return;

  const lastSlots = await loadLastMigrationSlots(tx, leagueId);
  const source = departed
    .filter((member) => waitingIds.has(member.id))
    .sort(
      (a, b) => (a.leftAt?.getTime() ?? 0) - (b.leftAt?.getTime() ?? 0) || (a.id < b.id ? -1 : 1)
    )
    .find((member) => {
      const slotId = lastSlots.get(member.id);
      const heldSlotId = slotId && input.unclaimedSlotIds.includes(slotId) ? slotId : null;
      return heldSlotId === input.claimedSlotId;
    });
  if (!source) return;

  const from = { leagueId, seasonId, memberId: source.id };
  const squad = await tx.leaguePriorRosterPlayer.updateMany({
    where: from,
    data: { memberId: joiner.id },
  });
  // A returning coach may have a stray keeper of their own but no squad to have picked it from.
  await tx.leagueKeeper.deleteMany({ where: { leagueId, seasonId, memberId: joiner.id } });
  const keepers = await tx.leagueKeeper.updateMany({
    where: from,
    data: { memberId: joiner.id },
  });
  await tx.leagueCompetitionAudit.create({
    data: {
      leagueId,
      actorMemberId: joiner.id,
      eventType: 'LEAGUE_FORMAT_CHANGED',
      payloadJson: {
        reason: 'SQUAD_INHERITED',
        seasonId,
        fromMemberId: source.id,
        toMemberId: joiner.id,
        playerCount: squad.count,
        keeperCount: keepers.count,
      },
    },
  });

  // Without keepers the squad has no use yet. It still moves, in case they are turned on later.
  if (input.keeperCount <= 0) return;
  await writeLeagueSystemMessage(tx, {
    leagueId,
    seasonId,
    eventType: 'SQUAD_INHERITED',
    relatedEntityId: joiner.id,
    content: `${joiner.teamName} took over last season’s squad from a team that left. ${
      isKeeperDeadlinePassed(input.keeperLockAt, input.now)
        ? 'The keeper deadline has passed, so only the commissioner can change its keepers.'
        : 'Its keepers can be changed in the Draft tab until they lock.'
    }`,
  });
}

/** The imported team each departed member held when they last left, by member id. */
async function loadLastMigrationSlots(
  tx: Prisma.TransactionClient,
  leagueId: string
): Promise<Map<string, string>> {
  const departures = await tx.leagueCompetitionAudit.findMany({
    where: { leagueId, eventType: 'MEMBER_REMOVED' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { payloadJson: true },
  });
  const slots = new Map<string, string>();
  for (const { payloadJson } of departures) {
    const { memberId, migrationSlotId } = (payloadJson ?? {}) as Record<string, unknown>;
    if (typeof memberId !== 'string') continue;
    if (typeof migrationSlotId === 'string') slots.set(memberId, migrationSlotId);
    else slots.delete(memberId);
  }
  return slots;
}
