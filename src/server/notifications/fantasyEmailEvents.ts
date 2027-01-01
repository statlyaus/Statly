import type { Prisma } from '@prisma/client';

import { formatLeagueDayAndTime } from '@/lib/leagueTime';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { listTradeReviewers } from '@/server/leagues/moveNotices';

import {
  buildUnsubscribePageUrl,
  enqueueEmailNotification,
  type EnqueueEmailNotificationInput,
} from './emailOutbox';
import { isEmailEnabledForSettings, type LeagueEmailPreferenceKey } from './emailPreferences';
import { sendPushesNow } from './pushDispatcher';
import { enqueuePush, notifyOrSkip, type PushNotice, type TradePushEventType } from './pushOutbox';

// No `server-only` import: the waiver run imports this, and the browser-test fixtures load the
// waiver run outside Next.

function resolveAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    STATLY_FANTASY_ORIGIN
  ).replace(/\/+$/, '');
}

export interface EnqueueLeagueEventEmailInput {
  leagueId: string;
  userId: string;
  preferenceKey?: LeagueEmailPreferenceKey;
  eventKey: string;
  eventType: string;
  subject: string;
  heading: string;
  bodyLines: readonly string[];
  ctaLabel?: string;
  ctaPath?: string;
}

/** The email row for a league event, with its links made absolute. */
function buildLeagueEventEmail(input: EnqueueLeagueEventEmailInput): EnqueueEmailNotificationInput {
  const { preferenceKey: _preferenceKey, ctaPath, ...email } = input;
  const baseUrl = resolveAppBaseUrl();
  return {
    ...email,
    ctaUrl: ctaPath ? `${baseUrl}${ctaPath.startsWith('/') ? '' : '/'}${ctaPath}` : undefined,
    unsubscribeUrl: buildUnsubscribePageUrl({
      baseUrl,
      userId: input.userId,
      leagueId: input.leagueId,
    }),
  };
}

/**
 * Preference-aware, best-effort helper that enqueues a durable email row in `NotificationDelivery`
 * for a league member if they have not opted out of league emails. The address is looked up when the
 * row is sent, not here. Never throws to callers.
 */
export async function enqueueLeagueEventEmail(
  input: EnqueueLeagueEventEmailInput
): Promise<boolean> {
  try {
    const member = await prisma.leagueMember.findFirst({
      where: {
        leagueId: input.leagueId,
        userId: input.userId,
        isActive: true,
      },
      select: { notificationSettingsJson: true },
    });
    if (!member) return false;
    if (!isEmailEnabledForSettings(member.notificationSettingsJson, input.preferenceKey)) {
      return false;
    }

    await enqueueEmailNotification(prisma, buildLeagueEventEmail(input));
    return true;
  } catch (error) {
    logger.warn?.('Failed to enqueue league event email', {
      leagueId: input.leagueId,
      userId: input.userId,
      eventType: input.eventType,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

type TradePushNotice = Pick<
  PushNotice,
  'leagueId' | 'userIds' | 'eventKey' | 'eventType' | 'title' | 'body'
> & { tradeId: string };

const tradePush = ({ tradeId, ...notice }: TradePushNotice): PushNotice => ({
  ...notice,
  preferenceKey: 'tradePush',
  path: `/trades/${encodeURIComponent(tradeId)}`,
});

/**
 * Queues a trade's phone notification and tries it at once. Best effort, like the emails: the trade
 * has already been saved. Never throws.
 */
async function pushTradeNotice(notice: TradePushNotice): Promise<void> {
  try {
    await enqueuePush(prisma, tradePush(notice));
    await sendPushesNow([notice.eventKey]);
  } catch (error) {
    logger.warn?.('Failed to queue a trade phone notification', {
      leagueId: notice.leagueId,
      tradeId: notice.tradeId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** The site's page for one trade. */
const tradePath = (leagueId: string, tradeId: string) =>
  `/leagues/${encodeURIComponent(leagueId)}?tab=trades&tradeId=${encodeURIComponent(tradeId)}`;

/** Tells a coach about a new trade offer, by email and on their phone. Never throws. */
export async function notifyTradeProposal(input: {
  leagueId: string;
  tradeId: string;
  proposerUserId: string;
  recipientMemberId: string;
}): Promise<void> {
  try {
    const [league, recipient, proposer] = await Promise.all([
      prisma.league.findUnique({ where: { id: input.leagueId }, select: { name: true } }),
      prisma.leagueMember.findFirst({
        where: { id: input.recipientMemberId, leagueId: input.leagueId, isActive: true },
        select: { userId: true },
      }),
      prisma.leagueMember.findFirst({
        where: { userId: input.proposerUserId, leagueId: input.leagueId },
        select: { teamName: true },
      }),
    ]);
    if (!recipient?.userId || recipient.userId === input.proposerUserId) return;

    const leagueName = league?.name ?? 'your AFL Fantasy league';
    const proposerTeam = proposer?.teamName ?? 'Another coach';
    await enqueueLeagueEventEmail({
      leagueId: input.leagueId,
      userId: recipient.userId,
      preferenceKey: 'tradeAlerts',
      eventKey: `trade:proposed:${input.tradeId}`,
      eventType: 'TRADE_PROPOSED',
      subject: `${proposerTeam} sent you a trade offer in ${leagueName}`,
      heading: 'New trade offer',
      bodyLines: [
        `${proposerTeam} has proposed a trade with your team in ${leagueName}.`,
        'Review the players involved to accept, counter, or decline before the offer expires.',
      ],
      ctaLabel: 'Review trade offer',
      ctaPath: tradePath(input.leagueId, input.tradeId),
    });
    await pushTradeNotice({
      leagueId: input.leagueId,
      tradeId: input.tradeId,
      userIds: [recipient.userId],
      eventKey: `trade:proposed:${input.tradeId}`,
      eventType: 'TRADE_PROPOSED',
      title: 'New trade offer',
      body: ({ league }) => `${proposerTeam} sent you a trade offer in ${league}.`,
    });
  } catch (error) {
    logger.warn?.('Failed to prepare trade proposal notifications', {
      leagueId: input.leagueId,
      tradeId: input.tradeId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

interface TradeOutcomeCopy {
  eventType: TradePushEventType;
  subject: string;
  heading: string;
  detail: string;
}

/**
 * What the notice says comes from where the trade ended up, not from the button that was pressed: an
 * accept can find the trade no longer possible, and one veto vote may change nothing. Returns null
 * when there is nothing to tell the two teams.
 */
function describeTradeOutcome(input: {
  status: string;
  action: string | null;
  actorTeam: string;
  teams: string;
  leagueName: string;
}): TradeOutcomeCopy | null {
  const { status, action, actorTeam, teams, leagueName } = input;
  switch (status) {
    case 'INVALIDATED':
      return {
        eventType: 'TRADE_INVALIDATED',
        subject: `Your trade fell through in ${leagueName}`,
        heading: 'Trade fell through',
        detail: `The trade between ${teams} can no longer go ahead. No players moved.`,
      };
    case 'EXPIRED':
      return {
        eventType: 'TRADE_EXPIRED',
        subject: `Your trade offer expired in ${leagueName}`,
        heading: 'Trade offer expired',
        detail: `The trade offer between ${teams} ran out of time. No players moved.`,
      };
    case 'VETOED':
      return {
        eventType: 'TRADE_VETOED',
        subject: `Your trade was vetoed in ${leagueName}`,
        heading: 'Trade vetoed',
        detail: `The league voted down the trade between ${teams}. No players moved.`,
      };
    case 'WITHDRAWN':
      return {
        eventType: 'TRADE_WITHDRAWN',
        subject: `${actorTeam} withdrew their trade offer in ${leagueName}`,
        heading: 'Trade offer withdrawn',
        detail: `${actorTeam} took back the trade offer they sent you.`,
      };
    case 'DECLINED':
      return {
        eventType: 'TRADE_DECLINED',
        subject: `${actorTeam} declined your trade in ${leagueName}`,
        heading: 'Trade declined',
        detail: `${actorTeam} declined your trade offer.`,
      };
    case 'REJECTED':
      return {
        eventType: 'TRADE_REJECTED',
        subject: `Your trade was rejected in ${leagueName}`,
        heading: 'Trade rejected',
        detail: `The commissioner rejected the trade between ${teams}. No players moved.`,
      };
    case 'COMPLETED':
      if (action === 'accept') {
        return {
          eventType: 'TRADE_COMPLETED',
          subject: `${actorTeam} accepted your trade in ${leagueName}`,
          heading: 'Trade accepted',
          detail: `${actorTeam} accepted your trade and the players have swapped teams.`,
        };
      }
      if (action === 'approve') {
        return {
          eventType: 'TRADE_COMPLETED',
          subject: `Your trade was approved in ${leagueName}`,
          heading: 'Trade approved',
          detail: `The commissioner approved the trade between ${teams} and the players have swapped teams.`,
        };
      }
      return {
        eventType: 'TRADE_COMPLETED',
        subject: `Your trade went through in ${leagueName}`,
        heading: 'Trade complete',
        detail: `The review is over for the trade between ${teams} and the players have swapped teams.`,
      };
    case 'PENDING_ADMIN_REVIEW':
    case 'PENDING_VETO_REVIEW':
      if (action !== 'accept') return null;
      return {
        eventType: 'TRADE_ACCEPTED',
        subject: `${actorTeam} accepted your trade in ${leagueName}`,
        heading: 'Trade accepted',
        detail:
          status === 'PENDING_ADMIN_REVIEW'
            ? `${actorTeam} accepted your trade. The commissioner has to approve it before the players move.`
            : `${actorTeam} accepted your trade. The other coaches can vote to veto it before the players move.`,
      };
    case 'OPEN':
      if (action !== 'counter') return null;
      return {
        eventType: 'TRADE_COUNTERED',
        subject: `${actorTeam} countered your trade in ${leagueName}`,
        heading: 'New counter-offer',
        detail: `${actorTeam} sent you a counter-offer.`,
      };
    default:
      return null;
  }
}

interface TradeOutcomeInput {
  leagueId: string;
  tradeId: string;
  status: string;
  version: number;
  actorUserId: string | null;
  action: string | null;
}

const PARTY_SELECT = {
  id: true,
  userId: true,
  teamName: true,
  isActive: true,
  status: true,
  notificationSettingsJson: true,
} satisfies Prisma.LeagueMemberSelect;

const TRADE_SELECT = {
  leagueId: true,
  memberOneId: true,
  memberTwoId: true,
  reviewEndsAt: true,
  league: {
    select: { name: true, ownerId: true, settings: { select: { timeZone: true } } },
  },
  memberOne: { select: PARTY_SELECT },
  memberTwo: { select: PARTY_SELECT },
} satisfies Prisma.LeagueTradeThreadSelect;

type OutcomeTrade = Prisma.LeagueTradeThreadGetPayload<{ select: typeof TRADE_SELECT }>;

interface TradeMessage<Recipient extends { userId: string }> {
  /** Unique to this step of the trade, so telling the same coach twice sends once. */
  eventKey: string;
  copy: TradeOutcomeCopy;
  recipients: Recipient[];
}

const teamNames = (trade: OutcomeTrade) =>
  `${trade.memberOne.teamName} and ${trade.memberTwo.teamName}`;

/** What the two teams are told, and which of them, or null when there is nothing to tell. */
function describePartyMessage(
  trade: OutcomeTrade,
  input: TradeOutcomeInput
): TradeMessage<OutcomeTrade['memberOne']> | null {
  const parties = [trade.memberOne, trade.memberTwo];
  const copy = describeTradeOutcome({
    status: input.status,
    action: input.action,
    actorTeam:
      parties.find((party) => party.userId === input.actorUserId)?.teamName ?? 'The other coach',
    teams: teamNames(trade),
    leagueName: trade.league.name,
  });
  return (
    copy && {
      eventKey: `trade:${input.tradeId}:v${input.version}`,
      copy,
      recipients: parties.filter((party) => party.userId !== input.actorUserId),
    }
  );
}

/** What the commissioners are told when an accepted trade starts to wait for their decision. */
async function describeReviewMessage(
  trade: OutcomeTrade,
  input: TradeOutcomeInput
): Promise<TradeMessage<{ userId: string }> | null> {
  if (input.status !== 'PENDING_ADMIN_REVIEW' || input.action !== 'accept') return null;
  const ends =
    trade.reviewEndsAt &&
    formatLeagueDayAndTime(trade.reviewEndsAt, trade.league.settings?.timeZone);
  return {
    eventKey: `trade:${input.tradeId}:v${input.version}:review`,
    copy: {
      eventType: 'TRADE_ACCEPTED',
      subject: `A trade needs your decision in ${trade.league.name}`,
      heading: 'Trade to review',
      detail: `${teamNames(trade)} agreed to a trade. Approve or reject it${ends ? ` by ${ends}. If you do neither, it goes through` : ''}.`,
    },
    recipients: await listTradeReviewers(prisma, trade),
  };
}

const tradeOutcomeEmail = (
  input: TradeOutcomeInput,
  { eventKey, copy }: TradeMessage<{ userId: string }>,
  userId: string
): EnqueueLeagueEventEmailInput => ({
  leagueId: input.leagueId,
  userId,
  preferenceKey: 'tradeAlerts',
  eventKey: `${eventKey}:${userId}`,
  eventType: copy.eventType,
  subject: copy.subject,
  heading: copy.heading,
  bodyLines: [copy.detail],
  ctaLabel: 'Open trade',
  ctaPath: tradePath(input.leagueId, input.tradeId),
});

const tradeOutcomePush = (
  input: TradeOutcomeInput,
  { eventKey, copy, recipients }: TradeMessage<{ userId: string }>
): TradePushNotice => ({
  leagueId: input.leagueId,
  tradeId: input.tradeId,
  userIds: recipients.map(({ userId }) => userId),
  eventKey,
  eventType: copy.eventType,
  title: copy.heading,
  body: () => copy.detail,
});

/**
 * Tells the two teams how their trade ended up, by email and on their phones, and the commissioners
 * when it now waits for them. The coach who acted is left out; when nobody acted (the scheduled run
 * settled it) both teams hear. Never throws.
 */
export async function notifyTradeOutcome(input: TradeOutcomeInput): Promise<void> {
  try {
    const trade = await prisma.leagueTradeThread.findFirst({
      where: { id: input.tradeId, leagueId: input.leagueId },
      select: TRADE_SELECT,
    });
    if (!trade) return;

    const messages = [
      describePartyMessage(trade, input),
      await describeReviewMessage(trade, input),
    ].filter((message) => message !== null);
    await Promise.all(
      messages.flatMap((message) => [
        ...message.recipients.map(({ userId }) =>
          enqueueLeagueEventEmail(tradeOutcomeEmail(input, message, userId))
        ),
        pushTradeNotice(tradeOutcomePush(input, message)),
      ])
    );
  } catch (error) {
    logger.warn?.('Failed to prepare trade outcome notifications', {
      leagueId: input.leagueId,
      tradeId: input.tradeId,
      status: input.status,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * `notifyTradeOutcome` for a trade that another change closed, such as a dropped player. Queues the
 * messages in that change's transaction, for the scheduled run to send, and never fails it. Each
 * step has its own savepoint and every query waits for the last one: a query still running when a
 * savepoint is rolled back could end the transaction.
 */
export async function queueTradeOutcome(
  tx: Prisma.TransactionClient,
  input: Pick<TradeOutcomeInput, 'leagueId' | 'tradeId' | 'status' | 'version'>
): Promise<void> {
  const outcome = { ...input, actorUserId: null, action: null };
  const failure = { leagueId: input.leagueId, tradeId: input.tradeId };
  let message: ReturnType<typeof describePartyMessage> = null;

  await notifyOrSkip(
    tx,
    async () => {
      const trade = await tx.leagueTradeThread.findFirstOrThrow({
        where: { id: input.tradeId, leagueId: input.leagueId },
        select: TRADE_SELECT,
      });
      message = describePartyMessage(trade, outcome);
      if (message) await enqueuePush(tx, tradePush(tradeOutcomePush(outcome, message)));
    },
    { message: 'Failed to queue phone notifications for a closed trade', ...failure }
  );
  await notifyOrSkip(
    tx,
    async () => {
      for (const party of message?.recipients ?? []) {
        if (!message || !isActivePrismaMembership(party)) continue;
        if (!isEmailEnabledForSettings(party.notificationSettingsJson, 'tradeAlerts')) continue;
        await enqueueEmailNotification(
          tx,
          buildLeagueEventEmail(tradeOutcomeEmail(outcome, message, party.userId))
        );
      }
    },
    { message: 'Failed to queue emails for a closed trade', ...failure }
  );
}
