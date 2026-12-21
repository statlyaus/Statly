import 'server-only';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';

import { buildUnsubscribeUrl, enqueueEmailNotification } from './emailDispatcher';

export type LeagueEmailPreferenceKey =
  'tradeAlerts' | 'waiverAlerts' | 'draftReminders' | 'bloodsuckerAlerts';

function resolveAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    STATLY_FANTASY_ORIGIN
  ).replace(/\/+$/, '');
}

function readNotificationSettings(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

export function isEmailEnabledForSettings(
  rawSettings: unknown,
  preferenceKey?: LeagueEmailPreferenceKey
): boolean {
  const settings = readNotificationSettings(rawSettings);
  if (settings.emailNotifications === false) return false;
  if (preferenceKey && settings[preferenceKey] === false) return false;
  return true;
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
 * for a league member if they have not opted out of league emails. Never throws to callers.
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
      select: {
        notificationSettingsJson: true,
        user: { select: { email: true } },
      },
    });
    if (!member?.user?.email) return false;
    if (!isEmailEnabledForSettings(member.notificationSettingsJson, input.preferenceKey)) {
      return false;
    }

    const baseUrl = resolveAppBaseUrl();
    const ctaUrl = input.ctaPath
      ? `${baseUrl}${input.ctaPath.startsWith('/') ? '' : '/'}${input.ctaPath}`
      : undefined;
    const unsubscribeUrl = buildUnsubscribeUrl({
      baseUrl,
      userId: input.userId,
      leagueId: input.leagueId,
    });

    await enqueueEmailNotification(prisma, {
      userId: input.userId,
      leagueId: input.leagueId,
      eventKey: input.eventKey,
      eventType: input.eventType,
      recipientEmail: member.user.email,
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

export async function notifyTradeProposalEmail(input: {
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
  } catch (error) {
    logger.warn?.('Failed to prepare trade proposal email', {
      leagueId: input.leagueId,
      tradeId: input.tradeId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function notifyTradeActionEmail(input: {
  leagueId: string;
  tradeId: string;
  actorUserId: string;
  action: string;
  resultingStatus?: string;
}): Promise<void> {
  try {
    const trade = await prisma.leagueTradeThread.findFirst({
      where: { id: input.tradeId, leagueId: input.leagueId },
      select: {
        version: true,
        league: { select: { name: true } },
        memberOne: { select: { userId: true, teamName: true } },
        memberTwo: { select: { userId: true, teamName: true } },
      },
    });
    if (!trade) return;

    const leagueName = trade.league.name;
    const parties = [trade.memberOne, trade.memberTwo];
    const actorTeam =
      parties.find((party) => party.userId === input.actorUserId)?.teamName ?? 'A league manager';
    const recipients = parties.filter((party) => party.userId !== input.actorUserId);

    const actionLabels: Record<string, { subject: string; heading: string; detail: string }> = {
      counter: {
        subject: `${actorTeam} countered your trade in ${leagueName}`,
        heading: 'Trade counteroffer received',
        detail: `${actorTeam} sent a counteroffer in ${leagueName}.`,
      },
      accept: {
        subject: `${actorTeam} accepted your trade in ${leagueName}`,
        heading: 'Trade accepted',
        detail:
          input.resultingStatus === 'COMPLETED'
            ? `${actorTeam} accepted the trade and the rosters have been updated.`
            : `${actorTeam} accepted the trade. It is now in the league review window.`,
      },
      decline: {
        subject: `${actorTeam} declined your trade in ${leagueName}`,
        heading: 'Trade declined',
        detail: `${actorTeam} declined the trade offer in ${leagueName}.`,
      },
      approve: {
        subject: `Your trade was approved in ${leagueName}`,
        heading: 'Trade approved',
        detail: `The commissioner approved your trade in ${leagueName} and rosters have been updated.`,
      },
      reject: {
        subject: `Your trade was rejected in ${leagueName}`,
        heading: 'Trade rejected',
        detail: `The commissioner rejected your trade in ${leagueName}.`,
      },
      veto: {
        subject: `Trade veto update in ${leagueName}`,
        heading: 'Trade vetoed',
        detail: `Your trade in ${leagueName} has been vetoed.`,
      },
    };

    const copy = actionLabels[input.action];
    if (!copy) return;

    await Promise.all(
      recipients.map((recipient) =>
        enqueueLeagueEventEmail({
          leagueId: input.leagueId,
          userId: recipient.userId,
          preferenceKey: 'tradeAlerts',
          eventKey: `trade:${input.action}:${input.tradeId}:v${trade.version}:${recipient.userId}`,
          eventType: `TRADE_${input.action.toUpperCase()}`,
          subject: copy.subject,
          heading: copy.heading,
          bodyLines: [copy.detail],
          ctaLabel: 'Open Trade Centre',
          ctaPath: `/leagues/${encodeURIComponent(input.leagueId)}?tab=trades`,
        })
      )
    );
  } catch (error) {
    logger.warn?.('Failed to prepare trade action email', {
      leagueId: input.leagueId,
      tradeId: input.tradeId,
      action: input.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
