import type { Prisma } from '@prisma/client';

import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { splitDraftingMembers } from '@/server/leagues/leagueFormat';

import { calculateDraftCapacity } from '../domain/draftCapacity';
import type { DraftAggregate } from '../domain/draftTypes';

/**
 * The pick total a draft starts with. `Draft.totalPicks` is written when the draft room is created,
 * and teams keep joining and leaving until the start, so the start recomputes it the way setup
 * convergence does: a full roster per order row (the Bloodsucker is never in the order), capped
 * by the active pool. Call it with the League row locked and the draft read after the lock, so a
 * committed join or leave is in both the order and the membership read here.
 *
 * Throws `bad_request:` when the order no longer matches the league's drafters or there is nothing
 * to draft. Pool and position shortages are left to the draft: they do not stop it from completing.
 */
export async function resolveDraftStartPickTotal(
  tx: Prisma.TransactionClient,
  draft: Pick<DraftAggregate, 'leagueId' | 'participants' | 'settings' | 'picks' | 'currentPick'>
): Promise<number> {
  const league = await tx.league.findUnique({
    where: { id: draft.leagueId },
    select: {
      settings: { select: { leagueFormat: true, bloodsuckerMemberId: true } },
      members: { where: { isActive: true }, select: { id: true, isActive: true, status: true } },
    },
  });
  if (!league?.settings) {
    throw new Error('bad_request:Draft configuration is incomplete');
  }

  const activeMembers = league.members.filter(isActivePrismaMembership);
  const { drafters, bloodsucker } = splitDraftingMembers(activeMembers, league.settings);
  const orderMemberIds = new Set(draft.participants.map((participant) => participant.memberId));
  const orderIsCurrent =
    draft.participants.length === drafters.length &&
    drafters.every((member) => orderMemberIds.has(member.id));
  if (!orderIsCurrent) {
    throw new Error(
      'bad_request:The draft order is out of date. Save the league settings to refresh it, or ask the commissioner to, then start the draft.'
    );
  }

  const activePlayerCount = await tx.player.count({ where: { active: true } });
  const { totalPicks } = calculateDraftCapacity({
    teamCount: draft.participants.length,
    reservedTeamCount: bloodsucker ? 1 : 0,
    positionLimits: normalizeDraftPositionLimits(draft.settings.positionLimits),
    activePlayerCount,
    existingPickCount: draft.picks.length,
    currentPick: draft.currentPick,
  });
  if (activePlayerCount === 0 || totalPicks === 0) {
    throw new Error(
      'bad_request:There are no players to draft yet. Start the draft once the player list has loaded.'
    );
  }

  return totalPicks;
}
