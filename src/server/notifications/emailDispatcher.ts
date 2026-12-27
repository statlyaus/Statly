import type { Prisma, PrismaClient } from '@prisma/client';

import { STATLY_FANTASY_ORIGIN, STATLY_TIPPING_ORIGIN } from '@/lib/statlyOrigins';
import {
  TIP_REMINDER_EVENT,
  tipReminderSkipReason,
  upcomingRound,
} from '@/server/tipping/tipReminderRound';

import { isEmailEnabledForSettings } from './emailPreferences';
import { resolveEmailRecipients, type EmailRecipient } from './emailRecipients';
import { MODERATION_REPORT_EVENT, moderationEmailAddress } from './moderationEmail';
import { createUnsubscribeToken, type UnsubscribeTopic } from './unsubscribeToken';

export const RESEND_API_URL = 'https://api.resend.com/emails';
export const MAX_EMAIL_DELIVERY_ATTEMPTS = 3;
/** A trade offer or reminder older than this is no longer news, so it is skipped, not sent late. */
export const MAX_EMAIL_AGE_MS = 24 * 60 * 60 * 1000;
/** The last one goes out an hour or two before the lineup locks, so a late one helps nobody. */
export const MAX_LINEUP_REMINDER_AGE_MS = 60 * 60 * 1000;
const LINEUP_REMINDER_EVENT = 'LINEUP_REMINDER';
/** A row that has been tried waits this long before the next try. */
export const EMAIL_RETRY_DELAY_MS = 15 * 60 * 1000;
const RESEND_TIMEOUT_MS = 10_000;

export interface EnqueueEmailNotificationInput {
  userId: string;
  leagueId?: string;
  eventKey: string;
  eventType: string;
  subject: string;
  heading: string;
  bodyLines: readonly string[];
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
  /** What the text version calls the unsubscribe link. */
  unsubscribeLabel?: string;
  /** The product named above the heading. */
  brand?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface UnsubscribeLinkInput {
  baseUrl: string;
  userId: string;
  leagueId?: string;
  topic?: UnsubscribeTopic;
  secret?: string;
  nowMs?: number;
}

function buildUnsubscribeLink(path: string, input: UnsubscribeLinkInput): string {
  const token = createUnsubscribeToken(
    { userId: input.userId, leagueId: input.leagueId, topic: input.topic, nowMs: input.nowMs },
    input.secret
  );
  return `${input.baseUrl.replace(/\/+$/, '')}${path}?token=${encodeURIComponent(token)}`;
}

/** The address a mail app posts to for its own unsubscribe button (RFC 8058). */
export function buildUnsubscribeUrl(input: UnsubscribeLinkInput): string {
  return buildUnsubscribeLink('/api/notifications/unsubscribe', input);
}

/**
 * The link a coach clicks in the email. It opens a page with a button, because mail scanners open
 * every link and must not unsubscribe anyone.
 */
export function buildUnsubscribePageUrl(input: UnsubscribeLinkInput): string {
  return buildUnsubscribeLink('/unsubscribe', input);
}

export function renderStatlyEmail(input: {
  heading: string;
  bodyLines: readonly string[];
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
  unsubscribeLabel?: string;
  brand?: string;
}): { text: string; html: string } {
  const textParts = [
    input.heading,
    '',
    ...input.bodyLines,
    ...(input.ctaLabel && input.ctaUrl ? ['', `${input.ctaLabel}: ${input.ctaUrl}`] : []),
    ...(input.unsubscribeUrl
      ? [
          '',
          `${input.unsubscribeLabel ?? 'Unsubscribe from Statly league emails'}: ${input.unsubscribeUrl}`,
        ]
      : []),
  ];

  const paragraphs = input.bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;color:darkslategray;font-size:15px;line-height:1.5;">${escapeHtml(line)}</p>`
    )
    .join('');

  const ctaBlock =
    input.ctaLabel && input.ctaUrl
      ? `<p style="margin:20px 0 0;"><a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;background:midnightblue;color:white;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600;font-size:14px;">${escapeHtml(input.ctaLabel)}</a></p>`
      : '';

  const footerBlock = input.unsubscribeUrl
    ? `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid gainsboro;color:dimgray;font-size:12px;">Don&apos;t want these emails? <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:dimgray;text-decoration:underline;">Unsubscribe</a>.</p>`
    : '';

  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:whitesmoke;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;"><div style="max-width:560px;margin:0 auto;background:white;border:1px solid gainsboro;border-radius:8px;padding:24px;"><p style="margin:0 0 8px;color:royalblue;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(input.brand ?? 'Statly AFL Fantasy')}</p><h1 style="margin:0 0 16px;color:midnightblue;font-size:20px;line-height:1.3;">${escapeHtml(input.heading)}</h1>${paragraphs}${ctaBlock}${footerBlock}</div></body></html>`;

  return {
    text: textParts.join('\n'),
    html,
  };
}

/**
 * Enqueues a durable email delivery row idempotently per `(userId, eventKey, EMAIL)`.
 * Safe to call inside an existing Prisma transaction alongside the domain write.
 */
export async function enqueueEmailNotification(
  client: Pick<Prisma.TransactionClient, 'notificationDelivery'>,
  input: EnqueueEmailNotificationInput
): Promise<void> {
  const rendered = renderStatlyEmail({
    heading: input.heading,
    bodyLines: input.bodyLines,
    ctaLabel: input.ctaLabel,
    ctaUrl: input.ctaUrl,
    unsubscribeUrl: input.unsubscribeUrl,
    unsubscribeLabel: input.unsubscribeLabel,
    brand: input.brand,
  });

  await client.notificationDelivery.createMany({
    data: [
      {
        userId: input.userId,
        leagueId: input.leagueId ?? null,
        eventKey: input.eventKey,
        eventType: input.eventType,
        channel: 'EMAIL',
        status: 'PENDING',
        subject: input.subject,
        textBody: rendered.text,
        htmlBody: rendered.html,
      },
    ],
    skipDuplicates: true,
  });
}

/** The same sending address under the name Statly Tipping. */
function tippingSender(fromAddress: string): string {
  const address = /<([^>]+)>/.exec(fromAddress)?.[1] ?? fromAddress;
  return `Statly Tipping <${address}>`;
}

export async function sendViaResend(
  input: {
    apiKey: string;
    from: string;
    to: string;
    subject: string;
    text: string;
    html?: string | null;
    unsubscribeUrl?: string;
    /** Resend sends one email per key for 24 hours, so a retry after a lost reply is not a second one. */
    idempotencyKey: string;
  },
  fetchImpl: typeof fetch = fetch
): Promise<{ id: string }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${input.apiKey}`,
    'Content-Type': 'application/json',
    'Idempotency-Key': input.idempotencyKey,
  };

  const emailHeaders: Record<string, string> = {};
  if (input.unsubscribeUrl) {
    emailHeaders['List-Unsubscribe'] = `<${input.unsubscribeUrl}>`;
    emailHeaders['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  const response = await fetchImpl(RESEND_API_URL, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    body: JSON.stringify({
      from: input.from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
      ...(Object.keys(emailHeaders).length > 0 ? { headers: emailHeaders } : {}),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    // Resend can quote the address back, and this message is stored on the row.
    const detail = errorText.replaceAll(input.to, '[address]').slice(0, 200);
    throw new Error(`Resend API error ${response.status}: ${detail}`);
  }

  const body = (await response.json()) as { id?: string };
  return { id: body.id ?? 'sent' };
}

/**
 * Sends the queued emails that are due. The address comes from Firebase at this point, never from
 * the row. A row with nowhere to send is SKIPPED for good; a failed send is retried up to
 * `MAX_EMAIL_DELIVERY_ATTEMPTS`, `EMAIL_RETRY_DELAY_MS` apart; if Firebase cannot be reached this throws and leaves rows as they
 * were. Rows older than `MAX_EMAIL_AGE_MS` are retired first, so a stopped schedule or a backlog
 * never ends in a burst of old news. A chat report never goes stale, and goes to Statly's moderators
 * instead of the account its row hangs off.
 *
 * Counting the attempt before the send claims the row, so two runs at once never both send it. A
 * coach who left the league or turned its emails off after the row was queued is not emailed.
 */
export async function dispatchPendingEmailNotifications(
  prisma: Pick<
    PrismaClient,
    | 'leagueMember'
    | 'notificationDelivery'
    | 'user'
    | 'tip'
    | 'aflMatch'
    | 'tippingCompMember'
    | 'tippingCompTip'
  >,
  options: {
    limit?: number;
    apiKey?: string;
    fromAddress?: string;
    baseUrl?: string;
    unsubscribeSecret?: string;
    fetchImpl?: typeof fetch;
    now?: Date;
  } = {}
): Promise<{ checked: number; sent: number; failed: number; skipped: number }> {
  const limit = options.limit ?? 50;
  const apiKey = (options.apiKey ?? process.env.RESEND_API_KEY ?? '').trim();
  const fromAddress = (
    options.fromAddress ??
    process.env.RESEND_FROM_EMAIL ??
    'Statly Fantasy <notifications@statly.com.au>'
  ).trim();
  const baseUrl = (
    options.baseUrl ||
    process.env.NEXT_PUBLIC_APP_URL ||
    STATLY_FANTASY_ORIGIN
  ).trim();
  const now = options.now ?? new Date();

  // A row whose run stopped mid-send stays PENDING with its attempt counted.
  const unfinished: Prisma.NotificationDeliveryWhereInput = {
    channel: 'EMAIL',
    OR: [
      { status: 'PENDING' },
      { status: 'FAILED', attempts: { lt: MAX_EMAIL_DELIVERY_ATTEMPTS } },
    ],
  };
  const retire = (eventType: Prisma.StringFilter | string, maxAgeMs: number) =>
    prisma.notificationDelivery.updateMany({
      where: { ...unfinished, eventType, createdAt: { lt: new Date(now.getTime() - maxAgeMs) } },
      data: { status: 'SKIPPED', lastError: 'Too old to send' },
    });
  const expiredCount =
    (await retire({ not: MODERATION_REPORT_EVENT }, MAX_EMAIL_AGE_MS)).count +
    (await retire(LINEUP_REMINDER_EVENT, MAX_LINEUP_REMINDER_AGE_MS)).count;

  const pending = await prisma.notificationDelivery.findMany({
    where: {
      channel: 'EMAIL',
      status: { in: ['PENDING', 'FAILED'] },
      attempts: { lt: MAX_EMAIL_DELIVERY_ATTEMPTS },
      OR: [{ attempts: 0 }, { updatedAt: { lte: new Date(now.getTime() - EMAIL_RETRY_DELAY_MS) } }],
    },
    orderBy: [{ createdAt: 'asc' }],
    take: limit,
  });

  let sent = 0;
  let failed = 0;
  let skipped = expiredCount;

  const recipients = apiKey
    ? await resolveEmailRecipients(
        pending
          .filter((delivery) => delivery.eventType !== MODERATION_REPORT_EVENT)
          .map((delivery) => delivery.userId)
      )
    : new Map<string, EmailRecipient>();

  // Read once for the batch, and only when it holds a reminder.
  const tippingRound = pending.some((delivery) => delivery.eventType === TIP_REMINDER_EVENT)
    ? await upcomingRound(now, prisma)
    : null;

  for (const delivery of pending) {
    // Matches nothing once another run has claimed, sent or skipped the row.
    const unchanged = { id: delivery.id, status: delivery.status, attempts: delivery.attempts };
    const optOutReason =
      delivery.eventType === TIP_REMINDER_EVENT
        ? await tipReminderSkipReason(prisma, delivery, tippingRound)
        : await findOptOutReason(prisma, delivery);
    const isReport = delivery.eventType === MODERATION_REPORT_EVENT;
    const isTipReminder = delivery.eventType === TIP_REMINDER_EVENT;
    const recipient = optOutReason
      ? { skipReason: optOutReason }
      : apiKey && isReport
        ? { email: moderationEmailAddress() }
        : (recipients.get(delivery.userId) ?? { skipReason: 'RESEND_API_KEY not configured' });
    if ('skipReason' in recipient) {
      const retired = await prisma.notificationDelivery.updateMany({
        where: unchanged,
        data: { status: 'SKIPPED', lastError: recipient.skipReason },
      });
      skipped += retired.count;
      continue;
    }

    const attempts = delivery.attempts + 1;
    const claimed = await prisma.notificationDelivery.updateMany({
      where: unchanged,
      data: { attempts },
    });
    if (claimed.count === 0) continue;

    let unsubscribeUrl: string | undefined;
    try {
      // The moderators must never hold a link that turns the reporter's own emails off.
      if (!isReport) {
        unsubscribeUrl = buildUnsubscribeUrl({
          baseUrl: isTipReminder ? STATLY_TIPPING_ORIGIN : baseUrl,
          userId: delivery.userId,
          leagueId: delivery.leagueId ?? undefined,
          topic: isTipReminder ? 'tipping' : undefined,
          secret: options.unsubscribeSecret,
          // Dated from the row, so a retry sends the same bytes: Resend refuses a reused key otherwise.
          nowMs: delivery.createdAt.getTime(),
        });
      }
    } catch {
      unsubscribeUrl = undefined;
    }

    try {
      const result = await sendViaResend(
        {
          apiKey,
          from: isTipReminder ? tippingSender(fromAddress) : fromAddress,
          to: recipient.email,
          subject: delivery.subject,
          text: delivery.textBody,
          html: delivery.htmlBody,
          unsubscribeUrl,
          idempotencyKey: `statly-email/${delivery.id}`,
        },
        options.fetchImpl
      );

      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'SENT',
          providerMessageId: result.id,
          sentAt: now,
          lastError: null,
        },
      });
      sent += 1;
    } catch (error) {
      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'FAILED',
          lastError: error instanceof Error ? error.message : String(error),
        },
      });
      failed += 1;
    }
  }

  return { checked: expiredCount + pending.length, sent, failed, skipped };
}

/** Why a queued league email should no longer go out, or null when it still should. */
async function findOptOutReason(
  prisma: Pick<PrismaClient, 'leagueMember'>,
  delivery: { leagueId: string | null; userId: string; eventType: string }
): Promise<string | null> {
  if (!delivery.leagueId) return null;
  const member = await prisma.leagueMember.findFirst({
    where: { leagueId: delivery.leagueId, userId: delivery.userId, isActive: true },
    select: { notificationSettingsJson: true },
  });
  if (!member) return 'No longer in the league';
  if (!isEmailEnabledForSettings(member.notificationSettingsJson))
    return 'League emails turned off';
  return delivery.eventType === LINEUP_REMINDER_EVENT &&
    !isEmailEnabledForSettings(member.notificationSettingsJson, 'lineupReminder')
    ? 'Lineup reminders turned off'
    : null;
}
