import 'server-only';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { MODERATION_REPORT_EVENT } from '@/server/notifications/moderationEmail';

/** Enough to judge most reports by; the report row keeps the whole text. */
const REPORTED_TEXT_LENGTH = 1_000;

const REPORTED_THING: Record<string, string> = {
  message: 'message',
  post: 'post',
  reply: 'reply',
  member: 'coach',
};

/**
 * Queues one email to Statly's moderators about a report, so a report is seen by someone outside the
 * league. It carries the reported words and the ids to act on them: never the reporter's name, and
 * never the conversation around a private message. A report stands even if this fails, so it never
 * throws; reporting the same thing again tries again, and a report is only ever queued once.
 */
export async function queueModerationReportEmail(reportId: string): Promise<void> {
  try {
    const report = await prisma.socialReport.findUnique({
      where: { id: reportId },
      select: {
        reporterUserId: true,
        authorUserId: true,
        contentType: true,
        reason: true,
        details: true,
        retainedContentJson: true,
        league: { select: { id: true, name: true } },
        authorMember: { select: { teamName: true } },
        conversation: { select: { kind: true } },
      },
    });
    if (!report) return;
    // Loaded here, so email or Firebase setup that is missing cannot stop chat from loading.
    const { enqueueEmailNotification } = await import('@/server/notifications/emailDispatcher');
    const thing =
      report.conversation && report.conversation.kind !== 'LEAGUE'
        ? 'private message'
        : (REPORTED_THING[report.contentType] ?? report.contentType);
    await enqueueEmailNotification(prisma, {
      userId: report.reporterUserId,
      eventKey: `moderation-report:${reportId}`,
      eventType: MODERATION_REPORT_EVENT,
      subject: `Report to review: ${thing}, ${report.reason}`,
      heading: `A coach reported a ${thing}`,
      bodyLines: [
        `Reason: ${report.reason}`,
        ...(report.details ? [`Reporter's note: ${report.details}`] : []),
        ...reportedText(report.retainedContentJson),
        `${report.contentType === 'member' ? 'Coach' : 'Written by'}: ${report.authorMember?.teamName ?? 'a former member'} (account ${report.authorUserId ?? 'deleted'})`,
        `League: ${report.league.name} (${report.league.id})`,
        `Report: ${reportId}`,
        'The terms promise a review within 24 hours.',
      ],
    });
  } catch (error) {
    logger.error('A chat report was saved but its email to Statly was not queued', {
      reportId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function reportedText(retained: unknown): string[] {
  if (!retained || typeof retained !== 'object' || Array.isArray(retained)) return [];
  const { title, content, body, giphyId } = retained as Record<string, unknown>;
  const text = [title, content ?? body].filter((part) => typeof part === 'string' && part);
  return [
    ...(text.length > 0
      ? [`Reported text: ${text.join(' / ').slice(0, REPORTED_TEXT_LENGTH)}`]
      : []),
    ...(typeof giphyId === 'string' ? [`GIF: https://giphy.com/gifs/${giphyId}`] : []),
  ];
}
