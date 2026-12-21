import type { Prisma, PrismaClient } from '@prisma/client';

import { STATLY_PUBLIC_ORIGIN } from '@/lib/statlyOrigins';
import { createUnsubscribeToken } from './unsubscribeToken';

export const RESEND_API_URL = 'https://api.resend.com/emails';
export const MAX_EMAIL_DELIVERY_ATTEMPTS = 3;

export interface EnqueueEmailNotificationInput {
  userId: string;
  leagueId?: string;
  eventKey: string;
  eventType: string;
  recipientEmail: string;
  subject: string;
  heading: string;
  bodyLines: readonly string[];
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildUnsubscribeUrl(input: {
  baseUrl: string;
  userId: string;
  leagueId?: string;
  secret?: string;
}): string {
  const token = createUnsubscribeToken(
    { userId: input.userId, leagueId: input.leagueId },
    input.secret
  );
  const origin = input.baseUrl.replace(/\/+$/, '');
  return `${origin}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function renderStatlyEmail(input: {
  heading: string;
  bodyLines: readonly string[];
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
}): { text: string; html: string } {
  const textParts = [
    input.heading,
    '',
    ...input.bodyLines,
    ...(input.ctaLabel && input.ctaUrl ? ['', `${input.ctaLabel}: ${input.ctaUrl}`] : []),
    ...(input.unsubscribeUrl
      ? ['', `Unsubscribe from Statly league emails: ${input.unsubscribeUrl}`]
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
    ? `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid gainsboro;color:dimgray;font-size:12px;">Don&apos;t want these emails? <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:dimgray;text-decoration:underline;">Unsubscribe in one click</a>.</p>`
    : '';

  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:whitesmoke;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;"><div style="max-width:560px;margin:0 auto;background:white;border:1px solid gainsboro;border-radius:8px;padding:24px;"><p style="margin:0 0 8px;color:royalblue;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">Statly AFL Fantasy</p><h1 style="margin:0 0 16px;color:midnightblue;font-size:20px;line-height:1.3;">${escapeHtml(input.heading)}</h1>${paragraphs}${ctaBlock}${footerBlock}</div></body></html>`;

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
  const email = input.recipientEmail.trim();
  if (!email) return;

  const rendered = renderStatlyEmail({
    heading: input.heading,
    bodyLines: input.bodyLines,
    ctaLabel: input.ctaLabel,
    ctaUrl: input.ctaUrl,
    unsubscribeUrl: input.unsubscribeUrl,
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
        recipientEmail: email,
        subject: input.subject,
        textBody: rendered.text,
        htmlBody: rendered.html,
      },
    ],
    skipDuplicates: true,
  });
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
  },
  fetchImpl: typeof fetch = fetch
): Promise<{ id: string }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${input.apiKey}`,
    'Content-Type': 'application/json',
  };

  const emailHeaders: Record<string, string> = {};
  if (input.unsubscribeUrl) {
    emailHeaders['List-Unsubscribe'] = `<${input.unsubscribeUrl}>`;
    emailHeaders['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  const response = await fetchImpl(RESEND_API_URL, {
    method: 'POST',
    headers,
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
    throw new Error(`Resend API error ${response.status}: ${errorText.slice(0, 200)}`);
  }

  const body = (await response.json()) as { id?: string };
  return { id: body.id ?? 'sent' };
}

export async function dispatchPendingEmailNotifications(
  prisma: Pick<PrismaClient, 'notificationDelivery'>,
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
    options.baseUrl ??
    process.env.NEXT_PUBLIC_APP_URL ??
    STATLY_PUBLIC_ORIGIN
  ).trim();
  const now = options.now ?? new Date();

  const pending = await prisma.notificationDelivery.findMany({
    where: {
      channel: 'EMAIL',
      OR: [
        { status: 'PENDING' },
        { status: 'FAILED', attempts: { lt: MAX_EMAIL_DELIVERY_ATTEMPTS } },
      ],
    },
    orderBy: [{ createdAt: 'asc' }],
    take: limit,
  });

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const delivery of pending) {
    if (!delivery.recipientEmail || !apiKey) {
      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'SKIPPED',
          lastError: !delivery.recipientEmail
            ? 'Missing recipient email'
            : 'RESEND_API_KEY not configured',
        },
      });
      skipped += 1;
      continue;
    }

    let unsubscribeUrl: string | undefined;
    try {
      unsubscribeUrl = buildUnsubscribeUrl({
        baseUrl,
        userId: delivery.userId,
        leagueId: delivery.leagueId ?? undefined,
        secret: options.unsubscribeSecret,
      });
    } catch {
      unsubscribeUrl = undefined;
    }

    try {
      const result = await sendViaResend(
        {
          apiKey,
          from: fromAddress,
          to: delivery.recipientEmail,
          subject: delivery.subject,
          text: delivery.textBody,
          html: delivery.htmlBody,
          unsubscribeUrl,
        },
        options.fetchImpl
      );

      await prisma.notificationDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'SENT',
          providerMessageId: result.id,
          attempts: delivery.attempts + 1,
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
          attempts: delivery.attempts + 1,
          lastError: error instanceof Error ? error.message : String(error),
        },
      });
      failed += 1;
    }
  }

  return { checked: pending.length, sent, failed, skipped };
}
