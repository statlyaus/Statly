import 'server-only';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';

import { buildUnsubscribePageUrl, enqueueEmailNotification } from './emailDispatcher';
import { isEmailEnabledForSettings, type LeagueEmailPreferenceKey } from './emailPreferences';
import { sendPushesNow } from './pushDispatcher';
import { enqueuePush, type PushNotice, type TradePushEventType } from './pushOutbox';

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

    const baseUrl = resolveAppBaseUrl();
    const ctaUrl = input.ctaPath
      ? `${baseUrl}${input.ctaPath.startsWith('/') ? '' : '/'}${input.ctaPath}`
      : undefined;
    const unsubscribeUrl = buildUnsubscribePageUrl({
      baseUrl,
      userId: input.userId,
      leagueId: input.leagueId,
    });

    await enqueueEmailNotification(prisma, {
      userId: input.userId,
      leagueId: input.leagueId,
      eventKey: input.eventKey,
      eventType: input.eventType,
      subject: input.subject,
      heading: input.heading,
      bodyLines: input.bodyLines,
      ctaLabel: input.ctaLabel,
      ctaUrl,
      unsubscribeUrl,
    });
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

/**
 * Queues a trade's phone notification and tries it at once. Best effort, like the emails: the trade
 * has already been saved. Never throws.
 */
async function pushTradeNotice(
  notice: Pick<PushNotice, 'leagueId' | 'userIds' | 'eventKey' | 'eventType' | 'title' | 'body'> & {
    tradeId: string;
  }
): Promise<void> {
  const { tradeId, ...rest } = notice;
  try {
    await enqueuePush(prisma, {
      ...rest,
      preferenceKey: 'tradePush',
      path: `/trades/${encodeURIComponent(tradeId)}`,
    });
    await sendPushesNow([notice.eventKey]);
  } catch (error) {
    logger.warn?.('Failed to queue a trade phone notification', {
      leagueId: notice.leagueId,
      tradeId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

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
      ctaPath: `/leagues/${encodeURIComponent(input.leagueId)}?tab=trades&tradeView=inbox`,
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

/**
 * Tells the two teams how their trade ended up, by email and on their phones. The coach who acted is
 * left out; when nobody acted (the scheduled run settled it) both hear. Never throws.
 */
export async function notifyTradeOutcome(input: {
  leagueId: string;
  tradeId: string;
  status: string;
  version: number;
  actorUserId: string | null;
  action: string | null;
}): Promise<void> {
  try {
    const trade = await prisma.leagueTradeThread.findFirst({
      where: { id: input.tradeId, leagueId: input.leagueId },
      select: {
        league: { select: { name: true } },
        memberOne: { select: { userId: true, teamName: true } },
        memberTwo: { select: { userId: true, teamName: true } },
      },
    });
    if (!trade) return;

    const parties = [trade.memberOne, trade.memberTwo];
    const copy = describeTradeOutcome({
      status: input.status,
      action: input.action,
      actorTeam:
        parties.find((party) => party.userId === input.actorUserId)?.teamName ?? 'The other coach',
      teams: `${trade.memberOne.teamName} and ${trade.memberTwo.teamName}`,
      leagueName: trade.league.name,
    });
    if (!copy) return;

    const recipients = parties.filter((party) => party.userId !== input.actorUserId);
    await Promise.all([
      ...recipients.map((recipient) =>
        enqueueLeagueEventEmail({
          leagueId: input.leagueId,
          userId: recipient.userId,
          preferenceKey: 'tradeAlerts',
          eventKey: `trade:${input.tradeId}:v${input.version}:${recipient.userId}`,
          eventType: copy.eventType,
          subject: copy.subject,
          heading: copy.heading,
          bodyLines: [copy.detail],
          ctaLabel: 'Open Trade Centre',
          ctaPath: `/leagues/${encodeURIComponent(input.leagueId)}?tab=trades`,
        })
      ),
      pushTradeNotice({
        leagueId: input.leagueId,
        tradeId: input.tradeId,
        userIds: recipients.map((recipient) => recipient.userId),
        eventKey: `trade:${input.tradeId}:v${input.version}`,
        eventType: copy.eventType,
        title: copy.heading,
        body: () => copy.detail,
      }),
    ]);
  } catch (error) {
    logger.warn?.('Failed to prepare trade outcome notifications', {
      leagueId: input.leagueId,
      tradeId: input.tradeId,
      status: input.status,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
