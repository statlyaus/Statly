// Writes the email rows that `emailDispatcher` sends. It imports no Firebase, so the waiver run and
// the browser-test fixtures can load it outside Next.
import type { Prisma } from '@prisma/client';

import { createUnsubscribeToken, type UnsubscribeTopic } from './unsubscribeToken';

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
