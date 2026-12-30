// No 'server-only' here: the draft worker imports this module outside Next.js.
import type { Prisma } from '@prisma/client';

import { logger } from '@/lib/logger';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';

/** The switches in Team settings that turn a kind of phone notification off. */
export type LeaguePushPreferenceKey =
  'tradePush' | 'waiverPush' | 'draftReminder' | 'lineupReminder';

export type PushEventType =
  | 'DIRECT_MESSAGE'
  | 'MENTION'
  | 'REPLY'
  | 'ANNOUNCEMENT'
  | 'DRAFT_ON_THE_CLOCK'
  | 'DRAFT_REMINDER'
  | 'LINEUP_REMINDER'
  | 'WAIVER_SUCCESSFUL'
  | 'WAIVER_FAILED'
  | TradePushEventType;

export type TradePushEventType =
  | 'TRADE_PROPOSED'
  | 'TRADE_COUNTERED'
  | 'TRADE_ACCEPTED'
  | 'TRADE_COMPLETED'
  | 'TRADE_DECLINED'
  | 'TRADE_REJECTED'
  | 'TRADE_WITHDRAWN'
  | 'TRADE_VETOED'
  | 'TRADE_EXPIRED'
  | 'TRADE_INVALIDATED';

export interface PushNotice {
  leagueId: string;
  /** Who to tell. Coaches with no phone signed in to the app get no row. */
  userIds: readonly string[];
  /** The Team settings switch to honour. The social switches are checked by the caller. */
  preferenceKey?: LeaguePushPreferenceKey;
  /** Unique per coach: queueing the same event twice tells them once. */
  eventKey: string;
  eventType: PushEventType;
  title: string;
  /** Called only when somebody is being told, so it may look up what else it needs. */
  body: (names: { league: string; actor: string }) => string | Promise<string>;
  /** The member whose team name `body` is given as `actor`. */
  actorMemberId?: string;
  /** The app route a tap opens. */
  path: string;
}

type PushClient = Pick<
  Prisma.TransactionClient,
  'league' | 'leagueMember' | 'notificationDelivery' | 'pushDevice'
>;

export const directMessagePushKey = (messageId: string) => `dm:${messageId}`;
export const mentionPushKey = (messageId: string) => `mention:${messageId}`;
export const replyPushKey = (replyId: string) => `reply:${replyId}`;
export const announcementPushKey = (postId: string) => `announcement:${postId}`;
export const waiverPushKey = (claimId: string) => `waiver:${claimId}`;
/** One per pick, so a clock repair does not tell the same coach again. Resuming a draft may. */
export const onTheClockPushKey = (draftId: string, pick: number) =>
  `draft:${draftId}:on-the-clock:${pick}`;
export const pickUndonePushKey = (draftId: string, schedulingVersion: number) =>
  `draft:${draftId}:pick-undone:${schedulingVersion}`;

/** Which draft and turn a key from the two above is about, or null for any other key. */
export function parseDraftTurnPushKey(
  eventKey: string
): { draftId: string; pick?: number; schedulingVersion?: number } | null {
  const match = /^draft:(.+):(on-the-clock|pick-undone):(\d+)$/.exec(eventKey);
  if (!match) return null;
  const [, draftId, kind, number] = match;
  return kind === 'on-the-clock'
    ? { draftId, pick: Number(number) }
    : { draftId, schedulingVersion: Number(number) };
}

export function isPushEnabledForSettings(settings: unknown, key: LeaguePushPreferenceKey): boolean {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return true;
  return (settings as Record<string, unknown>)[key] !== false;
}

async function filterByPreference(
  client: PushClient,
  leagueId: string,
  userIds: readonly string[],
  key: LeaguePushPreferenceKey
): Promise<string[]> {
  const members = await client.leagueMember.findMany({
    where: { leagueId, userId: { in: [...userIds] } },
    select: { userId: true, isActive: true, status: true, notificationSettingsJson: true },
  });
  return members
    .filter(
      (member) =>
        isActivePrismaMembership(member) &&
        isPushEnabledForSettings(member.notificationSettingsJson, key)
    )
    .map((member) => member.userId);
}

/**
 * Queues one phone notification per coach who has the app. Call it inside the transaction that
 * writes the event, so a notification exists only for something that happened, then
 * `sendPushesNow` once that has committed.
 */
export async function enqueuePush(client: PushClient, notice: PushNotice): Promise<void> {
  if (notice.userIds.length === 0) return;
  const devices = await client.pushDevice.findMany({
    where: { userId: { in: [...notice.userIds] } },
    select: { userId: true },
    distinct: ['userId'],
  });
  let userIds = devices.map((device) => device.userId);
  if (userIds.length > 0 && notice.preferenceKey) {
    userIds = await filterByPreference(client, notice.leagueId, userIds, notice.preferenceKey);
  }
  if (userIds.length === 0) return;

  const league = await client.league.findUnique({
    where: { id: notice.leagueId },
    select: {
      name: true,
      members: { where: { id: notice.actorMemberId ?? '' }, select: { teamName: true } },
    },
  });
  const body = await notice.body({
    league: league?.name ?? 'your league',
    actor: league?.members[0]?.teamName ?? 'A coach',
  });
  await client.notificationDelivery.createMany({
    data: userIds.map((userId) => ({
      userId,
      leagueId: notice.leagueId,
      eventKey: notice.eventKey,
      eventType: notice.eventType,
      channel: 'PUSH' as const,
      subject: notice.title,
      textBody: body,
      path: notice.path,
    })),
    skipDuplicates: true,
  });
}

/**
 * Tells somebody about a change in the transaction that makes it, which must go through whether or
 * not the telling works. PostgreSQL ends a transaction at its first error, so a savepoint is what
 * keeps the change.
 */
export async function notifyOrSkip(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  write: () => Promise<void>,
  failure: { message: string; [detail: string]: unknown }
): Promise<void> {
  let hasSavepoint = false;
  try {
    await tx.$executeRaw`SAVEPOINT notify`;
    hasSavepoint = true;
    await write();
  } catch (error) {
    if (hasSavepoint) await tx.$executeRaw`ROLLBACK TO SAVEPOINT notify`;
    const { message, ...details } = failure;
    logger.warn(message, {
      ...details,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** `enqueuePush` for a transaction that must go through whatever happens here, such as a draft pick. */
export async function enqueuePushOrSkip(
  tx: PushClient & Pick<Prisma.TransactionClient, '$executeRaw'>,
  notice: PushNotice
): Promise<void> {
  await notifyOrSkip(tx, () => enqueuePush(tx, notice), {
    message: 'Failed to queue a phone notification',
    leagueId: notice.leagueId,
    eventKey: notice.eventKey,
  });
}
