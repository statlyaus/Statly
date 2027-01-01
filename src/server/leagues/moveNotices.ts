import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { isPushEnabledForSettings, notifyOrSkip } from '@/server/notifications/pushOutbox';

import { isActivePrismaMembership, leagueManagerUserIds } from './activeMembership';

// No `server-only` import: the waiver run imports this, and the browser-test fixtures load the
// waiver run outside Next.

/** The bell's notices about a coach's own trades and waiver claims: who gets one, and what it says. */

const RECIPIENT_SELECT = {
  id: true,
  userId: true,
  isCoCommissioner: true,
  isActive: true,
  status: true,
  notificationSettingsJson: true,
} satisfies Prisma.LeagueMemberSelect;

type Recipient = Prisma.LeagueMemberGetPayload<{ select: typeof RECIPIENT_SELECT }>;

/** The league's "In-app alert" switches cover the bell and the phone alike. */
const wantsNotice = (member: Recipient, key: 'tradePush' | 'waiverPush'): boolean =>
  isActivePrismaMembership(member) &&
  isPushEnabledForSettings(member.notificationSettingsJson, key);

/**
 * Tells the two teams of a trade about each new step in it, never the coach who took the step, and
 * the commissioners when it starts to wait for their decision. Runs in the transaction that writes
 * the events, and never fails it. The coach who acted has seen the trade, so their own unread
 * notices for it are marked read, as are the commissioners' once the decision is made.
 */
export async function writeTradeNotices(
  tx: Prisma.TransactionClient,
  eventIds: readonly string[]
): Promise<void> {
  await notifyOrSkip(tx, () => insertTradeNotices(tx, eventIds), {
    message: 'Failed to write trade notices',
    eventIds,
  });
}

async function insertTradeNotices(
  tx: Prisma.TransactionClient,
  eventIds: readonly string[]
): Promise<void> {
  const events = await tx.leagueTradeEvent.findMany({
    where: { id: { in: [...eventIds] } },
    select: {
      id: true,
      threadId: true,
      actorMemberId: true,
      eventType: true,
      previousStatus: true,
      nextStatus: true,
      reasonCode: true,
      thread: {
        select: {
          leagueId: true,
          seasonId: true,
          memberOneId: true,
          memberTwoId: true,
          league: { select: { ownerId: true } },
          memberOne: { select: RECIPIENT_SELECT },
          memberTwo: { select: RECIPIENT_SELECT },
        },
      },
    },
  });

  for (const { actorMemberId, threadId, previousStatus, thread } of events) {
    const done: Prisma.LeagueNotificationWhereInput[] = [
      ...(actorMemberId ? [{ recipientMemberId: actorMemberId }] : []),
      ...(previousStatus === 'PENDING_ADMIN_REVIEW'
        ? [{ recipientMemberId: { notIn: [thread.memberOneId, thread.memberTwoId] } }]
        : []),
    ];
    if (done.length === 0) continue;
    await tx.leagueNotification.updateMany({
      where: { OR: done, readAt: null, tradeEvent: { threadId } },
      data: { readAt: new Date() },
    });
  }

  const data: Prisma.LeagueNotificationCreateManyInput[] = [];
  for (const event of events) {
    const { id, actorMemberId, eventType, reasonCode, thread } = event;
    // One veto of several changes nothing for the two teams, and nor does the vote replacing a
    // commissioner who cannot decide their own trade. The bell shows only the active season.
    if (eventType === 'VETO_CAST') continue;
    if (reasonCode === 'REVIEW_MOVED_TO_VETO' || reasonCode === 'SEASON_ENDED') continue;
    const recipients: Recipient[] = [thread.memberOne, thread.memberTwo];
    if (eventType === 'ACCEPTED' && event.nextStatus === 'PENDING_ADMIN_REVIEW') {
      recipients.push(...(await listTradeReviewers(tx, thread)));
    }
    for (const member of recipients) {
      if (member.id === actorMemberId || !wantsNotice(member, 'tradePush')) continue;
      data.push({
        leagueId: thread.leagueId,
        seasonId: thread.seasonId,
        recipientMemberId: member.id,
        kind: 'TRADE',
        tradeEventId: id,
      });
    }
  }
  if (data.length > 0) await tx.leagueNotification.createMany({ data, skipDuplicates: true });
}

/** The commissioners who can decide the trade: a team in it never decides its own. */
export async function listTradeReviewers(
  tx: Pick<Prisma.TransactionClient, 'leagueMember'>,
  thread: {
    leagueId: string;
    memberOneId: string;
    memberTwoId: string;
    league: { ownerId: string };
  }
): Promise<Recipient[]> {
  const members = await tx.leagueMember.findMany({
    where: {
      leagueId: thread.leagueId,
      id: { notIn: [thread.memberOneId, thread.memberTwoId] },
      OR: [{ userId: thread.league.ownerId }, { isCoCommissioner: true }],
    },
    select: RECIPIENT_SELECT,
  });
  const managers = new Set(leagueManagerUserIds({ ownerId: thread.league.ownerId, members }));
  return members.filter((member) => managers.has(member.userId));
}

/**
 * Tells a coach how their waiver claim ended. Runs in the transaction that settles the claim, and
 * never fails it.
 */
export async function writeWaiverNotice(
  tx: Prisma.TransactionClient,
  claimId: string
): Promise<void> {
  await notifyOrSkip(tx, () => insertWaiverNotice(tx, claimId), {
    message: 'Failed to write a waiver notice',
    claimId,
  });
}

async function insertWaiverNotice(tx: Prisma.TransactionClient, claimId: string): Promise<void> {
  const claim = await tx.teamAction.findUniqueOrThrow({
    where: { id: claimId },
    select: { leagueId: true, seasonId: true, memberId: true },
  });
  const member = await tx.leagueMember.findFirst({
    where: { id: claim.memberId, leagueId: claim.leagueId },
    select: RECIPIENT_SELECT,
  });
  if (!member || !wantsNotice(member, 'waiverPush')) return;
  await tx.leagueNotification.createMany({
    data: [
      {
        leagueId: claim.leagueId,
        seasonId: claim.seasonId,
        recipientMemberId: member.id,
        kind: 'WAIVER',
        waiverClaimId: claimId,
      },
    ],
    skipDuplicates: true,
  });
}

/** What a list of notices reads for `describeMoveNotices`. */
export const MOVE_NOTICE_SELECT = {
  recipientMemberId: true,
  tradeEvent: {
    select: {
      eventType: true,
      previousStatus: true,
      nextStatus: true,
      actorMemberId: true,
      thread: {
        select: {
          id: true,
          status: true,
          memberOne: { select: { id: true, teamName: true } },
          memberTwo: { select: { id: true, teamName: true } },
          currentOffer: { select: { recipientMemberId: true } },
        },
      },
    },
  },
  waiverClaim: { select: { status: true, details: true } },
} satisfies Prisma.LeagueNotificationSelect;

type MoveNoticeRow = Prisma.LeagueNotificationGetPayload<{
  select: typeof MOVE_NOTICE_SELECT;
}> & { id: string; leagueId: string };

type TradeEvent = NonNullable<MoveNoticeRow['tradeEvent']>;

function tradeTitle(event: TradeEvent, other: string): string {
  switch (event.eventType) {
    case 'PROPOSED':
      return `${other} sent you a trade offer`;
    case 'COUNTERED':
      return `${other} sent you a counter-offer`;
    case 'ACCEPTED':
      return event.nextStatus === 'PENDING_ADMIN_REVIEW'
        ? `${other} accepted your trade. The commissioner has to approve it`
        : `${other} accepted your trade. The other coaches can vote to veto it`;
    case 'DECLINED':
      return `${other} declined your trade offer`;
    case 'WITHDRAWN':
      return `${other} withdrew their trade offer`;
    case 'REJECTED':
      return `The commissioner rejected your trade with ${other}`;
    case 'VETOED':
      return `The league vetoed your trade with ${other}`;
    case 'EXPIRED':
      return `The trade offer between you and ${other} expired`;
    case 'COMPLETED':
      if (event.previousStatus === 'OPEN') {
        return `${other} accepted your trade. The players have swapped teams`;
      }
      return event.actorMemberId
        ? `The commissioner approved your trade with ${other}. The players have swapped teams`
        : `Your trade with ${other} went through. The players have swapped teams`;
    default:
      return `Your trade with ${other} can no longer go ahead`;
  }
}

/** What a commissioner outside the trade reads. Once it is decided there is nothing left to do. */
function reviewTitle({ thread }: TradeEvent): string {
  const teams = `${thread.memberOne.teamName} and ${thread.memberTwo.teamName}`;
  return thread.status === 'PENDING_ADMIN_REVIEW'
    ? `${teams} agreed to a trade. It needs your decision`
    : `The trade between ${teams} no longer needs your decision`;
}

/** The Trades view the trade is in now, which may be a later one than the step the notice is about. */
function tradeView({ thread }: TradeEvent, recipientMemberId: string): string {
  if (thread.status === 'OPEN') {
    return thread.currentOffer?.recipientMemberId === recipientMemberId ? 'inbox' : 'sent';
  }
  return thread.status === 'PENDING_ADMIN_REVIEW' || thread.status === 'PENDING_VETO_REVIEW'
    ? 'review'
    : 'history';
}

const claimDetail = (details: Prisma.JsonValue, key: 'playerId' | 'failureReason') => {
  const value =
    details && typeof details === 'object' && !Array.isArray(details) ? details[key] : undefined;
  return typeof value === 'string' && value ? value : null;
};

/** The words and the page for each trade and waiver notice in `rows`, by notice id. */
export async function describeMoveNotices(
  rows: readonly MoveNoticeRow[]
): Promise<Map<string, { title: string; href: string }>> {
  const playerIds = rows.flatMap((row) =>
    row.waiverClaim ? (claimDetail(row.waiverClaim.details, 'playerId') ?? []) : []
  );
  const players =
    playerIds.length > 0
      ? await prisma.player.findMany({
          where: { id: { in: playerIds } },
          select: { id: true, name: true },
        })
      : [];
  const nameById = new Map(players.map(({ id, name }) => [id, name]));

  const described = new Map<string, { title: string; href: string }>();
  for (const { id, leagueId, recipientMemberId, tradeEvent, waiverClaim } of rows) {
    const league = `/leagues/${encodeURIComponent(leagueId)}`;
    if (tradeEvent) {
      const { thread } = tradeEvent;
      const inTrade = [thread.memberOne.id, thread.memberTwo.id].includes(recipientMemberId);
      const other = thread.memberOne.id === recipientMemberId ? thread.memberTwo : thread.memberOne;
      described.set(id, {
        title: inTrade ? tradeTitle(tradeEvent, other.teamName) : reviewTitle(tradeEvent),
        href: `${league}?tab=trades&tradeView=${tradeView(tradeEvent, recipientMemberId)}&tradeId=${encodeURIComponent(thread.id)}`,
      });
    } else if (waiverClaim) {
      const player = nameById.get(claimDetail(waiverClaim.details, 'playerId') ?? '') ?? 'a player';
      const reason = claimDetail(waiverClaim.details, 'failureReason')?.replace(/\.$/u, '');
      described.set(id, {
        title:
          waiverClaim.status === 'REJECTED'
            ? `Your waiver claim for ${player} missed${reason ? `: ${reason}` : ''}`
            : `You won ${player} on waivers`,
        href: `${league}?tab=waivers`,
      });
    }
  }
  return described;
}
