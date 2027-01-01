import 'server-only';

import {
  Prisma,
  type LeagueTradeOfferStatus,
  type LeagueTradeThreadStatus,
  type TradeReviewMode,
} from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { type BiteFreezeCode, listBiteFrozenMembers } from '@/server/leagues/bitePending';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { listBlockedMemberIds } from '@/server/leagues/social/socialBlocks';
import { getTransactionWindow } from '@/server/leagues/transactionWindow';
import { listLatestSeasonStatPlayers } from '@/server/players/playerPoolReadModel';
import { buildLeaguePlayerStatDatasetForTargets } from '@/server/players/readModels/leaguePlayerStatReadModel';
import { getLeagueRosterCapacity } from '@/server/rosters/rosterCapacity';
import {
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

import {
  TradeServiceError,
  type LeagueTradeCentreSnapshot,
  type LeagueTradeDigest,
  type LeagueTradeDto,
  type LeagueTradeRevision,
  type TradeActionName,
  type TradeOfferStatusDto,
  type TradeOfferDto,
  type TradeReviewModeDto,
  type TradeTeamDto,
  type TradeThreadStatusDto,
  type TradeView,
} from './tradeContracts';
import { effectiveVetoThreshold, getAllowedTradeActions } from './tradePolicy';
import { TEAM_SYMBOL_FRAMING_SELECT, teamLogoFramingFields } from '@/lib/teamSymbol';

const PAGE_SIZE = 20;
const terminalStatuses: LeagueTradeThreadStatus[] = [
  'COMPLETED',
  'DECLINED',
  'WITHDRAWN',
  'REJECTED',
  'VETOED',
  'EXPIRED',
  'INVALIDATED',
];

const offerInclude = {
  players: {
    select: {
      playerId: true,
      playerNameSnapshot: true,
      playerClubSnapshot: true,
      playerPositionSnapshot: true,
      fromMemberId: true,
      toMemberId: true,
    },
    orderBy: { createdAt: 'asc' },
  },
  vetoes: { select: { voterMemberId: true } },
} satisfies Prisma.LeagueTradeOfferInclude;

const threadInclude = {
  memberOne: { select: { id: true, teamName: true, teamLogoUrl: true } },
  memberTwo: { select: { id: true, teamName: true, teamLogoUrl: true } },
  // The current offer is one of these, found by `currentOfferId`.
  offers: { include: offerInclude, orderBy: { sequence: 'desc' } },
  events: { orderBy: { createdAt: 'desc' }, take: 30 },
} satisfies Prisma.LeagueTradeThreadInclude;

type TradeThreadRecord = Prisma.LeagueTradeThreadGetPayload<{ include: typeof threadInclude }>;

interface ReadAccess {
  leagueId: string;
  seasonId: string;
  memberId: string;
  ownerId: string;
  isCommissioner: boolean;
  rules: LeagueTradeCentreSnapshot['rules'];
  rosterCapacity: number;
  deadlinePassed: boolean;
  categories: FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
}

export async function loadAuthorizedLeagueTradeCentre({
  leagueId,
  userId,
  view = 'inbox',
  tradeId,
  cursor,
  pageSize = PAGE_SIZE,
}: {
  leagueId: string;
  userId: string | null;
  view?: TradeView;
  /** Answers this one trade in place of the view, or none when it is in none of the viewer's views. */
  tradeId?: string;
  cursor?: string | null;
  pageSize?: number;
}): Promise<LeagueTradeCentreSnapshot> {
  const access = await requireReadAccess(leagueId, userId);
  const where: Prisma.LeagueTradeThreadWhereInput = tradeId
    ? { AND: [buildVisibleFilter(access), { id: tradeId }] }
    : buildViewFilter(access, view);
  const decodedCursor = decodeCursor(cursor);
  const take = Math.min(Math.max(pageSize, 1), 50);
  // Before the snapshot reads: see LeagueTradeCentreSnapshot.revision.
  const revision = await loadTradeRevision(access);

  const [members, records, counts, frozenMemberIds, transactionWindow, blockedMemberIds] =
    await Promise.all([
      prisma.leagueMember.findMany({
        where: { leagueId, isActive: true, status: 'ACTIVE' },
        select: {
          id: true,
          userId: true,
          isCoCommissioner: true,
          teamName: true,
          teamLogoUrl: true,
          ...TEAM_SYMBOL_FRAMING_SELECT,
          rosterPlayers: {
            select: { player: { select: { id: true, name: true, club: true, position: true } } },
            orderBy: [{ acquiredAt: 'asc' }, { createdAt: 'asc' }],
          },
        },
        orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
      }),
      prisma.leagueTradeThread.findMany({
        where: decodedCursor
          ? {
              AND: [
                where,
                {
                  OR: [
                    { updatedAt: { lt: decodedCursor.updatedAt } },
                    { updatedAt: decodedCursor.updatedAt, id: { lt: decodedCursor.id } },
                  ],
                },
              ],
            }
          : where,
        include: threadInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      loadViewCounts(access),
      listBiteFrozenMembers(prisma, leagueId),
      getTransactionWindow(leagueId, prisma, { memberId: access.memberId }),
      listBlockedMemberIds(leagueId, userId),
    ]);
  // BR-30, E12: teams the Bloodsucker has a bite waiting on, or that have just played it and wait
  // for the result. A trade with one of them is held.

  const teams: TradeTeamDto[] = members.map((member) => ({
    memberId: member.id,
    teamName: member.teamName,
    teamLogoUrl: member.teamLogoUrl,
    ...teamLogoFramingFields(member),
    isViewer: member.id === access.memberId,
    isCommissioner: member.isCoCommissioner || member.userId === access.ownerId,
    players: member.rosterPlayers.map(({ player }) => player),
  }));
  const historicalOfferPlayers = records.flatMap((record) =>
    record.offers.flatMap((offer) =>
      offer.players.map((player) => ({
        id: player.playerId,
        name: player.playerNameSnapshot,
        club: player.playerClubSnapshot,
      }))
    )
  );
  const statPlayers = [...teams.flatMap((team) => team.players), ...historicalOfferPlayers];
  const playerStats = buildLeaguePlayerStatDatasetForTargets(
    await listLatestSeasonStatPlayers(statPlayers.map((player) => player.id)),
    statPlayers,
    {
      categories: access.categories,
      categoryDirections: access.categoryDirections,
    }
  );

  const hasNextPage = records.length > take;
  const page = hasNextPage ? records.slice(0, take) : records;
  const last = page.at(-1);

  return {
    leagueId,
    viewerMemberId: access.memberId,
    isCommissioner: access.isCommissioner,
    // The league's rules, the same for every viewer, with the veto threshold capped at the teams
    // outside a trade. The review one offer gets also depends on its two teams: `teams` carries
    // who is a commissioner, and the composer resolves it for the chosen partner.
    rules: {
      ...access.rules,
      vetoThreshold: effectiveVetoThreshold(access.rules.vetoThreshold, members.length - 2),
    },
    rosterCapacity: access.rosterCapacity,
    deadlinePassed: access.deadlinePassed,
    playerStats,
    teams,
    trades: page.flatMap((record) => {
      const eligibleVoters = members.filter(
        (member) => member.id !== record.memberOneId && member.id !== record.memberTwoId
      ).length;
      const trade = toTradeDto(record, access, eligibleVoters, frozenMemberIds, blockedMemberIds);
      return trade ? [trade] : [];
    }),
    counts,
    activeView: view,
    ...(tradeId ? { focusedTradeId: tradeId } : {}),
    nextCursor:
      hasNextPage && last
        ? encodeCursor({ updatedAt: last.updatedAt.toISOString(), id: last.id })
        : null,
    revision,
    ...(transactionWindow.open ? {} : { closedReason: transactionWindow.reason }),
  };
}

export async function loadAuthorizedLeagueTradeRevision({
  leagueId,
  userId,
}: {
  leagueId: string;
  userId: string | null;
}): Promise<LeagueTradeRevision> {
  const access = await requireReadAccess(leagueId, userId);
  return { revision: await loadTradeRevision(access) };
}

/**
 * Scoped to the threads in the viewer's four views, so another pair's private offer never changes it.
 * Every state change appends a LeagueTradeEvent (the same write that feeds the realtime outbox), and a
 * thread entering or leaving the viewer's views changes the thread count.
 */
async function loadTradeRevision(access: ReadAccess): Promise<string> {
  const visibleThreads = buildVisibleFilter(access);
  const [threads, events] = await Promise.all([
    prisma.leagueTradeThread.count({ where: visibleThreads }),
    prisma.leagueTradeEvent.aggregate({
      where: { thread: visibleThreads },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
  ]);
  return [threads, events._count._all, events._max.createdAt?.getTime() ?? 0].join('.');
}

export async function loadAuthorizedLeagueTradeDigest({
  leagueId,
  userId,
}: {
  leagueId: string;
  userId: string | null;
}): Promise<LeagueTradeDigest> {
  const access = await requireReadAccess(leagueId, userId);
  const [actionRequired, pending, recent] = await Promise.all([
    prisma.leagueTradeThread.count({ where: buildViewFilter(access, 'inbox') }),
    prisma.leagueTradeThread.count({
      where: {
        leagueId,
        seasonId: access.seasonId,
        status: { in: ['OPEN', 'PENDING_ADMIN_REVIEW', 'PENDING_VETO_REVIEW'] },
        OR: [{ memberOneId: access.memberId }, { memberTwoId: access.memberId }],
      },
    }),
    prisma.leagueTradeThread.findMany({
      where: {
        leagueId,
        seasonId: access.seasonId,
        OR: [{ memberOneId: access.memberId }, { memberTwoId: access.memberId }],
      },
      include: {
        memberOne: { select: { teamName: true } },
        memberTwo: { select: { teamName: true } },
        currentOffer: {
          select: {
            players: { select: { playerNameSnapshot: true }, orderBy: { createdAt: 'asc' } },
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 3,
    }),
  ]);

  return {
    actionRequired,
    pending,
    recent: recent.flatMap((thread) =>
      thread.currentOffer
        ? [
            {
              id: thread.id,
              status: toStatusDto(thread.status),
              teamNames: [thread.memberOne.teamName, thread.memberTwo.teamName] as [string, string],
              playerNames: thread.currentOffer.players.map(
                ({ playerNameSnapshot }) => playerNameSnapshot
              ),
              updatedAt: thread.updatedAt.toISOString(),
            },
          ]
        : []
    ),
  };
}

async function requireReadAccess(leagueId: string, userId: string | null): Promise<ReadAccess> {
  if (!userId) throw new TradeServiceError('UNAUTHORIZED', 'Sign in to view trades.', 401);
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      ownerId: true,
      activeSeasonId: true,
      categoriesJson: true,
      settings: {
        select: {
          categoryDirectionsJson: true,
          tradeLimit: true,
          tradeReviewMode: true,
          tradeDeadline: true,
          tradeOfferExpiryHours: true,
          tradeReviewHours: true,
          tradeVetoThreshold: true,
          rosterSize: true,
          benchSize: true,
        },
      },
      members: {
        where: { userId, isActive: true, status: 'ACTIVE' },
        select: { id: true, isCoCommissioner: true },
        take: 1,
      },
    },
  });
  if (!league) throw new TradeServiceError('NOT_FOUND', 'League not found.', 404);
  const member = league.members[0];
  if (!member) throw new TradeServiceError('FORBIDDEN', 'League membership is required.', 403);
  if (!league.activeSeasonId) {
    throw new TradeServiceError('INVALID_STATE', 'The league does not have an active season.', 409);
  }
  const categories = normalizeStoredCategories(league.categoriesJson);
  return {
    leagueId,
    seasonId: league.activeSeasonId,
    memberId: member.id,
    ownerId: league.ownerId,
    isCommissioner: league.ownerId === userId || member.isCoCommissioner,
    categories,
    categoryDirections: normalizeCategoryDirections(
      categories,
      league.settings.categoryDirectionsJson
    ),
    rules: {
      limit: league.settings.tradeLimit,
      reviewMode: toReviewModeDto(league.settings.tradeReviewMode),
      deadline: league.settings.tradeDeadline?.toISOString() ?? null,
      offerExpiryHours: league.settings.tradeOfferExpiryHours,
      reviewHours: league.settings.tradeReviewHours,
      vetoThreshold: league.settings.tradeVetoThreshold,
    },
    rosterCapacity: getLeagueRosterCapacity(league.settings),
    deadlinePassed: Boolean(
      league.settings.tradeDeadline && league.settings.tradeDeadline <= new Date()
    ),
  };
}

function buildViewFilter(access: ReadAccess, view: TradeView): Prisma.LeagueTradeThreadWhereInput {
  const base = { leagueId: access.leagueId, seasonId: access.seasonId };
  if (view === 'inbox') {
    return { ...base, status: 'OPEN', currentOffer: { recipientMemberId: access.memberId } };
  }
  if (view === 'sent') {
    return { ...base, status: 'OPEN', currentOffer: { proposerMemberId: access.memberId } };
  }
  if (view === 'history') {
    return {
      ...base,
      status: { in: terminalStatuses },
      OR: [{ memberOneId: access.memberId }, { memberTwoId: access.memberId }],
    };
  }
  return {
    ...base,
    OR: [
      access.isCommissioner
        ? { status: 'PENDING_ADMIN_REVIEW' as const }
        : {
            status: 'PENDING_ADMIN_REVIEW' as const,
            OR: [{ memberOneId: access.memberId }, { memberTwoId: access.memberId }],
          },
      { status: 'PENDING_VETO_REVIEW' },
    ],
  };
}

/** Every trade the viewer may see: the ones in any of their four views. */
function buildVisibleFilter(access: ReadAccess): Prisma.LeagueTradeThreadWhereInput {
  return {
    OR: (['inbox', 'sent', 'history', 'review'] as const).map((view) =>
      buildViewFilter(access, view)
    ),
  };
}

async function loadViewCounts(access: ReadAccess): Promise<LeagueTradeCentreSnapshot['counts']> {
  const [inbox, sent, history, review] = await Promise.all(
    (['inbox', 'sent', 'history', 'review'] as const).map((view) =>
      prisma.leagueTradeThread.count({ where: buildViewFilter(access, view) })
    )
  );
  return { inbox, sent, history, review };
}

function toTradeDto(
  record: TradeThreadRecord,
  access: ReadAccess,
  eligibleVoters: number,
  frozenMemberIds: ReadonlyMap<string, BiteFreezeCode>,
  blockedMemberIds: ReadonlySet<string>
): LeagueTradeDto | null {
  const currentOffer = record.offers.find((offer) => offer.id === record.currentOfferId);
  if (!currentOffer) return null;
  const participantIds = [record.memberOneId, record.memberTwoId];
  // The service refuses accept and approve while a bite waits on either team, so they are not
  // offered; a frozen team cannot counter either.
  const isHeld =
    ['OPEN', 'PENDING_ADMIN_REVIEW', 'PENDING_VETO_REVIEW'].includes(record.status) &&
    participantIds.some((memberId) => frozenMemberIds.has(memberId));
  const heldActions: TradeActionName[] = frozenMemberIds.has(access.memberId)
    ? ['accept', 'approve', 'counter']
    : ['accept', 'approve'];
  // The service refuses these once the deadline is past. A review already running still ends.
  const lateActions: TradeActionName[] = access.deadlinePassed
    ? ['accept', 'approve', 'counter']
    : [];
  const actions = getAllowedTradeActions({
    status: record.status,
    proposerMemberId: currentOffer.proposerMemberId,
    recipientMemberId: currentOffer.recipientMemberId,
    participantMemberIds: participantIds,
    actorMemberId: access.memberId,
    isCommissioner: access.isCommissioner,
  }).filter(
    (action) =>
      !(isHeld && heldActions.includes(action)) &&
      !lateActions.includes(action) &&
      (action !== 'veto' ||
        !currentOffer.vetoes.some((veto) => veto.voterMemberId === access.memberId))
  );

  return {
    id: record.id,
    status: toStatusDto(record.status),
    version: record.version,
    memberOne: {
      memberId: record.memberOne.id,
      teamName: record.memberOne.teamName,
      teamLogoUrl: record.memberOne.teamLogoUrl,
    },
    memberTwo: {
      memberId: record.memberTwo.id,
      teamName: record.memberTwo.teamName,
      teamLogoUrl: record.memberTwo.teamLogoUrl,
    },
    currentOffer: toOfferDto(currentOffer, record.reviewEndsAt, eligibleVoters, blockedMemberIds),
    offerHistory: record.offers.map((offer) =>
      toOfferDto(
        offer,
        offer.id === currentOffer.id ? record.reviewEndsAt : null,
        eligibleVoters,
        blockedMemberIds
      )
    ),
    events: record.events.map((event) => ({
      id: event.id,
      type: event.eventType,
      actorMemberId: event.actorMemberId,
      previousStatus: event.previousStatus,
      nextStatus: event.nextStatus,
      reasonCode: event.reasonCode,
      reason: readPublicEventReason(event.eventType, event.payloadJson),
      createdAt: event.createdAt.toISOString(),
    })),
    completedAt: record.completedAt?.toISOString() ?? null,
    resolvedAt: record.resolvedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    allowedActions: actions,
    heldReason: isHeld
      ? (participantIds.map((memberId) => frozenMemberIds.get(memberId)).find(Boolean) ?? null)
      : null,
  };
}

function toOfferDto(
  offer: TradeThreadRecord['offers'][number],
  reviewEndsAt: Date | null,
  eligibleVoters: number,
  blockedMemberIds: ReadonlySet<string>
): TradeOfferDto {
  return {
    id: offer.id,
    sequence: offer.sequence,
    proposerMemberId: offer.proposerMemberId,
    recipientMemberId: offer.recipientMemberId,
    status: toOfferStatusDto(offer.status),
    // The offer still stands, but not what a coach the viewer has blocked wrote with it.
    message: blockedMemberIds.has(offer.proposerMemberId) ? null : offer.message,
    expiresAt: offer.expiresAt.toISOString(),
    reviewMode: toReviewModeDto(offer.reviewMode),
    reviewHours: offer.reviewHours,
    reviewEndsAt: reviewEndsAt?.toISOString() ?? null,
    vetoThreshold: effectiveVetoThreshold(offer.vetoThreshold, eligibleVoters),
    vetoCount: offer.vetoes.length,
    players: offer.players.map((player) => ({
      id: player.playerId,
      name: player.playerNameSnapshot,
      club: player.playerClubSnapshot,
      position: player.playerPositionSnapshot,
      fromMemberId: player.fromMemberId,
      toMemberId: player.toMemberId,
    })),
    createdAt: offer.createdAt.toISOString(),
    updatedAt: offer.updatedAt.toISOString(),
  };
}

function toReviewModeDto(mode: TradeReviewMode): TradeReviewModeDto {
  if (mode === 'ADMIN') return 'admin';
  if (mode === 'VETO') return 'veto';
  return 'none';
}

function toStatusDto(status: LeagueTradeThreadStatus): TradeThreadStatusDto {
  if (status === 'OPEN') return 'PENDING';
  if (status === 'PENDING_ADMIN_REVIEW' || status === 'PENDING_VETO_REVIEW') {
    return 'ACCEPTED_PENDING_REVIEW';
  }
  if (status === 'REJECTED') return 'COMMISSIONER_REJECTED';
  if (status === 'INVALIDATED') return 'FAILED';
  return status;
}

function toOfferStatusDto(status: LeagueTradeOfferStatus): TradeOfferStatusDto {
  if (status === 'PROPOSED') return 'PENDING';
  if (status === 'ACCEPTED') return 'ACCEPTED_PENDING_REVIEW';
  if (status === 'SUPERSEDED') return 'COUNTERED';
  if (status === 'REJECTED') return 'COMMISSIONER_REJECTED';
  if (status === 'INVALIDATED') return 'FAILED';
  return status;
}

function normalizeStoredCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, REAL_DATA_NINE_CATEGORY_PRESET);
}

function readPublicEventReason(eventType: string, payload: unknown): string | null {
  if (eventType !== 'REJECTED') return null;
  if (!payload || typeof payload !== 'object' || !('reason' in payload)) return null;
  const reason = (payload as { reason?: unknown }).reason;
  if (typeof reason !== 'string') return null;

  const sanitized = reason.replace(/\s+/g, ' ').trim().slice(0, 500);
  return sanitized || null;
}

function encodeCursor(cursor: { updatedAt: string; id: string }): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

function decodeCursor(value: string | null | undefined): { updatedAt: Date; id: string } | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as {
      updatedAt?: unknown;
      id?: unknown;
    };
    const updatedAt = typeof parsed.updatedAt === 'string' ? new Date(parsed.updatedAt) : null;
    if (
      !updatedAt ||
      Number.isNaN(updatedAt.getTime()) ||
      typeof parsed.id !== 'string' ||
      !parsed.id
    ) {
      throw new TradeServiceError('INVALID_INPUT', 'Trade cursor is invalid.');
    }
    return { updatedAt, id: parsed.id };
  } catch {
    throw new TradeServiceError('INVALID_INPUT', 'Trade cursor is invalid.');
  }
}
