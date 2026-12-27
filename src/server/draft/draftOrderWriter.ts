import type { Prisma } from '@prisma/client';

import { splitDraftingMembers } from '@/server/leagues/leagueFormat';
import { writeLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';

type FormatSettings = { leagueFormat: string; bloodsuckerMemberId: string | null };

const SWAPS_CLEARED = {
  'order-changed':
    'Pick swaps were cleared because the draft order changed. Teams that still want to swap need to do it again before the draft starts.',
  'fewer-rounds':
    'Pick swaps were cleared because the draft now has fewer rounds than when the picks were swapped.',
};

/** Clears a draft's pick swaps, which no longer match its slots or rounds, and tells the league. */
export async function clearDraftPickSwaps(
  tx: Prisma.TransactionClient,
  draftId: string,
  reason: keyof typeof SWAPS_CLEARED
): Promise<void> {
  const cleared = await tx.draftPickOwnership.deleteMany({ where: { draftId } });
  if (!cleared?.count) return;
  const draft = await tx.draft.findUnique({
    where: { id: draftId },
    select: { leagueId: true, seasonId: true },
  });
  if (!draft?.seasonId) return;
  await writeLeagueSystemMessage(tx, {
    leagueId: draft.leagueId,
    seasonId: draft.seasonId,
    eventType: 'DRAFT_PICK_SWAPS_CLEARED',
    relatedEntityId: draftId,
    content: SWAPS_CLEARED[reason],
  });
}

/**
 * Writes a league's draft order from its active members, already in draft order. The drafters get
 * slots 1..n in the order and on their membership; a Bloodsucker (BR-09) is left out of the order and
 * takes membership slot n+1, which orders fixtures, tie-breaks and the dashboard but never picks.
 * Slots are always contiguous, because a turn is found by its slot. With no draft only the membership
 * slots are written.
 */
export async function writeDraftOrder(
  tx: Prisma.TransactionClient,
  input: {
    draftId: string | null;
    members: ReadonlyArray<{ id: string; draftSlot: number | null }>;
    settings: FormatSettings | null | undefined;
  }
): Promise<{ drafterCount: number; hasBloodsucker: boolean }> {
  const { drafters, bloodsucker } = splitDraftingMembers(input.members, input.settings);
  const slotted = bloodsucker ? [...drafters, bloodsucker] : drafters;
  await Promise.all(
    slotted.map((member, index) =>
      member.draftSlot === index + 1
        ? null
        : tx.leagueMember.update({ where: { id: member.id }, data: { draftSlot: index + 1 } })
    )
  );

  if (input.draftId) {
    const existingOrders = tx.draftOrder.findMany
      ? await tx.draftOrder.findMany({
          where: { draftId: input.draftId },
          orderBy: { slot: 'asc' },
          select: { memberId: true },
        })
      : null;
    const orderChanged =
      existingOrders === null ||
      existingOrders.length !== drafters.length ||
      existingOrders.some((row, index) => row.memberId !== drafters[index]?.id);

    await tx.draftOrder.deleteMany({ where: { draftId: input.draftId } });
    await tx.draftOrder.createMany({
      data: drafters.map((member, index) => ({
        draftId: input.draftId as string,
        memberId: member.id,
        slot: index + 1,
      })),
    });

    // Pick ownership overrides reference original slots, so any change in slot order invalidates them.
    if (orderChanged && tx.draftPickOwnership) {
      await clearDraftPickSwaps(tx, input.draftId, 'order-changed');
    }
  }
  return { drafterCount: drafters.length, hasBloodsucker: bloodsucker !== null };
}
