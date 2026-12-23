import { PickOrder, type Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { shuffleDrafters } from '@/server/draft/domain/draftOrderPlacement';
import { writeDraftOrder } from '@/server/draft/draftOrderWriter';
import { isActivePrismaMembership, leagueManagerUserIds } from '@/server/leagues/activeMembership';
import { DRAFT_STARTED_SELECT, hasDraftStarted } from '@/server/leagues/draftStarted';
import { splitDraftingMembers } from '@/server/leagues/leagueFormat';
import { INTERACTIVE_LEAGUE_LOCK, lockLeagueRowOrBusy } from '@/server/leagues/leagueRowLock';

export type DraftOrderErrorCode =
  'FORBIDDEN' | 'NOT_FOUND' | 'DRAFT_CHANGED' | 'DRAFT_STARTED' | 'MEMBERS_CHANGED';

export class DraftOrderError extends Error {
  constructor(
    public readonly code: DraftOrderErrorCode,
    message: string,
    public readonly status: 403 | 404 | 409
  ) {
    super(message);
    this.name = 'DraftOrderError';
  }
}

export interface DraftOrderTeam {
  id: string;
  teamName: string;
}

export interface SavedDraftOrder {
  order: DraftOrderTeam[];
  pickOrder: 'random' | 'manual';
}

/** The league, its active season's draft and its drafting teams. Call with the League row locked. */
async function loadDraftOrder(tx: Prisma.TransactionClient, leagueId: string) {
  const league = await tx.league.findUnique({
    where: { id: leagueId },
    select: {
      ownerId: true,
      settings: {
        select: { id: true, pickOrder: true, leagueFormat: true, bloodsuckerMemberId: true },
      },
      members: {
        orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
        select: {
          id: true,
          userId: true,
          teamName: true,
          draftSlot: true,
          isActive: true,
          status: true,
          isCoCommissioner: true,
        },
      },
      drafts: {
        ...ACTIVE_SEASON_DRAFT,
        select: {
          ...DRAFT_STARTED_SELECT,
          id: true,
          seasonId: true,
          orders: { orderBy: { slot: 'asc' }, select: { memberId: true } },
        },
      },
    },
  });
  if (!league?.settings) return null;
  return {
    league,
    settings: league.settings,
    draft: activeSeasonDraftOf(league),
    // BR-09: the Bloodsucker never drafts, so it has no place in the order.
    ...splitDraftingMembers(league.members.filter(isActivePrismaMembership), league.settings),
  };
}

type LoadedDraftOrder = NonNullable<Awaited<ReturnType<typeof loadDraftOrder>>>;

/** Writes a commissioner's order and its audit row. The caller has checked the draft is scheduled. */
async function saveDraftOrder(
  tx: Prisma.TransactionClient,
  input: {
    leagueId: string;
    actorMemberId: string | null;
    loaded: LoadedDraftOrder;
    draft: NonNullable<LoadedDraftOrder['draft']>;
    order: LoadedDraftOrder['drafters'];
    pickOrder: PickOrder;
    previousPickOrder: PickOrder;
  }
): Promise<void> {
  const { loaded, draft, order } = input;
  await writeDraftOrder(tx, {
    draftId: draft.id,
    members: loaded.bloodsucker ? [...order, loaded.bloodsucker] : order,
    settings: loaded.settings,
  });
  // The audit log has no event of its own for the order, so it is a draft-structure change like the
  // format and the Bloodsucker, told apart by its reason.
  await tx.leagueCompetitionAudit.create({
    data: {
      leagueId: input.leagueId,
      actorMemberId: input.actorMemberId,
      eventType: 'LEAGUE_FORMAT_CHANGED',
      payloadJson: {
        reason: 'DRAFT_ORDER_CHANGED',
        seasonId: draft.seasonId,
        draftId: draft.id,
        before: {
          pickOrder: input.previousPickOrder,
          memberIds: draft.orders.map((row) => row.memberId),
        },
        after: { pickOrder: input.pickOrder, memberIds: order.map((member) => member.id) },
      },
    },
  });
}

/**
 * Redraws a scheduled draft's order at random, for a settings save that turned a manual pick order
 * random. Call inside that save's transaction, with the League row locked and the new settings
 * written. Does nothing with no draft (creating one shuffles it) or once the draft has started.
 */
export async function redrawScheduledDraftOrder(
  tx: Prisma.TransactionClient,
  input: { leagueId: string; actorMemberId: string | null }
): Promise<void> {
  const loaded = await loadDraftOrder(tx, input.leagueId);
  if (!loaded?.draft || hasDraftStarted(loaded.draft)) return;
  await saveDraftOrder(tx, {
    ...input,
    loaded,
    draft: loaded.draft,
    order: shuffleDrafters(loaded.drafters),
    pickOrder: PickOrder.RANDOM,
    previousPickOrder: PickOrder.MANUAL,
  });
}

/**
 * `PUT /api/leagues/[id]/draft/order`: a commissioner sets the order of the draft they were looking
 * at, or has the server draw it at random. The League row lock is the one a draft start, a join and a
 * leave take, so the draft's status and the teams read after it are what the order is written
 * against: a draft that started first refuses the change, and its order stays.
 */
export async function setDraftOrder(input: {
  leagueId: string;
  userId: string;
  draftId: string;
  order: 'random' | readonly string[];
}): Promise<SavedDraftOrder> {
  return prisma.$transaction(async (tx) => {
    await lockLeagueRowOrBusy(tx, input.leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
    const loaded = await loadDraftOrder(tx, input.leagueId);
    if (!loaded) throw new DraftOrderError('NOT_FOUND', 'League not found.', 404);
    const { league, settings, draft, drafters } = loaded;

    if (!leagueManagerUserIds(league).includes(input.userId)) {
      throw new DraftOrderError(
        'FORBIDDEN',
        'Only the commissioner can change the draft order.',
        403
      );
    }
    if (draft?.id !== input.draftId) {
      throw new DraftOrderError(
        'DRAFT_CHANGED',
        "This is no longer the league's current draft. Refresh the page.",
        409
      );
    }
    if (hasDraftStarted(draft)) {
      throw new DraftOrderError(
        'DRAFT_STARTED',
        "The draft has started, so its order can't change.",
        409
      );
    }

    const pickOrder = input.order === 'random' ? PickOrder.RANDOM : PickOrder.MANUAL;
    const order =
      input.order === 'random' ? shuffleDrafters(drafters) : matchDrafters(drafters, input.order);
    if (!order) {
      throw new DraftOrderError(
        'MEMBERS_CHANGED',
        'A team has joined or left the draft since you opened this order. Check the order, then make your change again.',
        409
      );
    }

    await tx.leagueSettings.update({ where: { id: settings.id }, data: { pickOrder } });
    await saveDraftOrder(tx, {
      leagueId: input.leagueId,
      actorMemberId: league.members.find((member) => member.userId === input.userId)?.id ?? null,
      loaded,
      draft,
      order,
      pickOrder,
      previousPickOrder: settings.pickOrder,
    });

    return {
      order: order.map(({ id, teamName }) => ({ id, teamName })),
      pickOrder: pickOrder === PickOrder.RANDOM ? 'random' : 'manual',
    };
  }, INTERACTIVE_LEAGUE_LOCK.transaction);
}

/** The drafters in the order of `memberIds`, or null unless it names each of them exactly once. */
function matchDrafters<T extends { id: string }>(
  drafters: readonly T[],
  memberIds: readonly string[]
): T[] | null {
  const byId = new Map(drafters.map((member) => [member.id, member]));
  if (memberIds.length !== byId.size || new Set(memberIds).size !== byId.size) return null;
  const order = memberIds.flatMap((id) => byId.get(id) ?? []);
  return order.length === byId.size ? order : null;
}
