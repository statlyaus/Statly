// No 'server-only' here: the draft worker imports this module outside Next.js.
import {
  DraftStatus,
  type NotificationDelivery,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma as sharedPrisma } from '@/lib/prisma';

import {
  EXPO_MAX_MESSAGES,
  ExpoRequestRefusedError,
  getExpoReceipts,
  sendExpoMessages,
  type ExpoPushMessage,
  type ExpoPushOptions,
  type ExpoPushOutcome,
} from './expoPush';
import { parseDraftTurnPushKey, type PushEventType } from './pushOutbox';

export const MAX_PUSH_DELIVERY_ATTEMPTS = 3;
/** Longer than a send can take, so a row still being sent is not picked up again. */
export const PUSH_RETRY_DELAY_MS = 60 * 1000;
export const MAX_PUSH_AGE_MS = 60 * 60 * 1000;
/** Expo asks for receipts to be read after 15 minutes, and keeps them for 24 hours. */
export const PUSH_RECEIPT_DELAY_MS = 15 * 60 * 1000;
const PUSH_RECEIPT_LIFE_MS = 24 * 60 * 60 * 1000;
/** `sendPushesNow` only looks for rows its own request has just queued. */
const SEND_NOW_WINDOW_MS = 2 * 60 * 1000;
/** How long a phone that is off may still be sent a notification that has not gone stale. */
const PUSH_TTL_SECONDS = 24 * 60 * 60;

const ON_THE_CLOCK: PushEventType = 'DRAFT_ON_THE_CLOCK';
const LINEUP_REMINDER: PushEventType = 'LINEUP_REMINDER';

/** The channels the app creates in `mobile/src/push/device.ts`: Android drops an id it lacks. */
type AndroidChannel = 'drafts' | 'lineups' | 'trades' | 'chat';

const ANDROID_CHANNELS: Record<PushEventType, AndroidChannel> = {
  DRAFT_ON_THE_CLOCK: 'drafts',
  DRAFT_REMINDER: 'drafts',
  LINEUP_REMINDER: 'lineups',
  TRADE_PROPOSED: 'trades',
  TRADE_COUNTERED: 'trades',
  TRADE_ACCEPTED: 'trades',
  TRADE_COMPLETED: 'trades',
  TRADE_DECLINED: 'trades',
  TRADE_REJECTED: 'trades',
  TRADE_WITHDRAWN: 'trades',
  TRADE_VETOED: 'trades',
  TRADE_EXPIRED: 'trades',
  TRADE_INVALIDATED: 'trades',
  WAIVER_SUCCESSFUL: 'trades',
  WAIVER_FAILED: 'trades',
  DIRECT_MESSAGE: 'chat',
  MENTION: 'chat',
  REPLY: 'chat',
  ANNOUNCEMENT: 'chat',
};

type PushPrisma = Pick<PrismaClient, 'draft' | 'notificationDelivery' | 'pushDevice'>;

export interface PushDispatchOptions extends ExpoPushOptions {
  limit?: number;
  now?: Date;
}

export interface PushDispatchResult {
  checked: number;
  sent: number;
  failed: number;
  skipped: number;
}

/** A row this run has claimed, with the phones it goes to. */
interface ClaimedPush {
  row: NotificationDelivery;
  attempts: number;
  devices: Array<{ id: string; token: string }>;
  /** When the news is over, so a phone that is off until then is not told. */
  expiresAt: Date;
}

const isError = (
  outcome: ExpoPushOutcome
): outcome is Extract<ExpoPushOutcome, { status: 'error' }> => outcome.status === 'error';

const errorCode = (outcome: Extract<ExpoPushOutcome, { status: 'error' }>) =>
  outcome.details?.error ?? 'Expo refused the message';

/**
 * When each row stops being news, or null for a turn at the draft that has already passed. A turn
 * lasts as long as its clock, which may be a minute or a day, so the draft itself is what says. A
 * lineup reminder may come only an hour before the lock.
 */
async function resolveExpiries(
  prisma: PushPrisma,
  rows: readonly NotificationDelivery[],
  now: Date
): Promise<Map<string, Date | null>> {
  const turns = new Map(
    rows
      .filter((row) => row.eventType === ON_THE_CLOCK)
      .map((row) => [row.id, parseDraftTurnPushKey(row.eventKey)])
  );
  const draftIds = [...new Set([...turns.values()].flatMap((turn) => turn?.draftId ?? []))];
  const drafts = draftIds.length
    ? await prisma.draft.findMany({
        where: { id: { in: draftIds } },
        select: {
          id: true,
          status: true,
          currentPick: true,
          pickDeadlineAt: true,
          schedulingVersion: true,
        },
      })
    : [];
  const after = (from: Date, ms: number) => new Date(from.getTime() + ms);
  return new Map(
    rows.map((row) => {
      if (row.eventType === LINEUP_REMINDER) return [row.id, after(row.createdAt, MAX_PUSH_AGE_MS)];
      if (row.eventType !== ON_THE_CLOCK) return [row.id, after(now, PUSH_TTL_SECONDS * 1000)];
      const turn = turns.get(row.id);
      const draft = drafts.find(({ id }) => id === turn?.draftId);
      if (!turn || !draft) return [row.id, null];
      if (turn.pick === undefined) {
        const current = draft.schedulingVersion === turn.schedulingVersion;
        return [row.id, current ? after(row.createdAt, MAX_PUSH_AGE_MS) : null];
      }
      const current = draft.status === DraftStatus.LIVE && draft.currentPick === turn.pick;
      const deadline = draft.pickDeadlineAt;
      return [row.id, current && deadline && deadline > now ? deadline : null];
    })
  );
}

function toMessage({ row, expiresAt }: ClaimedPush, token: string, now: Date): ExpoPushMessage {
  const ttl = Math.min(PUSH_TTL_SECONDS, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));
  return {
    to: token,
    title: row.subject,
    body: row.textBody,
    data: {
      ...(row.path ? { path: row.path } : {}),
      ...(row.leagueId ? { leagueId: row.leagueId } : {}),
    },
    // `enqueuePush` is the only writer of these rows, so the type is always one of the map's.
    channelId: ANDROID_CHANNELS[row.eventType as PushEventType],
    sound: 'default',
    priority: 'high',
    ttl: Math.max(1, ttl),
    // A retry after a lost answer replaces the first notification instead of buzzing twice.
    collapseId: row.id,
    tag: row.id,
  };
}

/** Requests of at most `EXPO_MAX_MESSAGES` messages, one coach's phones always together. */
function toRequests(claimed: readonly ClaimedPush[]): ClaimedPush[][] {
  const requests: ClaimedPush[][] = [];
  let size = Infinity;
  for (const push of claimed) {
    if (size + push.devices.length > EXPO_MAX_MESSAGES) {
      requests.push([]);
      size = 0;
    }
    requests[requests.length - 1].push(push);
    size += push.devices.length;
  }
  return requests;
}

/**
 * Records how a claimed row ended. The attempt count is part of the match, so a send that outlives
 * its claim cannot overwrite what a later attempt recorded.
 */
async function settle(
  prisma: PushPrisma,
  push: Pick<ClaimedPush, 'row' | 'attempts'>,
  data: Prisma.NotificationDeliveryUpdateManyMutationInput
): Promise<void> {
  await prisma.notificationDelivery.updateMany({
    where: { id: push.row.id, attempts: push.attempts, status: { not: 'SENT' } },
    data,
  });
}

/** A phone that signed in again after `before` has a live token, whatever Expo said earlier. */
async function removeDeadDevices(prisma: PushPrisma, ids: string[], before: Date): Promise<void> {
  if (ids.length === 0) return;
  await prisma.pushDevice.deleteMany({ where: { id: { in: ids }, lastSeenAt: { lte: before } } });
}

/** Records one coach's tickets. One phone reached is enough: a retry would tell that phone twice. */
async function settleTickets(
  prisma: PushPrisma,
  push: ClaimedPush,
  tickets: readonly ExpoPushOutcome[],
  now: Date
): Promise<keyof Omit<PushDispatchResult, 'checked'>> {
  const deviceByTicket: Record<string, string> = {};
  const deadDeviceIds: string[] = [];
  let reached = false;
  let failure: string | null = null;
  for (const [index, ticket] of tickets.entries()) {
    const device = push.devices[index];
    if (!isError(ticket)) {
      reached = true;
      if (ticket.id) deviceByTicket[ticket.id] = device.id;
    } else if (ticket.details?.error === 'DeviceNotRegistered') {
      deadDeviceIds.push(device.id);
    } else {
      failure = errorCode(ticket);
    }
  }
  await removeDeadDevices(prisma, deadDeviceIds, now);

  if (reached) {
    await settle(prisma, push, {
      status: 'SENT',
      sentAt: now,
      providerMessageId: JSON.stringify(deviceByTicket),
      lastError: failure,
    });
    return 'sent';
  }
  if (failure) {
    await settle(prisma, push, { status: 'FAILED', lastError: failure });
    return 'failed';
  }
  await settle(prisma, push, { status: 'SKIPPED', lastError: 'No phone signed in to the app' });
  return 'skipped';
}

async function sendRequest(
  prisma: PushPrisma,
  request: readonly ClaimedPush[],
  now: Date,
  options: ExpoPushOptions,
  result: PushDispatchResult
): Promise<void> {
  let tickets: ExpoPushOutcome[];
  try {
    tickets = await sendExpoMessages(
      request.flatMap((push) => push.devices.map(({ token }) => toMessage(push, token, now))),
      options
    );
  } catch (error) {
    // One token from another app makes Expo refuse everything sent with it, so each coach goes alone.
    if (error instanceof ExpoRequestRefusedError && request.length > 1) {
      for (const push of request) await sendRequest(prisma, [push], now, options, result);
      return;
    }
    const lastError = error instanceof Error ? error.message : String(error);
    for (const push of request) await settle(prisma, push, { status: 'FAILED', lastError });
    result.failed += request.length;
    return;
  }

  let next = 0;
  for (const push of request) {
    const own = tickets.slice(next, next + push.devices.length);
    next += push.devices.length;
    result[await settleTickets(prisma, push, own, now)] += 1;
  }
}

/** Claims the given rows by counting the attempt, so two runs at once never both send one. */
async function claimAndSend(
  prisma: PushPrisma,
  rows: readonly NotificationDelivery[],
  now: Date,
  options: ExpoPushOptions
): Promise<PushDispatchResult> {
  const result: PushDispatchResult = { checked: rows.length, sent: 0, failed: 0, skipped: 0 };
  if (rows.length === 0) return result;

  const devices = await prisma.pushDevice.findMany({
    where: { userId: { in: [...new Set(rows.map((row) => row.userId))] } },
    select: { id: true, userId: true, token: true },
  });
  const expiries = await resolveExpiries(prisma, rows, now);
  const claimed: ClaimedPush[] = [];
  for (const row of rows) {
    const attempts = row.attempts + 1;
    const { count } = await prisma.notificationDelivery.updateMany({
      where: { id: row.id, status: row.status, attempts: row.attempts },
      data: { attempts },
    });
    if (count === 0) continue;
    const expiresAt = expiries.get(row.id);
    if (!expiresAt) {
      await settle(
        prisma,
        { row, attempts },
        { status: 'SKIPPED', lastError: 'The turn has passed' }
      );
      result.skipped += 1;
      continue;
    }
    const push = {
      row,
      attempts,
      devices: devices.filter(({ userId }) => userId === row.userId),
      expiresAt,
    };
    if (push.devices.length > 0) {
      claimed.push(push);
    } else {
      await settle(prisma, push, { status: 'SKIPPED', lastError: 'No phone signed in to the app' });
      result.skipped += 1;
    }
  }
  for (const request of toRequests(claimed)) {
    await sendRequest(prisma, request, now, options, result);
  }
  return result;
}

/**
 * Sends the queued phone notifications that are due, for the scheduled run. A stale one is SKIPPED
 * first; a failed send is retried up to `MAX_PUSH_DELIVERY_ATTEMPTS`, at least
 * `PUSH_RETRY_DELAY_MS` apart.
 */
export async function dispatchPendingPushNotifications(
  prisma: PushPrisma,
  options: PushDispatchOptions = {}
): Promise<PushDispatchResult> {
  const now = options.now ?? new Date();
  const olderThan = (ms: number) => ({ lt: new Date(now.getTime() - ms) });

  // A row whose run stopped mid-send stays PENDING with its attempt counted.
  const expired = await prisma.notificationDelivery.updateMany({
    where: {
      channel: 'PUSH',
      AND: [
        {
          OR: [
            { status: 'PENDING' },
            { status: 'FAILED', attempts: { lt: MAX_PUSH_DELIVERY_ATTEMPTS } },
          ],
        },
        {
          // A turn may last for hours, so `resolveExpiries` judges those by the draft's own clock.
          OR: [
            { eventType: { not: ON_THE_CLOCK }, createdAt: olderThan(MAX_PUSH_AGE_MS) },
            { createdAt: olderThan(PUSH_TTL_SECONDS * 1000) },
          ],
        },
      ],
    },
    data: { status: 'SKIPPED', lastError: 'Too old to send' },
  });

  const rows = await prisma.notificationDelivery.findMany({
    where: {
      channel: 'PUSH',
      status: { in: ['PENDING', 'FAILED'] },
      attempts: { lt: MAX_PUSH_DELIVERY_ATTEMPTS },
      OR: [{ attempts: 0 }, { updatedAt: olderThan(PUSH_RETRY_DELAY_MS) }],
    },
    orderBy: [{ createdAt: 'asc' }],
    take: options.limit ?? 100,
  });
  const result = await claimAndSend(prisma, rows, now, options);
  return {
    ...result,
    checked: result.checked + expired.count,
    skipped: result.skipped + expired.count,
  };
}

/**
 * Reads what became of the notifications sent at least `PUSH_RECEIPT_DELAY_MS` ago. This is where
 * Expo usually says that the app has been removed from a phone, and Apple and Google block senders
 * who keep writing to those. Each row is read once; it stays SENT, because a retry this late would
 * be old news.
 */
export async function checkPushReceipts(
  prisma: PushPrisma,
  options: PushDispatchOptions = {}
): Promise<{ checked: number; undelivered: number }> {
  const now = options.now ?? new Date();
  const rows = await prisma.notificationDelivery.findMany({
    where: {
      channel: 'PUSH',
      status: 'SENT',
      providerMessageId: { not: null },
      createdAt: { gte: new Date(now.getTime() - PUSH_RECEIPT_LIFE_MS) },
      sentAt: { lte: new Date(now.getTime() - PUSH_RECEIPT_DELAY_MS) },
    },
    orderBy: [{ createdAt: 'asc' }],
    take: options.limit ?? 100,
    select: { id: true, sentAt: true, providerMessageId: true },
  });
  const sends = rows.map((row) => ({
    ...row,
    tickets: Object.entries(JSON.parse(row.providerMessageId ?? '{}') as Record<string, string>),
  }));
  const ticketIds = sends.flatMap(({ tickets }) => tickets.map(([ticketId]) => ticketId));
  if (rows.length === 0) return { checked: 0, undelivered: 0 };
  const receipts = ticketIds.length > 0 ? await getExpoReceipts(ticketIds, options) : {};

  let undelivered = 0;
  for (const send of sends) {
    let lastError: string | undefined;
    const deadDeviceIds: string[] = [];
    for (const [ticketId, deviceId] of send.tickets) {
      const receipt = receipts[ticketId];
      if (!receipt || !isError(receipt)) continue;
      undelivered += 1;
      lastError = errorCode(receipt);
      if (lastError === 'DeviceNotRegistered') {
        deadDeviceIds.push(deviceId);
      } else {
        // Anything else is ours to fix, such as the Apple or Google key held by Expo.
        logger.error('A phone notification was not delivered', { code: lastError, id: send.id });
      }
    }
    await removeDeadDevices(prisma, deadDeviceIds, send.sentAt ?? now);
    await prisma.notificationDelivery.updateMany({
      where: { id: send.id },
      data: { providerMessageId: null, ...(lastError ? { lastError } : {}) },
    });
  }
  return { checked: rows.length, undelivered };
}

/**
 * First try at the notifications just queued under these event keys, straight after their
 * transaction commits. Awaited because Cloud Run all but stops the CPU once a request has answered,
 * and it never throws or waits past `waitMs`: whatever is left is the scheduled run's to finish.
 */
export async function sendPushesNow(
  eventKeys: readonly string[],
  options: PushDispatchOptions & { waitMs?: number; prisma?: PushPrisma } = {}
): Promise<void> {
  if (eventKeys.length === 0) return;
  const { waitMs = 2_000, prisma = sharedPrisma, now = new Date() } = options;
  const send = async () => {
    const rows = await prisma.notificationDelivery.findMany({
      where: {
        channel: 'PUSH',
        status: 'PENDING',
        attempts: 0,
        eventKey: { in: [...eventKeys] },
        // Keeps the search to the newest few rows of the status index.
        createdAt: { gte: new Date(now.getTime() - SEND_NOW_WINDOW_MS) },
      },
    });
    await claimAndSend(prisma, rows, now, options);
  };
  const sent = send().catch((error: unknown) => {
    logger.warn('Phone notifications were left for the scheduled run', {
      eventKeys,
      error: error instanceof Error ? error.message : String(error),
    });
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitedLongEnough = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });
  await Promise.race([sent, waitedLongEnough]);
  clearTimeout(timer);
}
